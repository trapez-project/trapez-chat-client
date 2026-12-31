import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { HttpApiEvent, RoomEvent } from 'matrix-js-sdk'
import type { MatrixClient } from 'matrix-js-sdk'
import {
  clearIdentity,
  endSession,
  forgetAbandonedToken,
  getOwnProfile,
  getRoomMembers as listRoomMembers,
  loadIdentity,
  saveIdentity,
  signIn,
  signUp,
  startSession,
  updateProfile as setProfile,
} from '@trapez-project/matrix-core'
import type { PendingInvite, SessionIdentity } from '@trapez-project/matrix-core'
import { fetchUrlPreview as fetchPreview } from '../matrix/messages'
import { pageCanEncrypt, startCrypto, type CryptoProblem } from '../matrix/crypto'
import { serverHasDeviceKeys } from '../matrix/forgottenDevice'
import { keepKeysBeforeSignOut, type KeysAtSignOut } from '../matrix/signOutKeys'
import {
  makeKeyHolder,
  recoveryState as readRecoveryState,
  setUpRecovery as setUpRecoveryKeys,
  unlockRecovery as unlockThisDevice,
  type RecoveryProblem,
  type RecoverySetUp,
  type RecoveryState,
  watchRecovery,
} from '../matrix/recovery'
import { forgetStoredData, openSyncStore, syncStoreFor } from '../matrix/stores'
import { mediaUrl, type ThumbnailMethod } from '../matrix/media'
import { forgetCopies } from '../matrix/scheduledCopies'
import { forgetRememberedDevices } from '../utils/callDevices'
import {
  PLACEHOLDER_TOKEN,
  sessionWorkerMessage,
  configureSessionWorker,
  forgetSessionWorker,
  onSessionLost,
  ensureSessionWorker,
  startSessionWorker,
  type SessionWorkerProblem,
} from '../matrix/sessionWorker'
import { getAppConfig } from '../appConfig'
import { browserStore } from '../utils/browserStore'
import type { LoginState, PresenceStatus, RoomMember, UrlPreviewResult } from '../types/matrix'

/**
 * The device id to sign in with again, when there is one worth reusing.
 *
 * Signing in again is the ordinary way a session resumes now, so it must not
 * cost anything beyond the password. Reusing the device id keeps this
 * device's encryption keys, its verification and its place in everyone else's
 * device list: nothing to verify, no recovery key to type, and the encrypted
 * history on this machine stays readable.
 *
 * Only for the same account on the same server. Somebody else signing in on
 * this browser gets a device of their own, as they must — a shared device id
 * would hand them the previous person's place in the room.
 */
export function deviceToReuse(
  identity: SessionIdentity | null,
  homeserver: string,
  user: string,
): string | undefined {
  if (!identity || identity.homeserver !== homeserver) return undefined

  const localpart = (name: string) => name.replace(/^@/, '').split(':')[0].toLowerCase()
  if (localpart(identity.userId) !== localpart(user)) return undefined

  return identity.deviceId
}

/** What the rest of the app wants to hear about while a session is running. */
export interface SessionCallbacks {
  /** A sync has landed: the room list is worth reading again. */
  onSynced: () => void
  /** Something happened in this room. */
  onRoomActivity: (roomId: string) => void
  /** An invitation from another server, for the user to answer. */
  onFederatedInvite: (invite: PendingInvite) => void
  /** An invitation from this server, joined already. */
  onInvitationAccepted: () => void
  /** Signing out: everything held elsewhere has to go. */
  onSignedOut: () => void
}

/**
 * Who is signed in, and the client that keeps them signed in.
 *
 * This hook fills the client ref; everything else reads it. It also owns
 * what the client alone can answer — media URLs, room members, link previews
 * — so that no other part has to reach past it.
 *
 * What it does not own, and no longer hands out, is the access token. That
 * belongs to the service worker (`src/matrix/sessionWorker.ts`), and the
 * client here is built with a placeholder where the token goes. The sequence
 * matters in two places: the worker has to be in charge of this page before a
 * sign-in starts, and it has to be told which server the sign-in is to, so
 * that it recognises the answer that comes back.
 */
