import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { publicRoom, registerUser, uniqueName } from '../fixtures/synapse'
import { openChannel, signIn, timeline } from '../fixtures/app'

/**
 * Pictures in a channel that is not encrypted.
 *
 * The homeserver keeps a fixed set of smaller copies of every picture: two
 * square crops, 32 and 96 pixels, and scaled copies up to 800×600. A picture
 * asked for as a 600-pixel crop came back as the 96-pixel square and was
 * drawn as a small piece of its middle, in a wide grey box. Found on the test
 * instance.
 *
 * Now a picture of up to a megabyte is shown as it is, as in an encrypted
 * room, and a larger one from its scaled copy, whole and in its own shape.
 * Pressed, either opens larger, to be zoomed, and then from the file itself.
 */

/** A PNG drawn in the page: flat colours compress to almost nothing, noise hardly at all. */
async function drawn(page: Page, width: number, height: number, noise: boolean): Promise<Buffer> {
  const base64 = await page.evaluate(([w, h, n]) => {
    const canvas = document.createElement('canvas')
    canvas.width = w as number
    canvas.height = h as number
    const context = canvas.getContext('2d')!
    if (n) {
      const pixels = context.createImageData(w as number, h as number)
      for (let i = 0; i < pixels.data.length; i += 4) {
        pixels.data[i] = Math.random() * 256
        pixels.data[i + 1] = Math.random() * 256
        pixels.data[i + 2] = Math.random() * 256
        pixels.data[i + 3] = 255
      }
      context.putImageData(pixels, 0, 0)
    } else {
      context.fillStyle = '#2563eb'
      context.fillRect(0, 0, w as number, h as number)
      context.fillStyle = '#f59e0b'
      context.fillRect(0, 0, (w as number) / 8, h as number)
    }
    return canvas.toDataURL('image/png').split(',')[1]
  }, [width, height, noise] as const)
  return Buffer.from(base64, 'base64')
}

async function natural(page: Page, scope: ReturnType<Page['locator']>, name: string): Promise<[number, number]> {
  const picture = scope.getByRole('img', { name })
  await expect(picture).toBeVisible({ timeout: 20_000 })
  await expect.poll(() => picture.evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0)
  return picture.evaluate((img: HTMLImageElement) => [img.naturalWidth, img.naturalHeight] as [number, number])
}

test('pictures in an open channel are shown whole, and open larger to be zoomed', async ({ page }) => {
  test.setTimeout(120_000)
  const alice = await registerUser('picture')
  const channel = uniqueName('pictures')
  await publicRoom(alice, channel)
  await signIn(page, alice)
  await openChannel(page, channel)

  // Small: shown as it is, every pixel of it.
  await page.locator('input[type="file"]').setInputFiles({
    name: 'wide.png',
    mimeType: 'image/png',
    buffer: await drawn(page, 800, 200, false),
  })
  expect(await natural(page, timeline(page), 'wide.png')).toEqual([800, 200])

  // Large: from the server's scaled copy, in its own shape — not the
  // 96-pixel square.
  const large = await drawn(page, 1200, 400, true)
  expect(large.length).toBeGreaterThan(1024 * 1024)
  await page.locator('input[type="file"]').setInputFiles({ name: 'noise.png', mimeType: 'image/png', buffer: large })
  const [width, height] = await natural(page, timeline(page), 'noise.png')
  expect(width).toBeGreaterThan(96)
  expect(width).toBeLessThan(1200)
  expect(width / height).toBeCloseTo(3, 0)

  // Opened, it is the file itself, and zooms.
  await timeline(page).getByRole('button', { name: 'Open noise.png' }).click()
  const viewer = page.getByRole('dialog', { name: 'noise.png' })
  await expect(viewer).toBeVisible()
  await expect.poll(async () => (await natural(page, viewer, 'noise.png'))[0], { timeout: 20_000 }).toBe(1200)
  const level = viewer.getByRole('status')
  const before = await level.textContent()
  await viewer.getByRole('button', { name: 'Zoom in' }).click()
  await expect(level).not.toHaveText(before ?? '')
  await viewer.getByRole('button', { name: 'Actual size' }).click()
  await expect(level).toHaveText('100 %')

  const scan = await new AxeBuilder({ page }).include('[role="dialog"]').analyze()
  expect(scan.violations).toEqual([])

  await page.keyboard.press('Escape')
  await expect(viewer).toHaveCount(0)
  await expect(timeline(page).getByRole('button', { name: 'Open noise.png' })).toBeFocused()

  // On a phone the name and the controls take two lines. Close stays in the
  // top right corner rather than wrapping along with them: on an iPhone it
  // had landed somewhere in the second line.
  await page.setViewportSize({ width: 390, height: 844 })
  await timeline(page).getByRole('button', { name: 'Open noise.png' }).click()
  await expect(viewer).toBeVisible()
  const corner = await viewer.getByRole('button', { name: 'Close' }).boundingBox()
  const zoomOut = await viewer.getByRole('button', { name: 'Zoom out' }).boundingBox()
  expect(corner).not.toBeNull()
  expect(zoomOut).not.toBeNull()
  expect(corner!.y, 'Close is above the zoom controls').toBeLessThan(zoomOut!.y)
  for (const button of await viewer.getByRole('button').all()) {
    const box = await button.boundingBox()
    if (box === null || box.y > zoomOut!.y + zoomOut!.height) continue
    expect(corner!.x + corner!.width, 'nothing is further right than Close').toBeGreaterThanOrEqual(box.x + box.width - 1)
  }
  expect(corner!.x + corner!.width).toBeLessThanOrEqual(390)
})
