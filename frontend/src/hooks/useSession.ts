import { useCallback, useEffect, useRef, useState } from 'react'
import type { RefObject } from 'react'
import { RoomEvent } from 'matrix-js-sdk'
import type { MatrixClient } from 'matrix-js-sdk'
import {
  clearSession,
  endSession,
  getOwnProfile,
  getRoomMembers as listRoomMembers,
  loadSession,
  mxcToHttp as mxcUrlToHttp,
  saveSession,
  signIn,
  signUp,
  startSession,
  updateProfile as setProfile,
} from '@trapez-project/matrix-core'
import type { PendingInvite } from '@trapez-project/matrix-core'
import { fetchUrlPreview as fetchPreview } from '../matrix/messages'
import { startCrypto, type CryptoProblem } from '../matrix/crypto'
import {
  makeKeyHolder,
  recoveryState as readRecoveryState,
  setUpRecovery as setUpRecoveryKeys,
  unlockRecovery as unlockThisDevice,
  type RecoveryProblem,
  type RecoverySetUp,
  type RecoveryState,
} from '../matrix/recovery'
import { forgetStoredData, openSyncStore } from '../matrix/stores'
import { browserStore } from '../utils/browserStore'
import type { LoginState, PresenceStatus, RoomMember, UrlPreviewResult } from '../types/matrix'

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
 * what the client alone can answer — the access token, media URLs, room
 * members, link previews — so that no other part has to reach past it.
 */
export function useSession(
  clientRef: RefObject<MatrixClient | null>,
  callbacks: SessionCallbacks,
) {

  const [loginState, setLoginState] = useState<LoginState>('loading')
  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  // Which device this is. Needed wherever a person can be signed in twice
  // at once and the two have to be told apart — a call is the first such
  // place. It is state and not a read of the client, so that what renders
  // from it changes when the session does.
  const [currentDeviceId, setCurrentDeviceId] = useState<string | null>(null)
  const [presence, setPresence] = useState<Record<string, PresenceStatus>>({})
  const [displayName, setDisplayName] = useState<string | null>(null)
  const [cryptoProblem, setCryptoProblem] = useState<CryptoProblem | null>(null)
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

  const start = useCallback(
    async (homeserver: string, userId: string, accessToken: string, deviceId: string) => {
      clientRef.current?.stopClient()

      // Opened before the client is built, because a browser that refuses to
      // persist answers with `undefined` and the session starts anyway —
      // syncing from scratch, which is what every session did until now.
      const store = await openSyncStore(userId)

      const client = await startSession(
        { homeserver, userId, accessToken, deviceId },
        {
          synced: () => {
            callbacksRef.current.onSynced()
            setLoginState('logged_in')
          },
          presence: (who, state) =>
            setPresence((prev) => ({ ...prev, [who]: state as PresenceStatus })),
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
            setCryptoProblem(await startCrypto(fresh, userId))
          },
        },
      )
      clientRef.current = client

      // A redaction never reaches `RoomEvent.Timeline`, so without this the
      // screen does not change when a message is deleted or a reaction taken
      // back. The SDK applies a redaction you sent yourself through
      // `addPendingEvent`, which marks the target redacted and emits
      // `RoomEvent.Redaction` instead of adding anything to the timeline; when
      // the server's copy comes back it is matched to that local echo and
      // emits `LocalEchoUpdated`, which is not a timeline event either. So the
      // room went quiet exactly where something had just changed.
      //
      // Found by a browser test: deleting a message left it on screen, and
      // taking a reaction back left the count where it was.
      //
      // This belongs beside the other handlers in `startSession`, in
      // `@trapez-project/matrix-core`. It is here until that lands.
      client.on(RoomEvent.Redaction, (_event, room) => {
        if (room) callbacksRef.current.onRoomActivity(room.roomId)
      })

      setCurrentUserId(userId)
      setCurrentDeviceId(client.getDeviceId())
      setLoginState('logged_in')

      readRecoveryState(client).then(setRecoveryState).catch(() => {})

      getOwnProfile(client, userId).then((profile) => {
        setDisplayName(profile.displayName)
        setAvatarUrl(profile.avatarUrl)
      })
    },
    [clientRef],
  )

  // Pick up a session left behind by the last visit. Where it is kept is the
  // browser store's business, not this hook's.
  useEffect(() => {
    const session = loadSession(browserStore)
    if (!session) {
      setLoginState('logged_out')
      return
    }

    start(session.homeserver, session.userId, session.accessToken, session.deviceId)
      .catch(() => {
        // A token the server no longer accepts, most often. Keeping it would
        // mean failing the same way on every reload.
        clearSession(browserStore)
        setLoginState('logged_out')
      })
    // Only on mount
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const login = useCallback(
    async (homeserver: string, user: string, password: string) => {
      const session = await signIn(homeserver, user, password)
      saveSession(browserStore, session)
      await start(session.homeserver, session.userId, session.accessToken, session.deviceId)
    },
    [start],
  )

  const register = useCallback(
    async (homeserver: string, user: string, password: string) => {
      const session = await signUp(homeserver, user, password)
      saveSession(browserStore, session)
      await start(session.homeserver, session.userId, session.accessToken, session.deviceId)
    },
    [start],
  )

  const logout = useCallback(() => {
    const client = clientRef.current
    const who = currentUserId
    clientRef.current = null
    endSession(client, browserStore)

    // Signing out has to mean the data is gone, not hidden. Everything this
    // account synced sits in databases that outlive the page — and so do this
    // device's encryption keys, which is the worse half. The next person at
    // this machine can open both in the developer tools.
    // Not awaited: the screen should go back to the sign-in form now, and
    // `forgetSyncStore` resolves whatever happens.
    if (who) void forgetStoredData(who)

    setLoginState('logged_out')
    setCurrentUserId(null)
    setCurrentDeviceId(null)
    setPresence({})
    setDisplayName(null)
    setAvatarUrl(null)
    callbacksRef.current.onSignedOut()
  }, [clientRef, currentUserId])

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
    (mxcUrl: string, width?: number, height?: number): string | null => {
      if (!clientRef.current) return null
      return mxcUrlToHttp(clientRef.current, mxcUrl, width, height)
    },
    [clientRef],
  )

  const getAccessToken = useCallback(
    () => clientRef.current?.getAccessToken() ?? null,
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
    currentUserId,
    currentDeviceId,
    presence,
    displayName,
    avatarUrl,
    cryptoProblem,
    recoveryState,
    setUpRecovery,
    unlockRecovery,
    login,
    register,
    logout,
    updateProfile,
    getRoomMembers,
    mxcToHttp,
    getAccessToken,
    fetchUrlPreview,
  }
}
