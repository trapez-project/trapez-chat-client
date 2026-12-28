import { afterEach, describe, expect, it, vi } from 'vitest'
import { encryptAttachment } from '@trapez-project/matrix-core'

const authedFetch = vi.fn()
vi.mock('./sessionWorker', () => ({ authedFetch: (...args: unknown[]) => authedFetch(...args) }))

const { attachmentData, typeToOpen } = await import('./attachmentData')

const mxcToHttp = (mxc: string, width?: number, height?: number, method?: string) =>
  `https://matrix.example.org/media/${mxc.slice('mxc://'.length)}${width ? `?w=${width}&h=${height}&m=${method}` : ''}`

function answers(bytes: Uint8Array, status = 200) {
  authedFetch.mockResolvedValueOnce(new Response(status === 200 ? new Blob([bytes as BlobPart]) : null, { status }))
}

describe('attachmentData', () => {
  afterEach(() => authedFetch.mockReset())

  it('fetches a large plain file through the server, as a scaled copy when asked for one', async () => {
    answers(new Uint8Array([1, 2, 3]))

    const blob = await attachmentData(
      { fileUrl: 'mxc://example.org/plain', mimeType: 'image/png', fileSize: 5_000_000 },
      mxcToHttp,
      600,
    )

    // Scaled, never cropped: a crop that large does not exist on Synapse,
    // which answered with its 96-pixel square instead.
    expect(authedFetch).toHaveBeenCalledWith('https://matrix.example.org/media/example.org/plain?w=600&h=600&m=scale')
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([1, 2, 3])
  })

  it('fetches a picture of up to a megabyte as it is, and one of unknown size as a copy', async () => {
    answers(new Uint8Array([1]))
    await attachmentData({ fileUrl: 'mxc://example.org/small', mimeType: 'image/gif', fileSize: 79_174 }, mxcToHttp, 600)
    expect(authedFetch).toHaveBeenLastCalledWith('https://matrix.example.org/media/example.org/small')

    answers(new Uint8Array([1]))
    await attachmentData({ fileUrl: 'mxc://example.org/unsaid', mimeType: 'image/png' }, mxcToHttp, 600)
    expect(authedFetch).toHaveBeenLastCalledWith('https://matrix.example.org/media/example.org/unsaid?w=600&h=600&m=scale')
  })

  it('takes the server\'s word over the sender\'s about how large a picture is', async () => {
    // The message says 500 bytes; the server is handing over five megabytes.
    authedFetch.mockResolvedValueOnce(new Response(new Uint8Array([9]), { headers: { 'Content-Length': '5000000' } }))
    answers(new Uint8Array([1, 2, 3]))

    const blob = await attachmentData({ fileUrl: 'mxc://example.org/liar', mimeType: 'image/png', fileSize: 500 }, mxcToHttp, 600)

    expect(authedFetch).toHaveBeenNthCalledWith(1, 'https://matrix.example.org/media/example.org/liar')
    expect(authedFetch).toHaveBeenNthCalledWith(2, 'https://matrix.example.org/media/example.org/liar?w=600&h=600&m=scale')
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([1, 2, 3])
  })

  it('fetches an encrypted file whole and opens it, since the server cannot make a thumbnail of ciphertext', async () => {
    const picture = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 9, 8, 7, 6])
    const { data, file } = await encryptAttachment(picture)
    answers(data)

    const blob = await attachmentData(
      { fileUrl: 'mxc://example.org/ciphertext', fileEncryption: { ...file, url: 'mxc://example.org/ciphertext' }, mimeType: 'image/png' },
      mxcToHttp,
      600,
    )

    expect(authedFetch).toHaveBeenCalledWith('https://matrix.example.org/media/example.org/ciphertext')
    expect([...new Uint8Array(await blob.arrayBuffer())]).toEqual([...picture])
    expect(blob.type).toBe('image/png')
  })

  it('refuses an encrypted file the server has altered', async () => {
    const { data, file } = await encryptAttachment(new Uint8Array([1, 2, 3, 4]))
    const altered = new Uint8Array(data)
    altered[0] ^= 1
    answers(altered)

    await expect(attachmentData(
      { fileUrl: 'mxc://example.org/ciphertext', fileEncryption: { ...file, url: 'mxc://example.org/ciphertext' } },
      mxcToHttp,
    )).rejects.toMatchObject({ reason: 'altered' })
  })

  it('fails when the server does not hand the file over', async () => {
    answers(new Uint8Array(), 404)

    await expect(attachmentData({ fileUrl: 'mxc://example.org/gone' }, mxcToHttp)).rejects.toThrow('404')
  })
})

describe('typeToOpen', () => {
  it('opens a PDF in the browser\'s viewer', () => {
    expect(typeToOpen('application/pdf')).toBe('application/pdf')
  })

  it('shows any text as plain text, an HTML file included', () => {
    // Opened as HTML, a sender's file would be a page running inside this
    // application's origin.
    expect(typeToOpen('text/plain')).toBe('text/plain;charset=utf-8')
    expect(typeToOpen('text/html')).toBe('text/plain;charset=utf-8')
    expect(typeToOpen('text/csv')).toBe('text/plain;charset=utf-8')
  })

  it('saves everything else', () => {
    expect(typeToOpen('image/svg+xml')).toBeNull()
    expect(typeToOpen('application/xhtml+xml')).toBeNull()
    expect(typeToOpen(undefined)).toBeNull()
  })
})
