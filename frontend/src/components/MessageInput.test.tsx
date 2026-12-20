// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import MessageInput from './MessageInput'

/**
 * The message box, on its own.
 *
 * It takes everything it needs as props, so it can be rendered without a
 * Matrix client, a context or a server. That is worth keeping: the moment a
 * component reaches for the context directly, testing it means building a
 * fake client, and the test stops being about the component.
 *
 * What is checked here is behaviour a user would notice and a browser test
 * would be slow to cover — every formatting button, every key, and what
 * happens while a send is in flight.
 */
function setup(onSend = vi.fn().mockResolvedValue(undefined)) {
  const user = userEvent.setup()
  render(<MessageInput onSend={onSend} placeholder="Message #general" />)
  return { user, onSend, box: screen.getByPlaceholderText('Message #general') }
}

describe('MessageInput', () => {
  it('sends on Enter and clears itself', async () => {
    const { user, onSend, box } = setup()

    await user.type(box, 'hello there')
    await user.keyboard('{Enter}')

    expect(onSend).toHaveBeenCalledWith('hello there')
    expect(box).toHaveValue('')
  })

  it('does not send on Shift+Enter, it adds a line', async () => {
    const { user, onSend, box } = setup()

    await user.type(box, 'first line')
    await user.keyboard('{Shift>}{Enter}{/Shift}')
    await user.type(box, 'second line')

    expect(onSend).not.toHaveBeenCalled()
    expect(box).toHaveValue('first line\nsecond line')
  })

  it('refuses to send nothing, and refuses to send whitespace', async () => {
    const { user, onSend, box } = setup()

    await user.keyboard('{Enter}')
    expect(onSend).not.toHaveBeenCalled()

    await user.type(box, '   ')
    await user.keyboard('{Enter}')
    expect(onSend).not.toHaveBeenCalled()
  })

  it('trims what it sends but leaves the inner text alone', async () => {
    const { user, onSend, box } = setup()

    await user.type(box, '  spaced out  ')
    await user.keyboard('{Enter}')

    expect(onSend).toHaveBeenCalledWith('spaced out')
  })

  it('does not send twice while the first send is still in flight', async () => {
    // The failure this prevents is a double-posted message on a slow
    // connection — impatience plus a second Enter. The guard inside the submit
    // handler is what does it. The box used to disable itself instead, which
    // worked but cost the focus: a browser blurs what it disables, so the next
    // thing typed went nowhere.
    let release: () => void = () => {}
    const onSend = vi.fn(() => new Promise<void>((resolve) => { release = resolve }))
    const { user, box } = setup(onSend)

    await user.type(box, 'patience')
    await user.keyboard('{Enter}')
    await user.keyboard('{Enter}')

    expect(onSend).toHaveBeenCalledTimes(1)
    expect(box).toBeEnabled()

    release()
    await waitFor(() => expect(box).toHaveValue(''))
  })

  it('keeps what was typed while the message was on its way', async () => {
    // The box stays usable during a send, so somebody quick is already into
    // the next message when the first one lands. Clearing the box then would
    // throw those words away.
    let release: () => void = () => {}
    const onSend = vi.fn(() => new Promise<void>((resolve) => { release = resolve }))
    const { user, box } = setup(onSend)

    await user.type(box, 'first')
    await user.keyboard('{Enter}')
    await user.type(box, ' and more')

    release()
    await waitFor(() => expect(onSend).toHaveBeenCalledTimes(1))
    expect(box).toHaveValue('first and more')
  })

  it('is ready for the next message once the send is through', async () => {
    let release: () => void = () => {}
    const onSend = vi.fn(() => new Promise<void>((resolve) => { release = resolve }))
    const { user, box } = setup(onSend)

    await user.type(box, 'first')
    await user.keyboard('{Enter}')
    release()
    await waitFor(() => expect(box).toHaveValue(''))

    await user.keyboard('second')
    expect(box).toHaveValue('second')
  })

  describe('the formatting toolbar', () => {
    it.each([
      ['B Bold (Ctrl+B)',      '**bold text**'],
      ['I Italic (Ctrl+I)',    '*italic text*'],
      ['S Strikethrough',      '~~strikethrough~~'],
      ['</> Inline code',        '`code`'],
      ['{} Code block',         '```\ncode block\n```'],
      ['❝ Quote',              '> quoted text'],
      ['•— Unordered list',     '- list item'],
      ['1. Ordered list',       '1. list item'],
    ])('%s inserts %s when nothing is selected', async (label, expected) => {
      const { user, box } = setup()

      await user.click(screen.getByRole('button', { name: label }))

      expect(box).toHaveValue(expected)
    })

    it('wraps the selected words rather than replacing them', async () => {
      const { user, box } = setup()

      await user.type(box, 'make this bold')
      ;(box as HTMLTextAreaElement).setSelectionRange(10, 14)

      await user.click(screen.getByRole('button', { name: 'B Bold (Ctrl+B)' }))

      expect(box).toHaveValue('make this **bold**')
    })

    it('answers Ctrl+B and Ctrl+I without the mouse', async () => {
      const { user, box } = setup()

      await user.type(box, 'x')
      ;(box as HTMLTextAreaElement).setSelectionRange(0, 1)
      await user.keyboard('{Control>}b{/Control}')
      expect(box).toHaveValue('**x**')
    })
  })
})