/**
 * Changes to a room that the SDK makes without a timeline event, and that
 * would otherwise stay off the screen until something else happened there.
 *
 * - **A redaction.** The SDK applies one you sent yourself through
 *   `addPendingEvent`, which marks the target redacted and emits
 *   `RoomEvent.Redaction` instead of adding anything to the timeline. Found by
 *   a browser test: deleting a message left it on screen, and taking a
 *   reaction back left the count where it was.
 * - **Your own message reaching the server.** Until then it carries an id the
 *   SDK made up (`~!room:txn`). The server's id replaces it in place and the
 *   SDK says so with `LocalEchoUpdated`, which is not a timeline event either.
 *   The screen kept the made-up id, so whatever pointed at the message from
 *   there — a vote on a poll you had just started, a reaction, a reply —
 *   pointed at an event the server has never heard of. Found by a browser
 *   test: a vote on your own new poll was never counted.
 *
 * This belongs beside the other handlers in `startSession`, in
 * `@trapez-project/matrix-core`. It is here until that lands.
 */
export function redrawOnQuietChanges(
  client: Pick<MatrixClient, 'on'>,
  redraw: (roomId: string) => void,
): void {
  client.on(RoomEvent.Redaction, (_event, room) => {
    if (room) redraw(room.roomId)
  })
  client.on(RoomEvent.LocalEchoUpdated, (_event, room) => {
    if (room) redraw(room.roomId)
  })
}

/**
 * Ends the session on screen when a request finds its token refused.
 *
 * The SDK's own answer to a refused token (`M_UNKNOWN_TOKEN`) is to stop
 * syncing, quietly, and to say so with this one event. Nothing else changes:
 * the rooms and messages it last had stay on the screen and look current. The
 * worker announces a lost session too, but by a message to the page, and a
 * message can miss a page the phone had frozen at the time. Listening here as
 * well means the screen cannot stay signed in to a session that has ended.
 */
export function endWhenTheTokenIsRefused(
  client: Pick<MatrixClient, 'on'>,
  end: () => void,
): void {
  client.on(HttpApiEvent.SessionLoggedOut, () => end())
}

