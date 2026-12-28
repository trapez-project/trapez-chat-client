/**
 * The arithmetic of looking at a picture larger or smaller.
 *
 * A zoom is a factor on the picture's own pixels: 1 is every pixel of the
 * file on one pixel of the screen. "Fit" is not a mode but a factor too, the
 * one at which the whole picture fits the window — never above 1, so a small
 * picture is not blown up into a blur just by being opened.
 */

export const ZOOM_MIN = 0.1
export const ZOOM_MAX = 8
/** One press of a zoom button: a quarter larger, or back again. */
export const ZOOM_STEP = 1.25

export interface Size {
  width: number
  height: number
}

export function clampZoom(zoom: number): number {
  return Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, zoom))
}

/** The factor at which the whole picture fits the box, at most 1. */
export function fitZoom(picture: Size, box: Size): number {
  if (picture.width <= 0 || picture.height <= 0 || box.width <= 0 || box.height <= 0) return 1
  return clampZoom(Math.min(1, box.width / picture.width, box.height / picture.height))
}

/** One step in or out from where it is. */
export function stepZoom(zoom: number, direction: 1 | -1): number {
  return clampZoom(direction > 0 ? zoom * ZOOM_STEP : zoom / ZOOM_STEP)
}

/**
 * A wheel's turn as a zoom. A touchpad pinch arrives as a wheel with Ctrl
 * held and small steps; a mouse wheel with larger ones. Both scale smoothly.
 */
export function wheelZoom(zoom: number, deltaY: number): number {
  return clampZoom(zoom * Math.exp(-deltaY / 200))
}

/** How large a picture is drawn in a message: its own size, or smaller to fit the frame. */
export function shownSize(picture: Partial<Size>, frame: Size): Size | undefined {
  const { width, height } = picture
  if (!width || !height || width <= 0 || height <= 0) return undefined
  const scale = Math.min(1, frame.width / width, frame.height / height)
  return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) }
}

/**
 * Where to scroll so that the point under `anchor` stays under it after the
 * zoom changed. `anchor` is relative to the visible box; the picture sits in
 * the middle of the scrolled area whenever it is smaller than the box.
 */
export function scrollToKeep(
  anchor: { x: number; y: number },
  scroll: { left: number; top: number },
  box: Size,
  picture: Size,
  before: number,
  after: number,
): { left: number; top: number } {
  const margin = (zoom: number) => ({
    x: Math.max(0, (box.width - picture.width * zoom) / 2),
    y: Math.max(0, (box.height - picture.height * zoom) / 2),
  })
  const was = margin(before)
  const now = margin(after)
  // The anchor in the picture's own pixels, which do not move.
  const x = (scroll.left + anchor.x - was.x) / before
  const y = (scroll.top + anchor.y - was.y) / before
  return {
    left: Math.max(0, x * after + now.x - anchor.x),
    top: Math.max(0, y * after + now.y - anchor.y),
  }
}
