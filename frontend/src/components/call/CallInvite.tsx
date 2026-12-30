import { Trans, useLingui } from '@lingui/react/macro'
import { useMatrix } from '../../hooks/useMatrix'
import { useIncomingCallAlert } from '../../hooks/useIncomingCallAlert'
import { focusWhenThere } from '../../a11y/focusWhenThere'

/**
 * The panel that says somebody is calling, and offers the two answers.
 *
 * It stands where the call bar stands, above the three columns, because a
 * call can ring from a channel that is not the one on screen — and a ring
 * tucked into a channel you are not looking at is a ring you miss.
 *
 * Deliberately only ever one at a time. Two calls arriving at once is rare,
 * and a stack of ringing panels would turn a rare moment into a confusing
 * one; the second ring waits its turn and is still there afterwards.
 */
export default function CallInvite() {
  const {
    incomingCall,
    rooms,
    dmRooms,
    mutedRoomIds,
    getRoomMembers,
    answerCall,
    declineCall,
  } = useMatrix()
  const { t } = useLingui()

  const room = [...rooms, ...dmRooms].find(
    (candidate) => candidate.roomId === incomingCall?.roomId,
  )
  const roomName = room?.name
  // A conversation between two people is named after the other one, so
  // "Alice is starting a call in Alice" would be the sentence. Said as what
  // it is instead.
  const direct =
    room !== undefined && dmRooms.some((dm) => dm.roomId === room.roomId) && room.isGroupDm !== true
  const caller =
    incomingCall === undefined
      ? ''
      : (getRoomMembers(incomingCall.roomId).find(
          (member) => member.userId === incomingCall.callerId,
        )?.displayName ?? incomingCall.callerId)
  const video = incomingCall?.intent === 'm.video'

  /*
    A muted channel rings quietly: no sound, no notification, but the bar
    stays. Muting a channel says "stop interrupting me", which is not the
    same as "hide calls from me" — and a call that was hidden outright would
    be a call nobody could answer, which is a worse surprise than a silent
    one. The hook is called unconditionally, as hooks must be; what changes
    is whether there is anything to announce.
  */
  const { soundNeedsTap } = useIncomingCallAlert(
    incomingCall === undefined || mutedRoomIds.includes(incomingCall.roomId)
      ? null
      : {
          key: incomingCall.notificationId,
          callerName: caller,
          roomName: roomName ?? '',
          video,
          direct: direct || roomName === undefined,
        },
  )

  if (incomingCall === undefined) return null

  return (
    <section
      aria-label={t`Incoming call`}
      className="relative z-50 flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-emerald-700 bg-emerald-800 px-3 py-2 text-sm text-emerald-50"
    >
      {/*
        Announced as well as drawn. A ring that only shows up in colour is a
        ring that a screen-reader user finds out about when it has stopped.
      */}
      <p role="status" className="font-semibold">
        <span aria-hidden="true" className="mr-2 text-base">
          📲
        </span>
        {/*
          Whole sentences, one for each case: another language puts the
          kind of call and the place in other spots, and agrees them.
        */}
        {direct || roomName === undefined
          ? video
            ? t`${caller} is starting a video call with you`
            : t`${caller} is starting a call with you`
          : video
            ? t`${caller} is starting a video call in ${roomName}`
            : t`${caller} is starting a call in ${roomName}`}
      </p>
      {/*
        The browser is holding the ring's sound back until the page is
        touched — on an iPhone, what a page left alone for a while falls back
        to. Said here because a phone that rings silently and a phone that
        cannot ring at all look the same otherwise, to the person holding it
        and to whoever is trying to find out why. Any tap lets it out, this
        line included.
      */}
      {soundNeedsTap && (
        <p className="text-xs text-emerald-100">
          <span aria-hidden="true" className="mr-1">🔇</span>
          <Trans>Ringing silently: tap anywhere to hear it</Trans>
        </p>
      )}

      <div className="ml-auto flex items-center gap-2">
        {/* Both take this panel away, and the focus with it. Answering puts
            it in the call bar, declining in the conversation. */}
        <button
          type="button"
          onClick={(event) => {
            focusWhenThere(['call-mute', 'call-dismiss'], event.currentTarget)
            void answerCall()
          }}
          className="min-h-6 rounded-md bg-emerald-50 px-3 py-1 font-semibold text-emerald-900 hover:bg-white"
        >
          <Trans>Answer</Trans>
        </button>
        <button
          type="button"
          onClick={(event) => {
            focusWhenThere(['main-content'], event.currentTarget)
            void declineCall()
          }}
          className="min-h-6 rounded-md border border-emerald-500 px-3 py-1 hover:bg-emerald-700"
        >
          <Trans>Decline</Trans>
        </button>
      </div>
    </section>
  )
}
