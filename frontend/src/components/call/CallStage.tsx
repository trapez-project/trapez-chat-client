import { useEffect, useRef } from 'react'
import { useMatrix } from '../../hooks/useMatrix'
import type { CallParticipant } from '../../matrix/rtc'

/**
 * The pictures: one tile per camera that is on.
 *
 * Only cameras appear here. Somebody taking part in sound alone stays in the
 * row of chips below, where they were before anybody switched a camera on —
 * a tile showing nothing but a name would take space from the people who are
 * actually visible, and a call where most people are audio-only is the
 * ordinary case rather than the exception.
 *
 * The whole thing is absent when no camera is on, so an audio call looks
 * exactly as it did before video existed.
 */
export default function CallStage({
  participants,
  nameOf,
}: {
  participants: CallParticipant[]
  nameOf: (userId: string) => string
}) {
  const visible = participants.filter(
    (participant) => participant.media?.camera === true && participant.mediaIdentity !== undefined,
  )
  if (visible.length === 0) return null

  return (
    <ul
      aria-label="Cameras"
      className={`grid max-h-[40vh] min-h-0 shrink gap-2 overflow-y-auto bg-purple-950 p-2 ${columnsFor(visible.length)}`}
    >
      {visible.map((participant) => (
        <li key={participant.memberId} className="min-w-0">
          <VideoTile participant={participant} name={nameOf(participant.userId)} />
        </li>
      ))}
    </ul>
  )
}

/**
 * How many tiles stand beside each other.
 *
 * Written out rather than computed, because Tailwind reads the class names
 * out of the source: a name built at runtime is never in the stylesheet.
 */
function columnsFor(count: number): string {
  if (count === 1) return 'grid-cols-1'
  if (count <= 4) return 'grid-cols-2'
  if (count <= 9) return 'grid-cols-3'
  return 'grid-cols-4'
}

function VideoTile({ participant, name }: { participant: CallParticipant; name: string }) {
  const { attachCallVideo } = useMatrix()
  const video = useRef<HTMLVideoElement>(null)
  const identity = participant.mediaIdentity

  useEffect(() => {
    const element = video.current
    if (element === null || identity === undefined) return
    // The media half owns what goes into the element, and hands back the way
    // to undo it — which is exactly what an effect wants to return.
    return attachCallVideo(identity, element)
  }, [attachCallVideo, identity])

  const speaking = participant.media?.speaking === true

  return (
    <div
      className={`relative aspect-video w-full overflow-hidden rounded-md bg-black ${
        speaking ? 'ring-2 ring-green-400' : ''
      }`}
    >
      <video
        ref={video}
        autoPlay
        playsInline
        // Our own picture is already in the room we are sitting in. Playing it
        // back would be an echo, and browsers would rather we did not ask.
        muted
        className={`h-full w-full object-cover ${participant.isSelf ? '-scale-x-100' : ''}`}
      />
      <span className="absolute bottom-1 left-1 max-w-[90%] truncate rounded bg-black/60 px-1.5 py-0.5 text-xs text-white">
        {name}
        {participant.isSelf && <span className="text-purple-300"> (you)</span>}
      </span>
    </div>
  )
}
