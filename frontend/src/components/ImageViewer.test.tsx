// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act, fireEvent, screen, waitFor } from '@testing-library/react'
import { aMessage, renderWithMatrix } from '../test/matrix'

const authedFetch = vi.fn()
vi.mock('../matrix/sessionWorker', () => ({ authedFetch: (...args: unknown[]) => authedFetch(...args) }))

const { default: ImageViewer } = await import('./ImageViewer')

/**
 * A picture opened larger. jsdom draws nothing and measures nothing, so the
 * window counts as having no size and "fit" as 100 %; what is checked is
 * what the controls do, and where the picture comes from.
 */

const picture = aMessage({
  msgtype: 'm.image',
  fileName: 'plan.png',
  mimeType: 'image/png',
  fileUrl: 'mxc://example.org/plan',
  fileSize: 5_000_000,
})

/** The picture as the browser would report it once loaded. */
function loaded(img: HTMLElement, width = 2000, height = 1000) {
  Object.defineProperty(img, 'naturalWidth', { value: width, configurable: true })
  Object.defineProperty(img, 'naturalHeight', { value: height, configurable: true })
  fireEvent.load(img)
}

beforeEach(() => {
  vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:original')
  vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
})
afterEach(() => {
  vi.restoreAllMocks()
  authedFetch.mockReset()
})

describe('ImageViewer', () => {
  it('keeps Close apart from the controls that wrap, so that it stays in the corner', () => {
    renderWithMatrix(<ImageViewer message={picture} src="blob:shown" whole onClose={() => {}} />)

    // Where it lands on a phone only a browser can measure (the picture
    // suite does); what can break here is Close moving back in with them.
    const sizes = screen.getByRole('group', { name: 'Picture size' })
    const close = screen.getByRole('button', { name: 'Close' })
    expect(sizes.parentElement).not.toContainElement(close)
    expect(sizes.parentElement?.parentElement).toContainElement(close)
  })

  it('is a dialog named after the file, and zooms with the buttons and the keys', async () => {
    const onClose = vi.fn()
    const { user } = renderWithMatrix(<ImageViewer message={picture} src="blob:shown" whole onClose={onClose} />)

    const dialog = screen.getByRole('dialog', { name: 'plan.png' })
    expect(dialog).toBeInTheDocument()
    loaded(screen.getByRole('img', { name: 'plan.png' }))
    const level = screen.getByRole('status')
    expect(level).toHaveTextContent('100 %')

    await user.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(level).toHaveTextContent('125 %')
    await user.click(screen.getByRole('button', { name: 'Zoom out' }))
    await user.click(screen.getByRole('button', { name: 'Zoom out' }))
    expect(level).toHaveTextContent('80 %')

    await user.keyboard('+')
    expect(level).toHaveTextContent('100 %')
    await user.keyboard('+')
    await user.keyboard('0')
    expect(level).toHaveTextContent('100 %')

    await user.click(screen.getByRole('button', { name: 'Zoom in' }))
    await user.click(screen.getByRole('button', { name: 'Actual size' }))
    expect(level).toHaveTextContent('100 %')

    // Drawn at the zoom, pixel for pixel of the file.
    await user.click(screen.getByRole('button', { name: 'Zoom in' }))
    expect(screen.getByRole('img', { name: 'plan.png' })).toHaveStyle({ width: '2500px', height: '1250px' })

    await user.keyboard('{Escape}')
    expect(onClose).toHaveBeenCalled()
  })

  it('zooms with Ctrl and the wheel, which is also what a touchpad pinch sends', () => {
    renderWithMatrix(<ImageViewer message={picture} src="blob:shown" whole onClose={() => {}} />)
    const img = screen.getByRole('img', { name: 'plan.png' })
    loaded(img)
    const area = img.parentElement!.parentElement!

    fireEvent.wheel(area, { deltaY: -200, ctrlKey: true })
    expect(screen.getByRole('status')).toHaveTextContent('272 %')
    // Without Ctrl the wheel scrolls, as everywhere else.
    fireEvent.wheel(area, { deltaY: 200 })
    expect(screen.getByRole('status')).toHaveTextContent('272 %')
  })

  it('shows what the message showed, and fetches the file itself when that was a smaller copy', async () => {
    let answer: (response: Response) => void = () => {}
    authedFetch.mockReturnValue(new Promise<Response>((resolve) => { answer = resolve }))
    renderWithMatrix(<ImageViewer message={picture} src="blob:copy" whole={false} onClose={() => {}} />)

    expect(screen.getByRole('img', { name: 'plan.png' })).toHaveAttribute('src', 'blob:copy')
    expect(screen.getByText('Loading the full picture…')).toBeInTheDocument()
    // The file itself, not a thumbnail.
    expect(authedFetch).toHaveBeenCalledWith('https://matrix.example.org/_matrix/media/example.org/plan')

    await act(async () => answer(new Response(new Uint8Array([1, 2, 3]))))
    await waitFor(() => expect(screen.getByRole('img', { name: 'plan.png' })).toHaveAttribute('src', 'blob:original'))
    expect(screen.queryByText('Loading the full picture…')).toBeNull()
  })

  it('fetches nothing more when the message already showed the file itself', () => {
    renderWithMatrix(<ImageViewer message={picture} src="blob:whole" whole onClose={() => {}} />)
    expect(authedFetch).not.toHaveBeenCalled()
    expect(screen.queryByText('Loading the full picture…')).toBeNull()
  })

  it('saves the picture under its own name', async () => {
    const clicked: HTMLAnchorElement[] = []
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function (this: HTMLAnchorElement) {
      clicked.push(this)
    })
    const { user } = renderWithMatrix(<ImageViewer message={picture} src="blob:whole" whole onClose={() => {}} />)
    await user.click(screen.getByRole('button', { name: 'Save' }))
    expect(clicked).toHaveLength(1)
    expect(clicked[0].download).toBe('plan.png')
    expect(clicked[0].href).toBe('blob:whole')
  })
})
