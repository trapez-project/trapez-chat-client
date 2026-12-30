import { useEffect, useRef, useState } from 'react'
import { t as tNow } from '@lingui/core/macro'
import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../../hooks/useMatrix'
import CallStage from './CallStage'
import { explainCallProblem, onCamera, screenShareIn, type CallParticipant } from '../../matrix/rtc'
import { handleOf } from '../../utils/names'
import { focusWhenThere } from '../../a11y/focusWhenThere'
import {
  BlurIcon,
  CameraIcon,
  DevicesIcon,
  ExpandIcon,
  HangUpIcon,
  LockIcon,
  MicIcon,
  MinimizeIcon,
  ScreenIcon,
} from './icons'

/** Where the call is drawn: see `CallBar`. */
type Look = 'band' | 'screen'

/**
 * The call, while one is running.
 *
 * It lives above the three columns rather than inside the conversation,
 * because a call outlives the channel it started in: walking into another
 * channel to look something up must not hang up on anybody. That is the
 * whole reason this is a separate component and not part of the header.
 *
 * Three shapes, one call:
 *
 * - **The band** — on a screen with room for both, a strip above the
 *   conversation: the pictures, who is in the call, and a row of buttons.
 * - **The screen** — on a phone, held either way (`compact`), the call takes
 *   the whole screen: the pictures fill it and the buttons float over them,
 *   as on every phone call people already know. Found on an iPhone: as a
 *   band, upright it did not fit at all, and turned on its side it was a
 *   jumble of wrapped buttons over a sliver of video.
 * - **The strip** — the screen made small (`minimized`), to read the
 *   conversation while the call goes on: one line, with the microphone, the
 *   way back to the call, and Leave.
 *
 * The buttons carry pictures rather than words, the shapes every call uses:
 * the words were what made the band too wide. Each keeps its words as its
 * name, for screen readers and as the tooltip.
 */
