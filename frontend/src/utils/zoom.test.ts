import { describe, expect, it } from 'vitest'
import { ZOOM_MAX, ZOOM_MIN, clampZoom, fitZoom, scrollToKeep, shownSize, stepZoom, wheelZoom } from './zoom'

describe('fitZoom', () => {
  it('shrinks a large picture to fit the box, and never blows a small one up', () => {
    expect(fitZoom({ width: 4000, height: 3000 }, { width: 1000, height: 1000 })).toBe(0.25)
    expect(fitZoom({ width: 1000, height: 4000 }, { width: 1000, height: 1000 })).toBe(0.25)
    expect(fitZoom({ width: 96, height: 96 }, { width: 1000, height: 800 })).toBe(1)
  })

  it('answers 1 while either size is not known yet', () => {
    expect(fitZoom({ width: 0, height: 0 }, { width: 1000, height: 800 })).toBe(1)
    expect(fitZoom({ width: 100, height: 100 }, { width: 0, height: 0 })).toBe(1)
  })
})

describe('stepping and wheeling', () => {
  it('goes a quarter larger and back, within the limits', () => {
    expect(stepZoom(1, 1)).toBe(1.25)
    expect(stepZoom(1.25, -1)).toBe(1)
    expect(stepZoom(ZOOM_MAX, 1)).toBe(ZOOM_MAX)
    expect(stepZoom(ZOOM_MIN, -1)).toBe(ZOOM_MIN)
    expect(clampZoom(100)).toBe(ZOOM_MAX)
  })

  it('zooms in as the wheel turns up, out as it turns down', () => {
    expect(wheelZoom(1, -100)).toBeGreaterThan(1)
    expect(wheelZoom(1, 100)).toBeLessThan(1)
    expect(wheelZoom(1, 0)).toBe(1)
  })
})

describe('shownSize', () => {
  const frame = { width: 384, height: 320 }

  it('is the picture itself when it fits, and smaller in its own shape when not', () => {
    expect(shownSize({ width: 200, height: 100 }, frame)).toEqual({ width: 200, height: 100 })
    expect(shownSize({ width: 643, height: 181 }, frame)).toEqual({ width: 384, height: 108 })
    expect(shownSize({ width: 1000, height: 2000 }, frame)).toEqual({ width: 160, height: 320 })
  })

  it('is not known without both sizes', () => {
    expect(shownSize({}, frame)).toBeUndefined()
    expect(shownSize({ width: 100 }, frame)).toBeUndefined()
  })
})

describe('scrollToKeep', () => {
  const box = { width: 400, height: 300 }
  const picture = { width: 1000, height: 1000 }

  it('keeps the point under the pointer where it was', () => {
    // At 1x, scrolled to 100,100, the pointer at the box's middle is on
    // pixel 300,250 of the picture. At 2x that pixel is at 600,500.
    expect(scrollToKeep({ x: 200, y: 150 }, { left: 100, top: 100 }, box, picture, 1, 2))
      .toEqual({ left: 400, top: 350 })
  })

  it('counts the margin of a picture smaller than the box', () => {
    // At 0.2 the picture is 200×200, centred: 100 px of margin each side
    // and 50 above. The box's middle is the picture's middle, pixel 500,500.
    expect(scrollToKeep({ x: 200, y: 150 }, { left: 0, top: 0 }, box, picture, 0.2, 1))
      .toEqual({ left: 300, top: 350 })
  })
})
