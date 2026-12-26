import { useMatrix } from '../../hooks/useMatrix'
import { useIncomingCallAlert } from '../../hooks/useIncomingCallAlert'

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

  const room = [...rooms, ...dmRooms].find(
    (candidate) => candidate.roomId === incomingCall?.roomId,
  )
  const roomName = room?.name ?? 'a channel'
  const caller =
    incomingCall === undefined
      ? ''
      : (getRoomMembers(incomingCall.roomId).find(
          (member) => member.userId === incomingCall.callerId,
        )?.displayName ?? incomingCall.callerId)
  const kind = incomingCall?.intent === 'm.video' ? 'video call' : 'call'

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
          roomName,
          video: incomingCall.intent === 'm.video',
        },
  )

  if (incomingCall === undefined) return null

  return (
    <section
      aria-label="Incoming call"
      className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-emerald-700 bg-emerald-800 px-3 py-2 text-sm text-emerald-50"
    >
      {/*
        Announced as well as drawn. A ring that only shows up in colour is a
        ring that a screen-reader user finds out about when it has stopped.
      */}
      <p role="status" className="font-semibold">
        <span aria-hidden="true" className="mr-2 text-base">
          📲
        </span>
        {caller} is starting a {kind} in {roomName}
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
          Ringing silently: tap anywhere to hear it
        </p>
      )}

      <div className="ml-auto flex items-center gap-2">
        <button
          type="button"
          onClick={() => void answerCall()}
          className="min-h-6 rounded-md bg-emerald-50 px-3 py-1 font-semibold text-emerald-900 hover:bg-white"
        >
          Answer
        </button>
        <button
          type="button"
          onClick={() => void declineCall()}
          className="min-h-6 rounded-md border border-emerald-500 px-3 py-1 hover:bg-emerald-700"
        >
          Decline
        </button>
      </div>
    </section>
  )
}
