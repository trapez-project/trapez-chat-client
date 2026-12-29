import { createHmac } from 'node:crypto'
import { createRequire } from 'node:module'
import type { Page } from '@playwright/test'

/**
 * Talking to the test media server directly, as whoever runs it could.
 *
 * The key and secret are the pair under `keys:` in rtc-config/livekit.yaml,
 * which exists only for this suite and is public on purpose. With them a
 * test can do what the operator of a media server can: let itself into a
 * call and look at what passes through. That is what a test of end-to-end
 * encryption has to try.
 */
const KEY = 'lk-jwt-service'
const SECRET = 'e2e-only-this-value-is-public-and-throwaway'

/** Where the browser reaches the media server in this suite. */
export const LIVEKIT_URL = 'ws://livekit-e2e:7880'

/** A token for the media server, signed as the server's own key would sign it. */
export function livekitToken(identity: string, video: Record<string, unknown>): string {
  const now = Math.floor(Date.now() / 1000)
  const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString('base64url')
  const unsigned = `${part({ alg: 'HS256', typ: 'JWT' })}.${part({ iss: KEY, sub: identity, nbf: now - 10, exp: now + 600, video })}`
  return `${unsigned}.${createHmac('sha256', SECRET).update(unsigned).digest('base64url')}`
}

/**
 * The media server's name for the call a page is in.
 *
 * Read from the token the page connects with: the room is in its grant. The
 * name is worked out by the token service from the channel and the call,
 * and there is no other place a test can see it.
 */
export function watchForCallRoom(page: Page): () => string | undefined {
  let room: string | undefined
  page.on('websocket', (socket) => {
    const token = new URL(socket.url()).searchParams.get('access_token')
    if (token === null) return
    const grant = JSON.parse(Buffer.from(token.split('.')[1], 'base64url').toString()) as {
      video?: { room?: string }
    }
    room = grant.video?.room ?? room
  })
  return () => room
}

const require = createRequire(import.meta.url)

/**
 * A page that joins a call on the media server without being a member of
 * anything: no Matrix account, no keys. It sees what the media server sees,
 * and draws whatever video it receives into a `<video>`.
 *
 * Hidden, so the people in the call are not shown an extra participant.
 */
export async function eavesdrop(page: Page, room: string): Promise<void> {
  await page.setContent('<video autoplay muted playsinline style="width:320px;height:240px"></video>')
  // The package's `require` entry is its browser bundle, which sets
  // `window.LivekitClient`.
  await page.addScriptTag({ path: require.resolve('livekit-client') })
  const token = livekitToken(`eavesdropper-${Date.now()}`, {
    room,
    roomJoin: true,
    canSubscribe: true,
    canPublish: false,
    hidden: true,
  })
  await page.evaluate(
    async ({ url, token }) => {
      const { Room, RoomEvent } = (window as unknown as { LivekitClient: typeof import('livekit-client') })
        .LivekitClient
      const room = new Room({ adaptiveStream: false })
      const heard: { getRTCStatsReport(): Promise<RTCStatsReport | undefined> }[] = []
      ;(window as unknown as { heard: typeof heard }).heard = heard
      room.on(RoomEvent.TrackSubscribed, (track) => {
        if (track.kind !== 'video') return
        heard.push(track)
        track.attach(document.querySelector('video')!)
      })
      await room.connect(url, token, { autoSubscribe: true })
    },
    { url: LIVEKIT_URL, token },
  )
}

/**
 * How many bytes of video the eavesdropper has received.
 *
 * Proof that something reached it at all. Without it, a test that finds no
 * picture could be passing because nothing was ever sent.
 */
export async function bytesOverheard(page: Page): Promise<number> {
  return page.evaluate(async () => {
    let bytes = 0
    for (const track of (window as unknown as { heard: { getRTCStatsReport(): Promise<RTCStatsReport | undefined> }[] }).heard) {
      ;(await track.getRTCStatsReport())?.forEach((stat: { type: string; bytesReceived?: number }) => {
        if (stat.type === 'inbound-rtp') bytes += stat.bytesReceived ?? 0
      })
    }
    return bytes
  })
}

/**
 * A small grey copy of what a `<video>` shows right now, or `null` while it
 * shows nothing at all.
 *
 * Small and grey on purpose: two copies of the same picture taken a moment
 * apart, one sent through the media server and one not, are never identical,
 * but they are close; a picture that could not be decoded is not.
 */
export async function thumbnail(page: Page, selector: string): Promise<number[] | null> {
  return page.evaluate((selector) => {
    const video = document.querySelector<HTMLVideoElement>(selector)
    if (video === null || video.videoWidth === 0) return null
    const canvas = document.createElement('canvas')
    canvas.width = 32
    canvas.height = 24
    const context = canvas.getContext('2d', { willReadFrequently: true })!
    context.drawImage(video, 0, 0, 32, 24)
    const { data } = context.getImageData(0, 0, 32, 24)
    const grey: number[] = []
    for (let i = 0; i < data.length; i += 4) grey.push((data[i] + data[i + 1] + data[i + 2]) / 3)
    return grey
  }, selector)
}

/** How different two thumbnails are: the mean difference per pixel, 0 to 255. */
export function difference(a: number[], b: number[]): number {
  return a.reduce((sum, value, i) => sum + Math.abs(value - b[i]), 0) / a.length
}
