// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { waitFor } from '@testing-library/react'
import { renderWithMatrix, aRoom } from '../test/matrix'
import UrlPreview from './UrlPreview'

vi.mock('../appConfig', () => ({
  getAppConfig: async () => ({ urlPreview: { enabled: true } }),
}))

/**
 * The preview is fetched by the homeserver, which is what keeps a reader's
 * address away from the far site. In an encrypted room that same request
 * would hand the server a link out of a conversation it cannot read.
 */
describe('the link preview', () => {
  const room = aRoom({ name: 'general' })

  it('asks the homeserver in a room the homeserver can already read', async () => {
    const { matrix } = renderWithMatrix(<UrlPreview url="https://example.org/a" />, {
      rooms: [room],
      currentRoomId: room.roomId,
    })

    await waitFor(() => expect(matrix.fetchUrlPreview).toHaveBeenCalledWith('https://example.org/a'))
  })

  it('asks nobody anything in an encrypted room', async () => {
    const secret = aRoom({ name: 'secret', encrypted: true })
    const { matrix, container } = renderWithMatrix(<UrlPreview url="https://example.org/b" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
    })

    // Waited on rather than asserted at once: the fetch is in an effect, and
    // a test that checks before the effect runs passes whatever happens.
    await waitFor(() => expect(container).toBeEmptyDOMElement())
    expect(matrix.fetchUrlPreview).not.toHaveBeenCalled()
  })
})