export default function CallBar({
  compact = false,
  minimized = false,
  onMinimize,
  onExpand,
}: {
  /** A phone: the call takes the whole screen. */
  compact?: boolean
  /** On a phone, made small to read the conversation. */
  minimized?: boolean
  onMinimize?: () => void
  onExpand?: () => void
}) {
  const {
    callRoomId,
    callParticipants,
    callStatus,
    callEncryption,
    callProblem,
    rooms,
    dmRooms,
    currentRoomId,
    selectRoom,
    getRoomMembers,
    currentUserId,
    dismissCallProblem,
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
  const goToRoom = callRoomId === currentRoomId ? undefined : () => selectRoom(callRoomId)

  const people = (
    // Named, because there are two lists in the call: the pictures and the
    // people. A screen reader announcing "list" twice tells nobody which one
    // they have landed in.
    <ul
      aria-label={t`In this call`}
      className={
        compact
          ? onCamera(callParticipants).length > 0 || screenShareIn(callParticipants) !== undefined
            ? 'relative z-10 flex gap-2 overflow-x-auto px-3 pb-2'
            : 'relative z-10 m-auto flex flex-col items-center gap-3 px-3'
          : 'flex flex-wrap items-center gap-2'
      }
    >
      {callParticipants.map((participant) => (
        <li key={participant.memberId} className="shrink-0">
          <ParticipantChip
            participant={participant}
            name={nameOf(participant.userId)}
            encryptedCall={callEncryption !== 'none'}
            look={compact ? 'screen' : 'band'}
          />
        </li>
      ))}
    </ul>
  )

  const body = !compact ? (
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
          <RoomName name={roomName} goToRoom={goToRoom} />
          <CallStatus status={callStatus} />
          <EncryptionBadge encryption={callEncryption} />
        </div>
        {people}
        {/*
          They wrap. In one line the old, worded buttons were wider than a
          phone, and the page does not scroll sideways, so on an iPhone Mute
          and Leave were drawn past the edge of the screen.
        */}
        <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
          <Controls look="band" />
        </div>
      </div>
      <Notices look="band" />
    </section>
  ) : minimized ? (
    <section
      aria-label={t`Call`}
      className="flex shrink-0 items-center gap-2 border-b border-purple-800 bg-purple-900 px-3 py-1.5 text-sm text-purple-50"
    >
      <span aria-hidden="true">📞</span>
      <div className="flex min-w-0 flex-1 items-center gap-2">
        <RoomName name={roomName} goToRoom={goToRoom} />
        <CallStatus status={callStatus} />
        <EncryptionBadge encryption={callEncryption} short />
      </div>
      <MuteButton look="band" />
      <ControlButton
        id="call-expand"
        look="band"
        label={t`Show the call`}
        onClick={(event) => {
          focusWhenThere(['call-minimize'], event.currentTarget)
          onExpand?.()
        }}
      >
        <ExpandIcon />
      </ControlButton>
      <LeaveButton look="band" />
    </section>
  ) : (
    <ScreenCall onMinimize={onMinimize}>
      <CallStage participants={callParticipants} nameOf={nameOf} layout="screen" />
      <div className="relative z-10 flex items-start gap-2 bg-linear-to-b from-black/70 to-transparent px-3 pt-3 pb-6">
        <ControlButton
          id="call-minimize"
          look="screen"
          label={t`Back to the conversation`}
          onClick={(event) => {
            focusWhenThere(['call-expand'], event.currentTarget)
            onMinimize?.()
          }}
        >
          <MinimizeIcon className="h-6 w-6" />
        </ControlButton>
        <div className="min-w-0 flex-1 pt-1">
          <p className="truncate text-base font-semibold">
            <RoomName
              name={roomName}
              goToRoom={
                goToRoom === undefined
                  ? undefined
                  : () => {
                      goToRoom()
                      onMinimize?.()
                    }
              }
            />
          </p>
          <p className="flex flex-wrap items-center gap-x-2 text-xs text-white/80">
            <CallStatus status={callStatus} />
            <EncryptionBadge encryption={callEncryption} />
          </p>
        </div>
      </div>
      {people}
      <div className="flex-1" />
      <div className="relative z-10">
        <Notices look="screen" />
      </div>
      <div className="relative z-10 flex flex-wrap items-center justify-center gap-3 bg-linear-to-t from-black/70 to-transparent px-3 pt-8 pb-5">
        <Controls look="screen" />
      </div>
    </ScreenCall>
  )

  return (
    <>
      {body}
      {/*
        Where the other people's audio elements go. They are created by the
        media library rather than by React, because a `<audio>` that React
        re-creates on a render drops the stream attached to it. Beside the
        call rather than in it, so it stays the same element whichever shape
        the call has: hidden rather than absent, because an element outside
        the document plays nothing.
      */}
      <div ref={setCallAudioContainer} className="hidden" aria-hidden="true" />
    </>
  )
}

/**
 * The call filling a phone's screen.
 *
 * Escape makes it small, as it closes anything else that covers the page.
 * The focus is brought in when it opens: the button that started the call
 * is now underneath it, out of reach (see `MainView`).
 */
function ScreenCall({ onMinimize, children }: { onMinimize?: () => void; children: React.ReactNode }) {
  const { t } = useLingui()
  useEffect(() => {
    focusWhenThere(['call-mute', 'call-minimize'], null)
  }, [])
  return (
    <section
      aria-label={t`Call`}
      onKeyDown={(event) => {
        if (event.key !== 'Escape' || event.defaultPrevented) return
        event.preventDefault()
        focusWhenThere(['call-expand'], document.activeElement)
        onMinimize?.()
      }}
      className="fixed inset-0 z-40 flex flex-col overflow-hidden bg-black text-sm text-white"
    >
      {children}
    </section>
  )
}

function RoomName({ name, goToRoom }: { name: string; goToRoom?: () => void }) {
  if (goToRoom === undefined) return <span className="truncate font-semibold">{name}</span>
  return (
    <button
      type="button"
      onClick={goToRoom}
      className="truncate font-semibold underline underline-offset-2 hover:text-white"
    >
      {name}
    </button>
  )
}

/**
 * Announced, not just drawn. Somebody who cannot see the call still needs to
 * know when it drops and comes back, and the status is the only place that
 * says so.
 */
function CallStatus({ status }: { status: string }) {
  return (
    <span role="status" className="text-xs opacity-80">
      {statusText(status)}
    </span>
  )
}

/**
 * Said only of a call in an encrypted channel, and only while it is true of
 * everybody's media: somebody whose client sends unencrypted can be heard by
 * the media server, and then the call says so instead. A call in a channel
 * that is not encrypted says nothing here; the channel's header already does.
 */
function EncryptionBadge({ encryption, short = false }: { encryption: string; short?: boolean }) {
  const { t } = useLingui()
  if (encryption === 'everybody') {
    const words = t`End-to-end encrypted`
    return (
      <span
        className="flex shrink-0 items-center gap-1 text-xs text-green-300"
        title={t`What is said and shown in this call is encrypted on each device, and the media server passes on what it cannot open.`}
      >
        <LockIcon />
        {short ? <span className="sr-only">{words}</span> : words}
      </span>
    )
  }
  if (encryption === 'not-everybody') {
    return (
      <span
        className="flex shrink-0 items-center gap-1 text-xs font-semibold text-amber-300"
        title={t`Somebody in this call sends unencrypted media, which the media server can hear and see. They are marked in the list.`}
      >
        <LockIcon open />
        <Trans>Not end-to-end encrypted for everybody</Trans>
      </span>
    )
  }
  return null
}

/**
 * A round button with a picture on it, and its words as its name.
 *
 * The words are the name and the tooltip, never both a changing name and a
 * pressed state: "Unmute, toggle button, pressed" reads as both at once. The
 * buttons whose words change with the state (Mute, then Unmute) have no
 * `aria-pressed`; the blur, whose name stays put, has.
 */
function ControlButton({
  look,
  label,
  onClick,
  pressed,
  id,
  children,
}: {
  look: Look
  label: string
  onClick: (event: React.MouseEvent<HTMLButtonElement>) => void
  pressed?: boolean
  id?: string
  children: React.ReactNode
}) {
  const shape =
    look === 'screen'
      ? 'h-12 w-12 backdrop-blur-md ' + (pressed ? 'bg-white text-gray-900' : 'bg-white/15 text-white hover:bg-white/25')
      : 'h-9 w-9 ' + (pressed ? 'bg-purple-50 text-purple-900 hover:bg-white' : 'bg-purple-800 text-purple-50 hover:bg-purple-700')
  return (
    <button
      id={id}
      type="button"
      aria-label={label}
      title={label}
      aria-pressed={pressed}
      onClick={onClick}
      className={`flex shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${shape}`}
    >
      {children}
    </button>
  )
}

function iconSize(look: Look): string {
  return look === 'screen' ? 'h-6 w-6' : 'h-5 w-5'
}

function MuteButton({ look }: { look: Look }) {
  const { callMuted, toggleMute } = useMatrix()
  const { t } = useLingui()
  return (
    <ControlButton id="call-mute" look={look} label={callMuted ? t`Unmute` : t`Mute`} onClick={() => void toggleMute()}>
      <MicIcon off={callMuted} className={iconSize(look)} />
    </ControlButton>
  )
}

function LeaveButton({ look }: { look: Look }) {
  const { leaveCall } = useMatrix()
  const { t } = useLingui()
  const label = t`Leave`
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={(event) => {
        // The call goes; the focus goes to the conversation rather than to
        // the start call button, where a second Enter would rejoin.
        focusWhenThere(['main-content'], event.currentTarget)
        void leaveCall()
      }}
      className={`flex shrink-0 items-center justify-center rounded-full bg-red-600 text-white transition-colors hover:bg-red-500 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
        look === 'screen' ? 'h-12 w-16' : 'h-9 w-12'
      }`}
    >
      <HangUpIcon className={iconSize(look)} />
    </button>
  )
}

