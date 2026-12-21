import { useMatrix } from '../../hooks/useMatrix'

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
    getRoomMembers,
    answerCall,
    declineCall,
  } = useMatrix()

  if (incomingCall === undefined) return null

  const room = [...rooms, ...dmRooms].find(
    (candidate) => candidate.roomId === incomingCall.roomId,
  )
  const roomName = room?.name ?? 'a channel'
  const caller =
    getRoomMembers(incomingCall.roomId).find(
      (member) => member.userId === incomingCall.callerId,
    )?.displayName ?? incomingCall.callerId
  const kind = incomingCall.intent === 'm.video' ? 'video call' : 'call'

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
