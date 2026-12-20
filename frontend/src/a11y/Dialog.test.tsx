// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import Dialog from './Dialog'

/**
 * The dialog shell, and the focus behaviour axe cannot see.
 *
 * The accessibility gate checks that a dialog *says* it is a dialog. Whether
 * Tab stays inside it, and whether the focus comes back to the control that
 * opened it, are behaviour over time — no static scan has an opinion on
 * either, and both are what actually decides whether the thing can be used
 * without a mouse. Hence component tests.
 */
function Harness({ onClose = () => {} }: { onClose?: () => void } = {}) {
  const [open, setOpen] = useState(false)
  return (
    <>
      <button onClick={() => setOpen(true)}>Open the dialog</button>
      <button>Something else on the page</button>
      {open && (
        <Dialog
          labelledBy="harness-title"
          onClose={() => { setOpen(false); onClose() }}
          panelClassName="panel"
        >
          <h2 id="harness-title">Leave channel?</h2>
          <button>First</button>
          <button>Second</button>
          <button>Third</button>
        </Dialog>
      )}
    </>
  )
}

describe('Dialog', () => {
  it('is announced as a modal dialog, named by its own heading', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Open the dialog' }))

    const dialog = screen.getByRole('dialog', { name: 'Leave channel?' })
    expect(dialog).toHaveAttribute('aria-modal', 'true')
  })

  it('moves the focus into the dialog when it opens', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Open the dialog' }))

    await waitFor(() =>
      expect(screen.getByRole('dialog')).toContainElement(
        document.activeElement as HTMLElement,
      ),
    )
  })

  it('keeps Tab inside, wrapping from the last control back to the first', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Open the dialog' }))

    const third = screen.getByRole('button', { name: 'Third' })
    third.focus()
    await user.tab()

    expect(screen.getByRole('button', { name: 'First' })).toHaveFocus()
  })

  it('wraps backwards too, rather than stepping out behind the dialog', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Open the dialog' }))

    screen.getByRole('button', { name: 'First' }).focus()
    await user.tab({ shift: true })

    expect(screen.getByRole('button', { name: 'Third' })).toHaveFocus()
  })

  it('never lets Tab reach the page behind it', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    await user.click(screen.getByRole('button', { name: 'Open the dialog' }))

    const behind = screen.getByRole('button', { name: 'Something else on the page' })
    for (let i = 0; i < 6; i++) {
      await user.tab()
      expect(behind).not.toHaveFocus()
    }
  })

  it('closes on Escape', async () => {
    const onClose = vi.fn()
    const user = userEvent.setup()
    render(<Harness onClose={onClose} />)
    await user.click(screen.getByRole('button', { name: 'Open the dialog' }))

    await user.keyboard('{Escape}')

    expect(onClose).toHaveBeenCalled()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('gives the focus back to whatever opened it', async () => {
    const user = userEvent.setup()
    render(<Harness />)
    const opener = screen.getByRole('button', { name: 'Open the dialog' })

    await user.click(opener)
    await user.keyboard('{Escape}')

    // The interesting case, and the reason the opener is captured during the
    // first render rather than in an effect: something inside the dialog may
    // have taken the focus with `autoFocus` before any effect ran, and an
    // effect asking the document who was focused would have found that field
    // instead of this button.
    await waitFor(() => expect(opener).toHaveFocus())
  })
})