/**
 * Whether this browser can show a screen at all.
 *
 * An iPhone cannot: Safari on iOS has no `getDisplayMedia`. The button was
 * there anyway and could only fail, so it is offered where it can work.
 */
function canShareScreen(): boolean {
  return typeof navigator !== 'undefined' && typeof navigator.mediaDevices?.getDisplayMedia === 'function'
}

/** Microphone, camera, blur, screen, devices, Leave: the same row in both looks. */
function Controls({ look }: { look: Look }) {
  const {
    callCameraOn,
    callBlurAvailable,
    callBlurred,
    callSharingScreen,
    toggleCamera,
    toggleBlur,
    toggleScreenShare,
  } = useMatrix()
  const { t } = useLingui()
  const size = iconSize(look)

  return (
    <>
      <MuteButton look={look} />
      <ControlButton
        look={look}
        label={callCameraOn ? t`Turn camera off` : t`Turn camera on`}
        onClick={() => void toggleCamera()}
      >
        <CameraIcon off={!callCameraOn} className={size} />
      </ControlButton>
      {/*
        A switch, so its name stays put and its state is "pressed": with the
        camera off it says how the camera will start, and turning it on then
        sends nothing unblurred (see `setBlur` in matrix/callMedia.ts).
      */}
      {callBlurAvailable && (
        <ControlButton look={look} label={t`Blur background`} pressed={callBlurred} onClick={() => void toggleBlur()}>
          <BlurIcon className={size} />
        </ControlButton>
      )}
      {canShareScreen() && (
        <ControlButton
          look={look}
          label={callSharingScreen ? t`Stop sharing` : t`Share screen`}
          onClick={() => void toggleScreenShare()}
        >
          <ScreenIcon sharing={callSharingScreen} className={size} />
        </ControlButton>
      )}
      <DeviceSettings look={look} />
      <LeaveButton look={look} />
    </>
  )
}

