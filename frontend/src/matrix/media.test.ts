import { describe, expect, it, vi } from 'vitest'
import type { MatrixClient } from 'matrix-js-sdk'
import { mediaUrl } from './media'

function aClient() {
  const mxcUrlToHttp = vi.fn((mxc: string, w?: number, h?: number, method?: string) =>
    `https://matrix.example.org/${mxc.slice('mxc://'.length)}${w ? `?w=${w}&h=${h}&m=${method}` : ''}`)
  return { client: { mxcUrlToHttp } as unknown as MatrixClient, mxcUrlToHttp }
}

describe('mediaUrl', () => {
  it('asks for a picture sent in a message scaled, whole, through the authenticated endpoints', () => {
    const { client, mxcUrlToHttp } = aClient()
    expect(mediaUrl(client, 'mxc://example.org/plan', 768, 768, 'scale'))
      .toBe('https://matrix.example.org/example.org/plan?w=768&h=768&m=scale')
    expect(mxcUrlToHttp).toHaveBeenCalledWith('mxc://example.org/plan', 768, 768, 'scale', false, undefined, true)
  })

  it('crops by default, as an avatar wants', () => {
    const { client } = aClient()
    expect(mediaUrl(client, 'mxc://example.org/face', 80, 80)).toBe('https://matrix.example.org/example.org/face?w=80&h=80&m=crop')
  })

  it('asks for the file itself without sizes', () => {
    const { client } = aClient()
    expect(mediaUrl(client, 'mxc://example.org/file', undefined, undefined, 'scale')).toBe('https://matrix.example.org/example.org/file')
  })
})