export function useSession(
  clientRef: RefObject<MatrixClient | null>,
  callbacks: SessionCallbacks,
) {

  const [loginState, setLoginState] = useState<LoginState>('loading')
  // Signed in is not the same as knowing your rooms: a session restored from
  // the browser is signed in before the first sync has said where it is a
  // member. A link to a room waits for this before saying it is not yours.
  const [synced, setSynced] = useState(false)
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  // Which device this is. Needed wherever a person can be signed in twice
  // at once and the two have to be told apart — a call is the first such
  // place. It is state and not a read of the client, so that what renders
  // from it changes when the session does.
  const [currentDeviceId, setCurrentDeviceId] = useState<string | null>(null)
  const [presence, setPresence] = useState<Record<string, PresenceStatus>>({})
  const [displayName, setDisplayName] = useState<string | null>(null)
  const [cryptoProblem, setCryptoProblem] = useState<CryptoProblem | null>(null)
  // Why this browser cannot hold a sign-in, when it cannot. Not a degraded
  // mode: with nowhere to put the token that is not the page itself, signing
  // in is refused rather than done badly.
  const [sessionProblem, setSessionProblem] = useState<SessionWorkerProblem | null>(null)
  // The last session ended without anybody signing out: the token was refused
  // or the worker lost it. Said on the sign-in form, and cleared by the next
  // session.
  const [sessionEnded, setSessionEnded] = useState(false)
  const [recoveryState, setRecoveryState] = useState<RecoveryState>('not-set-up')
  // One per session, and in memory only: the whole point of secret storage is
  // that this key never reaches the server or another script.
  //
  // Built before the client exists, because the engine's callbacks have to be
  // handed to `createClient` and cannot be set afterwards — it passes them
  // into the secret storage it builds, so a later assignment never arrives.
  // The account's current key id is therefore looked up when the engine asks,
  // not captured here, where there is nothing yet to ask.
  const keyHolderRef = useRef(makeKeyHolder())
  const [avatarUrl, setAvatarUrl] = useState<string | null>(null)

  // The callbacks change identity with every render of the provider; the
  // client is started once. Reading them through a ref keeps the handlers
  // current without rebuilding the client.
  const callbacksRef = useRef(callbacks)
  useEffect(() => { callbacksRef.current = callbacks })

  // Which session is the current one, counted up by every start and every
  // end. A client that has been stopped can still finish the sync it was in
  // the middle of, and say so: `stopClient` stops the next request, not the
  // answer already on its way. Its events then have to be ignored, or the
  // screen goes back to signed-in a moment after somebody signed out, with
  // nobody signed in to it.
  //
  // Found by the browser suite: logging out straight after signing in left
  // the main view on screen.
  const sessionRef = useRef(0)

  /**
   * Puts this browser back to signed-out, without asking the server.
   *
   * Signing out properly goes through `logout`, which tells the server too.
   * This is the other way a session ends: the worker no longer has the token,
   * so there is nothing left to tell the server with.
   *
   * `lost` when nobody asked for it, so that the sign-in form can say why it
   * is there: the screen changing under somebody's hands, with no word, reads
   * as something they did wrong.
   */
  const endLocally = useCallback((why: 'asked' | 'lost' = 'asked') => {
    const client = clientRef.current
    clientRef.current = null
    sessionRef.current++
    client?.stopClient()

    setLoginState('logged_out')
    setSessionEnded(why === 'lost')
    setSynced(false)
    setCurrentUserId(null)
    setCurrentDeviceId(null)
    setPresence({})
    setDisplayName(null)
    setAvatarUrl(null)
    callbacksRef.current.onSignedOut()
  }, [clientRef])

  const start = useCallback(
    async (homeserver: string, userId: string, accessToken: string, deviceId: string) => {
      clientRef.current?.stopClient()
      setSessionEnded(false)
      const session = ++sessionRef.current
      const current = () => sessionRef.current === session

      // A device the server has forgotten — wiped, restored from an older
      // backup, or signed out from elsewhere — but this browser has not. What
      // it kept belongs to the server that was: rooms that no longer exist,
      // and keys the new device record has never seen and the engine will not
      // upload again. Both go before anything opens them. See
      // `matrix/forgottenDevice.ts`. Not asked on a page that cannot encrypt,
      // where no device ever has keys and the question means nothing.
      //
      // Still held open by another tab, a database is not gone yet, and
      // opening it would wait behind its own deletion. This session then runs
      // without either, and the next one starts clean.
      let stillClosing = false
      if (pageCanEncrypt() && (await serverHasDeviceKeys(homeserver, userId, deviceId)) === false) {
        stillClosing = !(await forgetStoredData(userId))
      }

      // Built before the client, opened once the client has it: see
      // `syncStoreFor`. A browser without IndexedDB answers `undefined`, and
      // the session starts anyway, syncing from scratch.
      const store = stillClosing ? undefined : syncStoreFor(userId)

      const client = await startSession(
        { homeserver, userId, accessToken, deviceId },
        {
          synced: () => {
            if (!current()) return
            callbacksRef.current.onSynced()
            setSynced(true)
            setLoginState('logged_in')
          },
          presence: (who, state) => {
            if (!current()) return
            setPresence((prev) => ({ ...prev, [who]: state as PresenceStatus }))
          },
          roomActivity: (roomId) => callbacksRef.current.onRoomActivity(roomId),
          federatedInvite: (invite) => callbacksRef.current.onFederatedInvite(invite),
          invitationAccepted: () => callbacksRef.current.onInvitationAccepted(),
          invitationFailed: (roomId, err) =>
            console.error('[invite] could not join', roomId, err),
        },
        {
          store,
          // Before the first sync, not after: events are then decrypted as
          // they land. A problem is remembered rather than thrown, because a
          // browser that cannot encrypt should still show the channels it can
          // read.
          cryptoCallbacks: {
            getSecretStorageKey: (opts) =>
              keyHolderRef.current.answer(
                opts,
                async () => clientRef.current?.secretStorage.getDefaultKeyId() ?? null,
              ),
            // The engine hands over a key it has just created, so that the
            // same setup run can store secrets under it. Without taking it,
            // setting recovery up fails on its own first write.
            cacheSecretStorageKey: (keyId, _info, key) => {
              keyHolderRef.current.remember(key as Uint8Array<ArrayBuffer>, keyId)
            },
          },
          beforeSync: async (fresh) => {
            if (store !== undefined) await openSyncStore(fresh, store)
            setCryptoProblem(stillClosing ? 'failed' : await startCrypto(fresh, userId))
          },
        },
      )
      // Signed out while this was being built: the client is not wanted.
      if (!current()) {
        client.stopClient()
        return
      }
      clientRef.current = client
      endWhenTheTokenIsRefused(client, () => {
        if (current()) endLocally('lost')
      })

      redrawOnQuietChanges(client, (roomId) => callbacksRef.current.onRoomActivity(roomId))

      setCurrentUserId(userId)
      setCurrentDeviceId(client.getDeviceId())
      setLoginState('logged_in')

      const rereadRecovery = () => {
        readRecoveryState(client)
          .then((state) => { if (clientRef.current === client) setRecoveryState(state) })
          .catch(() => {})
      }
      rereadRecovery()
      watchRecovery(client, rereadRecovery)

      getOwnProfile(client, userId).then((profile) => {
        setDisplayName(profile.displayName)
        setAvatarUrl(profile.avatarUrl)
      })
    },
    [clientRef, endLocally],
  )

  // Start the worker, then pick up a session it may still be holding.
  useEffect(() => {
    let cancelled = false

    /**
     * Whether this run still has anything to say.
     *
     * Asked again after every wait, and that is the point: starting the
     * worker and reading the configuration take long enough that somebody
     * can sign in through the form while this is still going. A client in the
     * ref means they did — and a run that carried on regardless would build a
     * second client over the top of theirs, or, worse, put the screen back to
     * signed-in a moment after they signed out.
     *
     * Found by the browser suite: logging out did not take, because this ran
     * to the end afterwards and started everything again.
     */
    const overtaken = () => cancelled || clientRef.current !== null

    void (async () => {
      // An earlier version of Trapez wrote the token into `localStorage`, and
      // it is still there, still working. Deleting it signs that person out
      // once; leaving it would mean this whole change did nothing for the
      // people who were already using Trapez.
      forgetAbandonedToken(browserStore)

      const problem = await startSessionWorker()
      if (overtaken()) return
      if (problem) {
        setSessionProblem(problem)
        setLoginState('logged_out')
        return
      }

      const identity = loadIdentity(browserStore)
      if (!identity) {
        setLoginState('logged_out')
        return
      }

      const config = await getAppConfig()
      if (overtaken()) return

      const { signedIn } = await configureSessionWorker(
        identity.homeserver,
        config.session.keepSignedIn,
      )
      if (overtaken()) return

      // Nothing held. In the default mode that is how a session ends — the
      // browser closed, or stopped a worker that had been idle — and it is
      // not an error. The identity stays, so signing in again keeps this
      // device and the keys on it.
      if (!signedIn) {
        setLoginState('logged_out')
        return
      }

      start(identity.homeserver, identity.userId, PLACEHOLDER_TOKEN, identity.deviceId)
        .catch(() => {
          // A session the server no longer accepts, most often. Trying again
          // on every reload would fail the same way every time.
          //
          // The data goes with the identity. Forgetting which device this was
          // means the next sign-in is a new device, and a new device cannot
          // open the old one's keys: left behind, they kept encryption off in
          // this browser on every sign-in after. Found on the test instance.
          clearIdentity(browserStore)
          void forgetStoredData(identity.userId)
          forgetCopies(identity.userId, localStorage)
          forgetRememberedDevices(identity.userId, localStorage)
          setLoginState('logged_out')
        })
    })()

    return () => { cancelled = true }
    // Only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // The worker can lose the session without anybody asking it to: in the
  // default mode the token is only in its memory, and a browser may stop a
  // worker that has had nothing to do. Hearing it here is what turns that
  // into the sign-in form rather than a screen of requests that quietly fail.
  useEffect(() => onSessionLost(() => { endLocally('lost') }), [endLocally])

  /**
   * Signs in, having first made sure the worker is ready to catch the token.
   *
   * The device id is reused when the same person signs in to the same server
   * again, which is what makes signing in again cheap: the device keeps its
   * encryption keys and its verification, so there is nothing to verify and
   * no recovery key to type. A different account on this browser gets a new
   * device, as it must.
   */
  const begin = useCallback(
    async (
      homeserver: string,
      user: string,
      password: string,
      join: typeof signIn,
    ) => {
      // The password goes out only once the worker is answering for this
      // page. The form is disabled when it is not, but a password manager
      // that submits the form itself does not care. Found on the test
      // instance, where after a forced reload the token came back to the
      // page, which only happens when a sign-in goes past the worker.
      const problem = await ensureSessionWorker()
      if (problem) {
        setSessionProblem(problem)
        throw new Error(sessionWorkerMessage(problem))
      }

      const config = await getAppConfig()
      const keepSignedIn = config.session.keepSignedIn
      await configureSessionWorker(homeserver, keepSignedIn)

      const session = await join(homeserver, user, password, {
        refreshable: keepSignedIn,
        deviceId: deviceToReuse(loadIdentity(browserStore), homeserver, user),
      })

      // The worker takes the token out of the answer before this code sees
      // it. Finding one here means it did not — the page is not controlled,
      // or the worker is not the one we think it is — and carrying on would
      // put the credential exactly where this change took it from.
      if (session.accessToken) {
        setSessionProblem('refused')
        throw new Error(sessionWorkerMessage('refused'))
      }

      saveIdentity(browserStore, session)
      setSessionProblem(null)
      await start(session.homeserver, session.userId, PLACEHOLDER_TOKEN, session.deviceId)
    },
    [start],
  )

  const login = useCallback(
    (homeserver: string, user: string, password: string) =>
      begin(homeserver, user, password, signIn),
    [begin],
  )

  const register = useCallback(
    (homeserver: string, user: string, password: string) =>
      begin(homeserver, user, password, signUp),
    [begin],
  )

  // Before signing out deletes this device's keys: is everything in the
  // backup? Asked by the sign-out dialog, which decides what to do with the
  // answer. See `matrix/signOutKeys.ts`.
  const keepKeys = useCallback(async (): Promise<KeysAtSignOut> => {
    const client = clientRef.current
    if (!client) return 'nothing-to-keep'
    return keepKeysBeforeSignOut(client)
  }, [clientRef])

  const logout = useCallback(() => {
    const client = clientRef.current
    const who = currentUserId

    // Tells the server, then forgets who we were. The request that revokes
    // the token goes through the worker, and the worker drops the token once
    // it has sent it — which is why there is no message to it here in the
    // ordinary case. Telling it to forget now would arrive *before* that
    // request, and the request would be refused with the token still valid
    // on the server.
    endSession(client, browserStore)

    // With no client there is no sign-out request for the worker to notice,
    // so it has to be told. This is signing out after the session had already
    // failed — the token is most likely dead anyway, but "most likely" is not
    // a reason to leave one lying in a worker.
    if (!client) void forgetSessionWorker()

    // Signing out has to mean the data is gone, not hidden. Everything this
    // account synced sits in databases that outlive the page — and so do this
    // device's encryption keys, which is the worse half. The next person at
    // this machine can open both in the developer tools.
    // Not awaited: the screen should go back to the sign-in form now, and
    // `forgetSyncStore` resolves whatever happens.
    if (who) void forgetStoredData(who)
    // The text of messages still waiting to be sent, kept for encrypted rooms.
    // The server sends them all the same; this browser forgets what they said.
    if (who) forgetCopies(who, localStorage)
    // The microphone and camera chosen for calls. Not secret, but they are
    // this account's, and the next person here starts on the default.
    if (who) forgetRememberedDevices(who, localStorage)

    endLocally()
  }, [clientRef, currentUserId, endLocally])

  const setUpRecovery = useCallback(
    async (password: string): Promise<RecoverySetUp> => {
      const client = clientRef.current
      if (!client) return { problem: 'no-crypto' as const }

      const result = await setUpRecoveryKeys(client, password)
      setRecoveryState(await readRecoveryState(client))
      return result
    },
    [clientRef],
  )

  const unlockRecovery = useCallback(
    async (typed: string): Promise<RecoveryProblem | null> => {
      const client = clientRef.current
      if (!client) return 'no-crypto' as const

      const problem = await unlockThisDevice(client, typed, keyHolderRef.current)
      setRecoveryState(await readRecoveryState(client))
      return problem
    },
    [clientRef],
  )

  const updateProfile = useCallback(
    async (newDisplayName: string, avatarFile?: File) => {
      if (!clientRef.current) return
      const { avatarUrl: newAvatarUrl } = await setProfile(
        clientRef.current,
        newDisplayName,
        avatarFile,
      )
      setDisplayName(newDisplayName)
      if (newAvatarUrl) setAvatarUrl(newAvatarUrl)
    },
    [clientRef],
  )

  const getRoomMembers = useCallback((roomId: string): RoomMember[] => {
    if (!clientRef.current) return []
    return listRoomMembers(clientRef.current, roomId)
  }, [clientRef])

  const mxcToHttp = useCallback(
    (mxcUrl: string, width?: number, height?: number, method?: ThumbnailMethod): string | null => {
      if (!clientRef.current) return null
      return mediaUrl(clientRef.current, mxcUrl, width, height, method)
    },
    [clientRef],
  )

  const fetchUrlPreview = useCallback(
    async (url: string): Promise<UrlPreviewResult | null> => {
      if (!clientRef.current) return null
      return fetchPreview(clientRef.current, url)
    },
    [clientRef],
  )

  return {
    loginState,
    synced,
    currentUserId,
    currentDeviceId,
    presence,
    displayName,
    avatarUrl,
    cryptoProblem,
    sessionProblem,
    sessionEnded,
    recoveryState,
    setUpRecovery,
    unlockRecovery,
    login,
    register,
    keepKeys,
    logout,
    updateProfile,
    getRoomMembers,
    mxcToHttp,
    fetchUrlPreview,
  }
}
