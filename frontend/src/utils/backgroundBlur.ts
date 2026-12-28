import type { Track, TrackProcessor, VideoProcessorOptions } from 'livekit-client'
import model from '../assets/selfie_segmenter.tflite?url'

/**
 * Blurring what is behind somebody on camera.
 *
 * LiveKit's background processor does the work: MediaPipe's image segmenter
 * finds the person in each frame and the rest is blurred on the graphics
 * card, on this device. No picture leaves it for this.
 *
 * Two files make it work, and both come from the Trapez server itself:
 *
 * - **MediaPipe's WebAssembly** (about 9 MB), copied out of the
 *   `@mediapipe/tasks-vision` package by the build (`vite.config.ts`), so its
 *   integrity is the lockfile's.
 * - **The segmentation model** (`src/assets/selfie_segmenter.tflite`, 250 KB),
 *   Google's selfie segmenter, Apache 2.0. It is trained weights, not source:
 *   it can be neither rebuilt nor read, only trusted, so it is pinned by its
 *   checksum below and a test fails when the file changes.
 *
 * Left to itself the library fetches both from a CDN and from Google's
 * storage. It is never left to itself: every processor is built here, with
 * the paths given.
 *
 * The library and MediaPipe's own code are loaded only when somebody blurs,
 * so a call without it costs nothing extra.
 */

/** The model's SHA-256, as fetched from Google's `float16/1` release. */
export const BLUR_MODEL_SHA256 = '191ac9529ae506ee0beefa6b2c945a172dab9d07d1e802a290a4e4038226658b'

/** Where the build puts MediaPipe's WebAssembly. See `vite.config.ts`. */
declare const __TRAPEZ_MEDIAPIPE__: string | undefined

/** The directory MediaPipe loads its WebAssembly from, on this server. */
export function wasmDirectory(): string {
  const directory = typeof __TRAPEZ_MEDIAPIPE__ === 'undefined' ? 'mediapipe' : __TRAPEZ_MEDIAPIPE__
  return `${import.meta.env.BASE_URL}${directory}`
}

/** The model, as the build serves it. */
export const modelUrl: string = model

/** How strongly the background is blurred, in pixels. LiveKit's default is 10. */
const BLUR_RADIUS = 12

/**
 * Main-thread time per frame beyond which this machine is too slow to blur.
 *
 * Segmenting runs synchronously on the main thread (LiveKit's own comment:
 * "blocks the event loop for tens to ~100 ms"). With a graphics card a frame
 * takes a few milliseconds to about a hundred. On SwiftShader it took half a
 * second to three seconds, and the page stopped answering. 250 ms lies well
 * between, and a camera at four frames a second is no use anyway.
 */
export const TOO_SLOW_MS = 250
/** The first frames build shaders and are slow everywhere. */
const WARM_UP_FRAMES = 2
/** Frames in a row over the limit before the verdict. */
const SLOW_FRAMES = 3

/**
 * Watches how long each frame holds the main thread, and says once when the
 * machine cannot keep up.
 *
 * Measured rather than guessed from the renderer's name: a list of names
 * misses the next virtual graphics adapter, and a browser may not give the
 * name at all. The name check in `canBlur` stays, so that the machines known
 * to be slow never get as far as this.
 */
export function slowWatch(onSlow: () => void): (stats: { filterTimeMs: number }) => void {
  let seen = 0
  let slowInARow = 0
  let said = false
  return ({ filterTimeMs }) => {
    if (said) return
    seen += 1
    if (seen <= WARM_UP_FRAMES) return
    slowInARow = filterTimeMs > TOO_SLOW_MS ? slowInARow + 1 : 0
    if (slowInARow >= SLOW_FRAMES) {
      said = true
      onSlow()
    }
  }
}

/**
 * Whether a WebGL renderer, by the name the browser gives it, is software.
 *
 * SwiftShader (Chrome's), llvmpipe and softpipe (Mesa's, on Linux), and
 * Windows' basic display driver all draw with the processor instead of a
 * graphics card. That is what a virtual desktop or a VM without a GPU gets.
 * Measured on SwiftShader: with the blur on, the page stopped answering for
 * half a second to three seconds at a time, and leaving the call took half a
 * minute. Without it, the same page answered at once.
 */
export function isSoftwareRenderer(renderer: string): boolean {
  return /swiftshader|llvmpipe|softpipe|software rasterizer|microsoft basic render/i.test(renderer)
}

/** The name of the renderer WebGL 2 would draw with here, or '' if it will not say. */
function webglRenderer(): string {
  const gl = document.createElement('canvas').getContext('webgl2')
  if (!gl) return ''
  const info = gl.getExtension('WEBGL_debug_renderer_info')
  const renderer = info ? String(gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) : ''
  gl.getExtension('WEBGL_lose_context')?.loseContext()
  return renderer
}

/**
 * Whether this browser can blur, and well enough to be offered it.
 *
 * It needs WebGL 2, `OffscreenCanvas` and `VideoFrame`, and either insertable
 * streams or a canvas that can be recorded: current Chrome, Edge, Firefox and
 * Safari from 16.4 on. And it needs a graphics card behind WebGL: on a
 * software renderer the blur freezes the page (see `isSoftwareRenderer`), so
 * there the switch is not offered either. A browser that does not name its
 * renderer is given the benefit of the doubt.
 */
export async function canBlur(): Promise<boolean> {
  try {
    const { supportsBackgroundProcessors } = await import('@livekit/track-processors')
    return supportsBackgroundProcessors() && !isSoftwareRenderer(webglRenderer())
  } catch {
    return false
  }
}

/**
 * A fresh processor that blurs a camera's background. One per camera track.
 *
 * `onSlow` is called once if this machine turns out too slow for it.
 */
export async function blurProcessor(
  onSlow: () => void,
): Promise<TrackProcessor<Track.Kind.Video, VideoProcessorOptions>> {
  const { BackgroundProcessor } = await import('@livekit/track-processors')
  return BackgroundProcessor({
    mode: 'background-blur',
    blurRadius: BLUR_RADIUS,
    assetPaths: { tasksVisionFileSet: wasmDirectory(), modelAssetPath: modelUrl },
    onFrameProcessed: slowWatch(onSlow),
  })
}
