import { t as tNow } from '@lingui/core/macro'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../../hooks/useMatrix'
import CallStage from './CallStage'
import { explainCallProblem, type CallParticipant } from '../../matrix/rtc'
import { handleOf } from '../../utils/names'
import { focusWhenThere } from '../../a11y/focusWhenThere'

/**
 * The bar that stands above everything while a call is running.
 *
 * It lives above the three columns rather than inside the conversation,
 * because a call outlives the channel it started in: walking into another
 * channel to look something up must not hang up on anybody. That is the
 * whole reason this is a separate component and not part of the header.
 */
export default function CallBar() {
  const {
    callRoomId,
    callParticipants,
    callStatus,
    callMuted,
    callAudioBlocked,
    callMicrophones,
    callMicrophoneId,
    callCameraOn,
    callCameras,
    callCameraId,
    callBlurAvailable,
    callBlurred,
    callBlurStarting,
    callBlurTooSlow,
    callSharingScreen,
    callEncryption,
    callProblem,
    rooms,
    dmRooms,
    currentRoomId,
    selectRoom,
    getRoomMembers,
    currentUserId,
    leaveCall,
    dismissCallProblem,
    toggleMute,
    selectMicrophone,
    toggleCamera,
    selectCamera,
    toggleBlur,
    retryBlur,
    toggleScreenShare,
    startCallAudio,
    setCallAudioContainer,
  } = useMatrix()
  const { t } = useLingui()

  if (callRoomId === null) {
    // A call that failed to start leaves nothing to show its reason in: this
    // bar stands only while a call runs, and the failed join has already been
    // undone by the time the reason is known. So the reason was set and never
    // seen. The bar came up, said "Connecting…" and vanished, which reads as
    // being thrown out of the call for nothing. Found on the test instance.
    // It stays until it is put away, or until the next attempt replaces it.
    if (callProblem === null) return null
    const reason = explainCallProblem(callProblem)
    return (
      <section
        aria-label={t`Call`}
        className="flex shrink-0 items-start gap-2 border-b border-purple-800 bg-purple-900 px-3 py-2 text-sm text-purple-50"
      >
        <p role="alert" className="flex-1 rounded-md bg-red-900 px-2 py-1 text-xs text-red-50">
          <Trans>The call could not start. {reason}</Trans>
        </p>
        <button
          id="call-dismiss"
          type="button"
          onClick={(event) => {
            // The bar goes with the reason; the focus goes to the conversation.
            focusWhenThere(['main-content'], event.currentTarget)
            dismissCallProblem()
          }}
          className="min-h-6 shrink-0 rounded-md px-2 py-1 font-semibold hover:bg-purple-800"
        >
          <Trans>Dismiss</Trans>
        </button>
      </section>
    )
  }

  const room = [...rooms, ...dmRooms].find((candidate) => candidate.roomId === callRoomId)
  const roomName = room?.name ?? t`this channel`
  const members = getRoomMembers(callRoomId)
  const nameOf = (userId: string): string =>
    // Without a display name, who they are is the name they sign in with and,
    // for somebody from elsewhere, their server: a stranger on the call should
    // be recognisable as one.
    members.find((member) => member.userId === userId)?.displayName || handleOf(userId, currentUserId)

  return (
    <section
      aria-label={t`Call`}
      className="flex min-h-0 shrink-0 flex-col border-b border-purple-800 bg-purple-900 text-sm text-purple-50"
    >
      <CallStage participants={callParticipants} nameOf={nameOf} />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2">
      <div className="flex items-center gap-2">
        <span aria-hidden="true" className="text-base">
          📞
        </span>
        <span className="font-semibold">
          {callRoomId === currentRoomId ? (
            roomName
          ) : (
            <button
              type="button"
              onClick={() => selectRoom(callRoomId)}
              className="underline underline-offset-2 hover:text-white"
            >
              {roomName}
            </button>
          )}
        </span>
        {/*
          Announced, not just drawn. Somebody who cannot see the bar still
          needs to know when the call drops and comes back, and the status is
          the only place that says so.
        */}
        <span role="status" className="text-xs text-purple-200">
          {statusText(callStatus)}
        </span>
        {/*
          Said only of a call in an encrypted channel, and only while it is
          true of everybody's media: somebody whose client sends unencrypted
          can be heard by the media server, and then the bar says so instead.
          A call in a channel that is not encrypted says nothing here; the
          channel's header already does.
        */}
        {callEncryption === 'everybody' && (
          <span
            className="flex items-center gap-1 text-xs text-green-300"
            title={t`What is said and shown in this call is encrypted on each device, and the media server passes on what it cannot open.`}
          >
            <span aria-hidden="true">🔒</span>
            <Trans>End-to-end encrypted</Trans>
          </span>
        )}
        {callEncryption === 'not-everybody' && (
          <span
            className="flex items-center gap-1 text-xs font-semibold text-amber-300"
            title={t`Somebody in this call sends unencrypted media, which the media server can hear and see. They are marked in the list.`}
          >
            <span aria-hidden="true">🔓</span>
            <Trans>Not end-to-end encrypted for everybody</Trans>
          </span>
        )}
      </div>

      {/*
        Named, because there are now two lists in this bar: the pictures and
        the people. A screen reader announcing "list" twice tells nobody
        which one they have landed in.
      */}
      <ul aria-label={t`In this call`} className="flex flex-wrap items-center gap-2">
        {callParticipants.map((participant) => (
          <li key={participant.memberId}>
            <ParticipantChip
              participant={participant}
              name={nameOf(participant.userId)}
              encryptedCall={callEncryption !== 'none'}
            />
          </li>
        ))}
      </ul>

      {/*
        The controls wrap. In one line they are wider than a phone, and the
        page does not scroll sideways, so on an iPhone Mute and Leave were
        drawn past the edge of the screen where nobody could reach them.
      */}
      <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
        {callMicrophones.length > 1 && (
          <>
            <label className="sr-only" htmlFor="call-microphone">
              <Trans>Microphone</Trans>
            </label>
            <select
              id="call-microphone"
              value={callMicrophoneId ?? ''}
              onChange={(event) => void selectMicrophone(event.target.value)}
              className="max-w-40 min-h-6 truncate rounded-md border border-purple-700 bg-purple-800 px-2 py-1 text-xs text-purple-50"
            >
              <option value="">{t`Default microphone`}</option>
              {callMicrophones.map((microphone) => (
                <option key={microphone.deviceId} value={microphone.deviceId}>
                  {microphone.label}
                </option>
              ))}
            </select>
          </>
        )}

        {callCameras.length > 1 && (
          <>
            <label className="sr-only" htmlFor="call-camera">
              <Trans>Camera</Trans>
            </label>
            <select
              id="call-camera"
              value={callCameraId ?? ''}
              onChange={(event) => void selectCamera(event.target.value)}
              className="max-w-40 min-h-6 truncate rounded-md border border-purple-700 bg-purple-800 px-2 py-1 text-xs text-purple-50"
            >
              <option value="">{t`Default camera`}</option>
              {callCameras.map((camera) => (
                <option key={camera.deviceId} value={camera.deviceId}>
                  {camera.label}
                </option>
              ))}
            </select>
          </>
        )}

        <button
          type="button"
          onClick={() => void toggleCamera()}
          className="flex min-h-6 items-center gap-1 rounded-md bg-purple-800 px-2 py-1 text-xs font-medium transition-colors hover:bg-purple-700"
        >
          <span aria-hidden="true">{callCameraOn ? '📹' : '📷'}</span>
          {callCameraOn ? t`Turn camera off` : t`Turn camera on`}
        </button>

        {/*
          A switch, so its name stays put and its state is "pressed": with the
          camera off it says how the camera will start, and turning it on then
          sends nothing unblurred (see `setBlur` in matrix/callMedia.ts).
        */}
        {callBlurAvailable && (
          <button
            type="button"
            aria-pressed={callBlurred}
            onClick={() => void toggleBlur()}
            className={`flex min-h-6 items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors ${
              callBlurred ? 'bg-purple-50 text-purple-900 hover:bg-white' : 'bg-purple-800 hover:bg-purple-700'
            }`}
          >
            <span aria-hidden="true">🌫️</span>
            {t`Blur background`}
          </button>
        )}
        {/*
          Where the switch would be, so that a machine found too slow once,
          and since given a working graphics driver, is not left without the
          blur and without a word as to why.
        */}
        {callBlurTooSlow && (
          <button
            type="button"
            onClick={retryBlur}
            className="flex min-h-6 items-center gap-1 rounded-md bg-purple-800 px-2 py-1 text-xs font-medium transition-colors hover:bg-purple-700"
          >
            <span aria-hidden="true">🌫️</span>
            {t`Blur too slow here: try again`}
          </button>
        )}
        {/* Polite and without a role: the bar's one status is the connection's. */}
        {callBlurAvailable && (
          <span aria-live="polite" className="text-xs text-purple-100">
            {callBlurStarting ? t`Preparing the blur…` : ''}
          </span>
        )}

        <button
          type="button"
          onClick={() => void toggleScreenShare()}
          className="flex min-h-6 items-center gap-1 rounded-md bg-purple-800 px-2 py-1 text-xs font-medium transition-colors hover:bg-purple-700"
        >
          <span aria-hidden="true">🖥️</span>
          {callSharingScreen ? t`Stop sharing` : t`Share screen`}
        </button>

        {/*
          The three buttons above say what they will do, and the words change
          with the state: "Mute", then "Unmute". No `aria-pressed` with them,
          or a screen reader says "Unmute, toggle button, pressed", which
          reads as both at once. A label that changes or a pressed state that
          changes, never both.
        */}
        <button
          id="call-mute"
          type="button"
          onClick={() => void toggleMute()}
          className="flex min-h-6 items-center gap-1 rounded-md bg-purple-800 px-2 py-1 text-xs font-medium transition-colors hover:bg-purple-700"
        >
          <span aria-hidden="true">{callMuted ? '🔇' : '🎙️'}</span>
          {callMuted ? t`Unmute` : t`Mute`}
        </button>

        <button
          type="button"
          onClick={(event) => {
            // The bar goes; the focus goes to the conversation rather than
            // to the start call button, where a second Enter would rejoin.
            focusWhenThere(['main-content'], event.currentTarget)
            void leaveCall()
          }}
          className="min-h-6 rounded-md bg-red-600 px-3 py-1 text-xs font-semibold text-white transition-colors hover:bg-red-500"
        >
          <Trans>Leave</Trans>
        </button>
      </div>

      </div>

      {callAudioBlocked && (
        <div className="mx-3 mb-2 flex items-center gap-2 rounded-md bg-purple-800 px-2 py-1 text-xs">
          <span><Trans>Your browser is holding the sound back until you ask for it.</Trans></span>
          <button
            type="button"
            onClick={() => void startCallAudio()}
            className="min-h-6 rounded-md bg-purple-600 px-2 py-1 font-semibold text-white hover:bg-purple-500"
          >
            <Trans>Let the sound through</Trans>
          </button>
        </div>
      )}

      {callProblem !== null && (
        <p role="alert" className="mx-3 mb-2 rounded-md bg-red-900 px-2 py-1 text-xs text-red-50">
          {explainCallProblem(callProblem)}
        </p>
      )}

      {/*
        Where the other people's audio elements go. They are created by the
        media library rather than by React, because a `<audio>` that React
        re-creates on a render drops the stream attached to it. It is hidden
        rather than absent: an element outside the document plays nothing.
      */}
      <div ref={setCallAudioContainer} className="hidden" aria-hidden="true" />
    </section>
  )
}

