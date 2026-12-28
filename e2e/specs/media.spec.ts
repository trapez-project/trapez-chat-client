import { expect, test } from '@playwright/test'
import { SYNAPSE, matrixApi, publicRoom, registerUser, uniqueName, type TestUser } from '../fixtures/synapse'
import { openChannel, signIn, timeline } from '../fixtures/app'

/**
 * Recordings and videos are fetched when somebody presses play, not when
 * their message comes into view: on a phone, a video scrolled past used to
 * cost its whole size in mobile data.
 *
 * What only a browser shows: that no request for the file goes out before
 * the press, and that the player arrives after it.
 */

/** Half a second of silence as a WAV, which every browser can play. */
function silence(): Buffer {
  const rate = 8000
  const samples = rate / 2
  const header = Buffer.alloc(44)
  header.write('RIFF', 0)
  header.writeUInt32LE(36 + samples, 4)
  header.write('WAVE', 8)
  header.write('fmt ', 12)
  header.writeUInt32LE(16, 16)
  header.writeUInt16LE(1, 20) // PCM
  header.writeUInt16LE(1, 22) // mono
  header.writeUInt32LE(rate, 24)
  header.writeUInt32LE(rate, 28)
  header.writeUInt16LE(1, 32)
  header.writeUInt16LE(8, 34)
  header.write('data', 36)
  header.writeUInt32LE(samples, 40)
  return Buffer.concat([header, Buffer.alloc(samples, 128)])
}

let sent = 0

async function share(user: TestUser, roomId: string, name: string, mimetype: string, msgtype: string, bytes: Buffer) {
  const stored = await fetch(`${SYNAPSE}/_matrix/media/v3/upload?filename=${encodeURIComponent(name)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${user.accessToken}`, 'Content-Type': mimetype },
    body: bytes,
  })
  const { content_uri: url } = (await stored.json()) as { content_uri: string }
  sent += 1
  await matrixApi(user, 'PUT', `/rooms/${encodeURIComponent(roomId)}/send/m.room.message/media-${Date.now()}-${sent}`, {
    msgtype, body: name, filename: name, url, info: { mimetype, size: bytes.length },
  })
  // The media id: the last part of the mxc:// address, as it appears in the download URL.
  return url.split('/').pop()!
}

test('a recording and a video are fetched only when play is pressed', async ({ page }) => {
  const [anna, bob] = await Promise.all([registerUser('media'), registerUser('mediabob')])
  const channel = uniqueName('media')
  const roomId = await publicRoom(bob, channel, anna)
  const recording = await share(bob, roomId, 'memo.wav', 'audio/wav', 'm.audio', silence())
  const video = await share(bob, roomId, 'demo.mp4', 'video/mp4', 'm.video', Buffer.from('not really a video'))

  const fetched: string[] = []
  page.on('request', (request) => {
    const url = request.url()
    if (url.includes(recording)) fetched.push('recording')
    if (url.includes(video)) fetched.push('video')
  })

  await signIn(page, anna)
  await openChannel(page, channel)
  const log = timeline(page)
  const play = log.getByRole('button', { name: /^Play recording/ })
  await expect(play).toBeVisible({ timeout: 20_000 })
  await expect(log.getByRole('button', { name: /^Play video/ })).toBeVisible()
  // The size is on the button, for whoever pays for the data.
  await expect(play).toHaveAccessibleName(`Play recording ${(silence().length / 1024).toFixed(1)} KB`)

  // A moment for anything that would fetch on sight to have done so.
  await page.waitForTimeout(1_500)
  expect(fetched).toEqual([])

  await Promise.all([page.waitForRequest((r) => r.url().includes(recording)), play.click()])
  const player = log.locator('audio')
  await expect(player).toHaveAttribute('src', /^blob:/, { timeout: 20_000 })
  await expect(player).toHaveAccessibleDescription('memo.wav')
  // The video was not asked for along with it.
  expect(fetched).not.toContain('video')
})
