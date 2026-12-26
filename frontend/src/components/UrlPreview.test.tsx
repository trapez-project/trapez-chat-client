// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { screen, waitFor } from '@testing-library/react'
import { renderWithMatrix, aRoom } from '../test/matrix'
import UrlPreview from './UrlPreview'

let previewsEnabled = true
vi.mock('../appConfig', () => ({
  getAppConfig: async () => ({ urlPreview: { enabled: previewsEnabled } }),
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

  it('asks nobody anything in an encrypted room until somebody presses the button', async () => {
    const secret = aRoom({ name: 'secret', encrypted: true })
    const { matrix } = renderWithMatrix(<UrlPreview url="https://example.org/b" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
    })

    // Waited on rather than asserted at once: the configuration is read in an
    // effect, and a test that checks before it runs passes whatever happens.
    expect(await screen.findByRole('button', { name: 'Show a preview of example.org' })).toBeInTheDocument()
    expect(screen.getByText(/Your server fetches it, and sees the link/)).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).not.toHaveBeenCalled()
  })

  it('asks the server for that one link when somebody presses it in an encrypted room', async () => {
    const secret = aRoom({ name: 'secret', encrypted: true })
    const { matrix, user } = renderWithMatrix(<UrlPreview url="https://example.org/pressed" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue({ title: 'The pressed page' }),
    })

    await user.click(await screen.findByRole('button', { name: /Show a preview/ }))

    expect(await screen.findByText('The pressed page')).toBeInTheDocument()
    expect(matrix.fetchUrlPreview).toHaveBeenCalledExactlyOnceWith('https://example.org/pressed')
  })

  it('says so when a link somebody asked about has no preview', async () => {
    const secret = aRoom({ name: 'secret', encrypted: true })
    const { user } = renderWithMatrix(<UrlPreview url="https://example.org/nothing" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue(null),
    })

    await user.click(await screen.findByRole('button', { name: /Show a preview/ }))

    expect(await screen.findByText('There is no preview for this link.')).toBeInTheDocument()
  })

  it('shows a preview already in memory in an encrypted room, because showing it asks nobody', async () => {
    const url = 'https://example.org/known'
    const open = renderWithMatrix(<UrlPreview url={url} />, {
      rooms: [room],
      currentRoomId: room.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue({ title: 'Known page' }),
    })
    expect(await screen.findByText('Known page')).toBeInTheDocument()
    open.unmount()

    const secret = aRoom({ name: 'secret', encrypted: true })
    const encrypted = renderWithMatrix(<UrlPreview url={url} />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
    })
    expect(await screen.findByText('Known page')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Show a preview/ })).not.toBeInTheDocument()
    expect(encrypted.matrix.fetchUrlPreview).not.toHaveBeenCalled()
  })

  it('offers nothing when the administrator turned previews off', async () => {
    // The button would be a promise the server will not keep.
    previewsEnabled = false
    const secret = aRoom({ name: 'secret', encrypted: true })
    const { container, matrix } = renderWithMatrix(<UrlPreview url="https://example.org/off" />, {
      rooms: [secret],
      currentRoomId: secret.roomId,
    })

    await waitFor(() => expect(container).toBeEmptyDOMElement())
    expect(matrix.fetchUrlPreview).not.toHaveBeenCalled()
    previewsEnabled = true
  })

  it('shows a preview fetched once again from memory, without asking a second time', async () => {
    // Read from the cache while rendering, not copied into state by an
    // effect: the second bubble with the same link must still show it.
    const url = 'https://example.org/cached'
    const first = renderWithMatrix(<UrlPreview url={url} />, {
      rooms: [room],
      currentRoomId: room.roomId,
      fetchUrlPreview: vi.fn().mockResolvedValue({ title: 'Example page' }),
    })
    expect(await screen.findByText('Example page')).toBeInTheDocument()
    first.unmount()

    const second = renderWithMatrix(<UrlPreview url={url} />, {
      rooms: [room],
      currentRoomId: room.roomId,
    })
    expect(await screen.findByText('Example page')).toBeInTheDocument()
    expect(second.matrix.fetchUrlPreview).not.toHaveBeenCalled()
  })
})