function statusText(status: string): string {
  switch (status) {
    case 'connecting':
      return tNow`Connecting…`
    case 'reconnecting':
      return tNow`Reconnecting…`
    case 'connected':
      return tNow`Connected`
    case 'failed':
      return tNow`Not connected`
    default:
      return ''
  }
}

function ParticipantChip({
  participant,
  name,
  encryptedCall,
}: {
  participant: CallParticipant
  name: string
  encryptedCall: boolean
}) {
  const { t } = useLingui()
  const speaking = participant.media?.speaking === true
  const muted = participant.media?.muted === true
  // Nothing from the media server yet: they are in the call, we simply
  // cannot say anything about them. Saying "muted" would be a guess.
  // Read after the name, as in "Anna, muted, camera on": short phrases a
  // translator sees one at a time, so each says what it is for.
  const state =
    participant.media === undefined
      ? t({ message: 'joining', comment: 'Read after a name in a call: they are still joining' })
      : muted
        ? t({ message: 'muted', comment: 'Read after a name in a call: their microphone is off' })
        : speaking
          ? t({ message: 'speaking', comment: 'Read after a name in a call: they are talking now' })
          : t({ message: 'listening', comment: 'Read after a name in a call: in it, microphone on, quiet' })
  // The tiles above say who is on camera by showing them, which is no help
  // to somebody using a screen reader. The chip says it in words.
  const camera =
    participant.media?.camera === true
      ? `, ${t({ message: 'camera on', comment: 'Read after a name in a call' })}`
      : ''
  const sharing =
    participant.media?.sharing === true
      ? `, ${t({ message: 'showing their screen', comment: 'Read after a name in a call' })}`
      : ''
  // In an encrypted call, the one person the media server can hear.
  const unencrypted = encryptedCall && participant.media?.encrypted === false

  return (
    <span
      className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${
        speaking ? 'bg-green-500 text-green-950' : 'bg-purple-800 text-purple-100'
      }`}
    >
      <span aria-hidden="true">{participant.media === undefined ? '⏳' : muted ? '🔇' : '🎙️'}</span>
      {name}
      {unencrypted && (
        <span className="font-semibold text-amber-300">
          <span aria-hidden="true">🔓</span>{' '}
          <Trans comment="After a name in a call: what they send is not encrypted end to end">not encrypted</Trans>
        </span>
      )}
      {participant.isSelf && (
        <span className="text-purple-300">
          <Trans comment="After your own name in the list of people in a call">(you)</Trans>
        </span>
      )}
      <span className="sr-only">
        , {state}
        {camera}
        {sharing}
      </span>
    </span>
  )
}
