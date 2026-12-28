import { useEffect, useRef, useState } from 'react'
import { useLingui } from '@lingui/react/macro'
import { useMatrix } from '../../hooks/useMatrix'
import { TILE_LIMIT, onCamera, screenShareIn, speakerToShow } from '../../matrix/rtc'
import type { CallParticipant } from '../../matrix/rtc'
import type { VideoSource } from '../../matrix/callMedia'

/**
 * The pictures: screens and cameras.
 *
 * Only cameras that are on appear. Somebody taking part in sound alone stays
 * in the row of names below, where they were before video existed — a tile
 * showing nothing but a name would take space from the people who are
 * actually visible, and a call where most people are audio-only is the
 * ordinary case rather than the exception.
 *
 * Three layouts, in this order of precedence:
 *
 * 1. **Somebody is showing a screen.** That is what everybody is looking at,
 *    so it takes the stage and the cameras become a strip beneath it.
 * 2. **Few enough cameras to show them all** — up to `TILE_LIMIT`. Everybody
 *    the same size, which is what people expect and what keeps a meeting of
 *    equals looking like one.
 * 3. **Too many to show them all.** One person large and the rest in the
 *    strip, rather than paging: this stage is a band above a conversation,
 *    not a room of its own, and a page nobody is looking at is a person
 *    hidden behind a click.
 *
 * The whole thing is absent when nothing is being shown, so a call in sound
 * alone looks exactly as it did before video existed.
 */
export default function CallStage({
  participants,
  nameOf,
}: {
  participants: CallParticipant[]
  nameOf: (userId: string) => string
}) {
  const { t } = useLingui()
  // Who held the stage a moment ago, so that it does not jump on every
  // "mhm". Kept in state and adjusted during the render that needs it, which
  // is React's own answer to deriving a value that has a memory.
  const [held, setHeld] = useState<string | null>(null)

  const cameras = onCamera(participants)
  const screen = screenShareIn(participants)
  const crowded = cameras.length > TILE_LIMIT
  const speaker = speakerToShow(participants, held)

  if (crowded && speaker !== undefined && speaker.memberId !== held) setHeld(speaker.memberId)

  if (cameras.length === 0 && screen === undefined) return null

  const featured =
    screen !== undefined
      ? { participant: screen, source: 'screen' as VideoSource }
      : crowded && speaker !== undefined
        ? { participant: speaker, source: 'camera' as VideoSource }
        : undefined

  const strip =
    featured === undefined
      ? []
      : cameras.filter(
          (camera) => featured.source === 'screen' || camera.memberId !== featured.participant.memberId,
        )

  return (
    <div className="flex max-h-[45vh] min-h-0 shrink flex-col gap-2 bg-purple-950 p-2">
      {featured !== undefined && (
        <div className="min-h-0 flex-1">
          <VideoTile
            participant={featured.participant}
            source={featured.source}
            name={nameOf(featured.participant.userId)}
            featured
          />
        </div>
      )}

      <ul
        aria-label={featured === undefined ? t`Cameras` : t`Other cameras`}
        className={
          featured === undefined
            ? `grid min-h-0 gap-2 overflow-y-auto ${columnsFor(cameras.length)}`
            : 'flex shrink-0 gap-2 overflow-x-auto'
        }
      >
        {(featured === undefined ? cameras : strip).map((participant) => (
          <li key={participant.memberId} className={featured === undefined ? 'min-w-0' : 'w-32 shrink-0'}>
            <VideoTile participant={participant} source="camera" name={nameOf(participant.userId)} />
          </li>
        ))}
      </ul>
    </div>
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
  return 'grid-cols-3'
}

function VideoTile({
  participant,
  source,
  name,
  featured = false,
}: {
  participant: CallParticipant
  source: VideoSource
  name: string
  featured?: boolean
}) {
  const { attachCallVideo } = useMatrix()
  const { t } = useLingui()
  const video = useRef<HTMLVideoElement>(null)
  const identity = participant.mediaIdentity

  useEffect(() => {
    const element = video.current
    if (element === null || identity === undefined) return
    // The media half owns what goes into the element, and hands back the way
    // to undo it — which is exactly what an effect wants to return.
    return attachCallVideo(identity, source, element)
  }, [attachCallVideo, identity, source])

  const speaking = participant.media?.speaking === true
  const label =
    source === 'screen'
      ? t`${name} is showing their screen`
      : participant.isSelf
        ? t({ message: `${name} (you)`, comment: 'Your own name on your camera picture in a call' })
        : name

  return (
    <div
      className={`relative w-full overflow-hidden rounded-md bg-black ${
        featured ? 'h-full' : 'aspect-video'
      } ${speaking && source === 'camera' ? 'ring-2 ring-green-400' : ''}`}
    >
      <video
        ref={video}
        autoPlay
        playsInline
        // Our own picture is already in the room we are sitting in. Playing it
        // back would be an echo, and browsers would rather we did not ask.
        muted
        className={`h-full w-full ${source === 'screen' ? 'object-contain' : 'object-cover'} ${
          participant.isSelf && source === 'camera' ? '-scale-x-100' : ''
        }`}
      />
      <span className="absolute bottom-1 left-1 max-w-[90%] truncate rounded bg-black/60 px-1.5 py-0.5 text-xs text-white">
        {label}
      </span>
    </div>
  )
}