/**
 * Which microphone and which camera, behind one button.
 *
 * Two lists of devices in the row were most of its width, for a choice made
 * once a call, if at all. Offered only when there is something to choose.
 */
function DeviceSettings({ look }: { look: Look }) {
  const { callMicrophones, callMicrophoneId, callCameras, callCameraId, selectMicrophone, selectCamera } = useMatrix()
  const { t } = useLingui()
  const [open, setOpen] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)

  // A tap anywhere else puts it away, as a menu would.
  useEffect(() => {
    if (!open) return
    const away = (event: PointerEvent): void => {
      if (box.current !== null && !box.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', away)
    return () => document.removeEventListener('pointerdown', away)
  }, [open])

  if (callMicrophones.length <= 1 && callCameras.length <= 1) return null

  const field =
    'w-full truncate rounded-md border border-purple-700 bg-purple-800 px-2 py-1.5 text-sm text-purple-50'
  const label = t`Microphone and camera`

  return (
    <div ref={box} className="relative">
      <button
        ref={button}
        type="button"
        aria-label={label}
        title={label}
        aria-expanded={open}
        aria-controls="call-devices"
        onClick={() => setOpen((was) => !was)}
        className={`flex shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white ${
          look === 'screen'
            ? `h-12 w-12 backdrop-blur-md ${open ? 'bg-white text-gray-900' : 'bg-white/15 text-white hover:bg-white/25'}`
            : `h-9 w-9 ${open ? 'bg-purple-50 text-purple-900' : 'bg-purple-800 text-purple-50 hover:bg-purple-700'}`
        }`}
      >
        <DevicesIcon className={iconSize(look)} />
      </button>
      {open && (
        <div
          id="call-devices"
          role="group"
          aria-label={label}
          onKeyDown={(event) => {
            if (event.key !== 'Escape') return
            // Handled here, so the phone's call does not take the same
            // Escape as "make the call small".
            event.preventDefault()
            setOpen(false)
            button.current?.focus()
          }}
          className={`absolute right-0 z-30 flex w-64 flex-col gap-3 rounded-lg bg-purple-950 p-3 text-left text-purple-50 shadow-xl ring-1 ring-purple-700 ${
            look === 'screen' ? 'bottom-full mb-3' : 'top-full mt-2'
          }`}
        >
          {callMicrophones.length > 1 && (
            <label className="flex flex-col gap-1 text-xs font-medium">
              <Trans>Microphone</Trans>
              <select
                id="call-microphone"
                value={callMicrophoneId ?? ''}
                onChange={(event) => void selectMicrophone(event.target.value)}
                className={field}
              >
                <option value="">{t`Default microphone`}</option>
                {callMicrophones.map((microphone) => (
                  <option key={microphone.deviceId} value={microphone.deviceId}>
                    {microphone.label}
                  </option>
                ))}
              </select>
            </label>
          )}
          {callCameras.length > 1 && (
            <label className="flex flex-col gap-1 text-xs font-medium">
              <Trans>Camera</Trans>
              <select
                id="call-camera"
                value={callCameraId ?? ''}
                onChange={(event) => void selectCamera(event.target.value)}
                className={field}
              >
                <option value="">{t`Default camera`}</option>
                {callCameras.map((camera) => (
                  <option key={camera.deviceId} value={camera.deviceId}>
                    {camera.label}
                  </option>
                ))}
              </select>
            </label>
          )}
        </div>
      )}
    </div>
  )
}

/** What the call has to say beyond its buttons: the sound held back, the blur, a problem. */
function Notices({ look }: { look: Look }) {
  const { callAudioBlocked, callBlurAvailable, callBlurStarting, callBlurTooSlow, callProblem, startCallAudio, retryBlur } =
    useMatrix()
  const { t } = useLingui()
  const panel =
    look === 'screen'
      ? 'mx-3 mb-2 flex items-center gap-2 rounded-lg bg-black/60 px-3 py-2 text-xs backdrop-blur-md'
      : 'mx-3 mb-2 flex items-center gap-2 rounded-md bg-purple-800 px-2 py-1 text-xs'
  const action =
    look === 'screen'
      ? 'min-h-6 shrink-0 rounded-md bg-white px-2 py-1 font-semibold text-gray-900 hover:bg-purple-50'
      : 'min-h-6 shrink-0 rounded-md bg-purple-600 px-2 py-1 font-semibold text-white hover:bg-purple-500'

  return (
    <>
      {callAudioBlocked && (
        <div className={panel}>
          <span className="flex-1">
            <Trans>Your browser is holding the sound back until you ask for it.</Trans>
          </span>
          <button type="button" onClick={() => void startCallAudio()} className={action}>
            <Trans>Let the sound through</Trans>
          </button>
        </div>
      )}
      {/*
        Where the switch would be, so that a machine found too slow once, and
        since given a working graphics driver, is not left without the blur
        and without a word as to why.
      */}
      {callBlurTooSlow && (
        <div className={panel}>
          <BlurIcon className="h-4 w-4 shrink-0" />
          <button type="button" onClick={retryBlur} className={action}>
            {t`Blur too slow here: try again`}
          </button>
        </div>
      )}
      {/* Polite and without a role: the call's one status is the connection's. */}
      {callBlurAvailable && (
        <span aria-live="polite" className={callBlurStarting ? panel : 'sr-only'}>
          {callBlurStarting ? t`Preparing the blur…` : ''}
        </span>
      )}
      {callProblem !== null && (
        <p role="alert" className="mx-3 mb-2 rounded-md bg-red-900 px-2 py-1 text-xs text-red-50">
          {explainCallProblem(callProblem)}
        </p>
      )}
    </>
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
  look,
}: {
  participant: CallParticipant
  name: string
  encryptedCall: boolean
  look: Look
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
  // The pictures say who is on camera by showing them, which is no help to
  // somebody using a screen reader. The chip says it in words.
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
  const quiet =
    look === 'screen' ? 'bg-black/50 text-white backdrop-blur-md' : 'bg-purple-800 text-purple-100'

  return (
    <span
      className={`flex items-center gap-1 rounded-full px-2 py-0.5 text-xs ${
        speaking ? 'bg-green-500 text-green-950' : quiet
      }`}
    >
      {participant.media === undefined ? (
        <span aria-hidden="true">⏳</span>
      ) : (
        <MicIcon off={muted} className="h-3.5 w-3.5" />
      )}
      {name}
      {unencrypted && (
        <span className="flex items-center gap-0.5 font-semibold text-amber-300">
          <LockIcon open className="h-3 w-3" />
          <Trans comment="After a name in a call: what they send is not encrypted end to end">not encrypted</Trans>
        </span>
      )}
      {participant.isSelf && (
        <span className="opacity-70">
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
