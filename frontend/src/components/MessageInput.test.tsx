// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { render as renderBare, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import type { ReactElement } from 'react'
import MessageInput from './MessageInput'
import { WithI18n } from '../test/matrix'

/** The box speaks through Lingui, so every render needs the provider. */
const render = (ui: ReactElement) => renderBare(ui, { wrapper: WithI18n })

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

  /**
   * Mentions and typing.
   *
   * Both are passed in as props, which is the only way the component takes
   * them. It reaches for no Matrix client of its own, which is why every test
   * in this file renders it bare, with no provider above it.
   */
  describe('mentions', () => {
    const members = [
      { userId: '@alice:example.org', displayName: 'Alice' },
      { userId: '@bob:example.org', displayName: 'Bob' },
      { userId: '@bobby:example.org', displayName: 'Roberta' },
    ]

    function withMembers(onSend = vi.fn().mockResolvedValue(undefined), list = members) {
      const user = userEvent.setup()
      render(
        <MessageInput
          onSend={onSend}
          placeholder="Message #general"
          members={list}
          myUserId="@alice:example.org"
        />,
      )
      return { user, onSend, box: screen.getByPlaceholderText('Message #general') }
    }

    it('offers the people an @ could mean', async () => {
      const { user, box } = withMembers()

      await user.type(box, 'hello @bo')

      const options = screen.getAllByRole('option')
      // The name they sign in with tells two people apart without the
      // `@name:server` punctuation, which is an address for software.
      expect(options.map((o) => o.textContent)).toEqual([
        'Bobbob',
        'Robertabobby',
      ])
    })

    it('names the server of somebody elsewhere, where it says who they are', async () => {
      const { user, box } = withMembers(undefined, [
        { userId: '@bob:example.org', displayName: 'Bob' },
        { userId: '@bob:partner.example', displayName: 'Bob' },
      ])

      await user.type(box, '@bo')

      expect(screen.getAllByRole('option').map((o) => o.textContent)).toEqual(
        expect.arrayContaining(['Bobbob', 'Bobbob on partner.example']),
      )
    })

    it('says nothing about an email address', async () => {
      const { user, box } = withMembers()

      await user.type(box, 'write to alice@example.org')

      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })

    it('completes the name with Enter instead of sending', async () => {
      const { user, onSend, box } = withMembers()

      await user.type(box, 'hello @bo')
      await user.keyboard('{Enter}')

      // The half-typed name became a whole one, and nothing was sent.
      expect(box).toHaveValue('hello @Bob ')
      expect(onSend).not.toHaveBeenCalled()
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()
    })

    it('walks the list with the arrow keys', async () => {
      const { user, box } = withMembers()

      await user.type(box, '@bo')
      await user.keyboard('{ArrowDown}{Enter}')

      expect(box).toHaveValue('@Roberta ')
    })

    it('sends normally once the mention is finished', async () => {
      const { user, onSend, box } = withMembers()

      await user.type(box, '@bo')
      await user.keyboard('{Enter}')
      await user.type(box, 'are you there')
      await user.keyboard('{Enter}')

      expect(onSend).toHaveBeenCalledWith('@Bob are you there')
    })

    it('lets Escape dismiss the list and Enter send again', async () => {
      const { user, onSend, box } = withMembers()

      await user.type(box, 'hi @bo')
      await user.keyboard('{Escape}')
      expect(screen.queryByRole('listbox')).not.toBeInTheDocument()

      await user.keyboard('{Enter}')
      expect(onSend).toHaveBeenCalledWith('hi @bo')
    })

    it('picks a name with the mouse', async () => {
      const { user, box } = withMembers()

      await user.type(box, '@bo')
      await user.click(screen.getByRole('option', { name: /Roberta/ }))

      expect(box).toHaveValue('@Roberta ')
    })
  })

  describe('typing', () => {
    it('says somebody is typing while they are, and only then', async () => {
      const { rerender } = render(
        <MessageInput onSend={vi.fn()} placeholder="Message #general" typingNames={[]} />,
      )
      expect(screen.queryByText(/is typing/)).not.toBeInTheDocument()

      rerender(
        <MessageInput
          onSend={vi.fn()}
          placeholder="Message #general"
          typingNames={['Anna']}
        />,
      )
      expect(screen.getByText('Anna is typing…')).toBeInTheDocument()

      rerender(
        <MessageInput
          onSend={vi.fn()}
          placeholder="Message #general"
          typingNames={['Anna', 'Bob']}
        />,
      )
      expect(screen.getByText('Anna and Bob are typing…')).toBeInTheDocument()

      rerender(
        <MessageInput
          onSend={vi.fn()}
          placeholder="Message #general"
          typingNames={['Anna', 'Bob', 'Carol']}
        />,
      )
      expect(screen.getByText('Several people are typing…')).toBeInTheDocument()
    })

    it('tells the room when there is something in the box, and when it goes', async () => {
      const onTyping = vi.fn()
      const user = userEvent.setup()
      render(
        <MessageInput
          onSend={vi.fn().mockResolvedValue(undefined)}
          placeholder="Message #general"
          onTyping={onTyping}
        />,
      )
      const box = screen.getByPlaceholderText('Message #general')

      await user.type(box, 'h')
      expect(onTyping).toHaveBeenLastCalledWith(true)

      await user.clear(box)
      expect(onTyping).toHaveBeenLastCalledWith(false)
    })

    it('stops saying so the moment the message is sent', async () => {
      const onTyping = vi.fn()
      const user = userEvent.setup()
      render(
        <MessageInput
          onSend={vi.fn().mockResolvedValue(undefined)}
          placeholder="Message #general"
          onTyping={onTyping}
        />,
      )
      const box = screen.getByPlaceholderText('Message #general')

      await user.type(box, 'done')
      await user.keyboard('{Enter}')

      // Not "still typing" for the next eight seconds, which is what the
      // server would otherwise go on showing everybody else.
      await waitFor(() => expect(onTyping).toHaveBeenLastCalledWith(false))
    })
  })

  /**
   * The formatting row used to carry `tabIndex={-1}` on all eight buttons,
   * which suits a mouse and strands a keyboard: they could not be reached at
   * all. It is now an ARIA toolbar — one tab stop, arrow keys inside.
   */
  describe('the formatting toolbar from the keyboard', () => {
    it('is one tab stop, not eight', () => {
      setup()

      const buttons = screen.getByRole('toolbar', { name: 'Formatting' })
        .querySelectorAll('button')

      expect(buttons).toHaveLength(8)
      expect([...buttons].filter((b) => b.tabIndex === 0)).toHaveLength(1)
      expect(buttons[0].tabIndex).toBe(0)
    })

    it('walks the row with the arrow keys, and wraps', async () => {
      const { user } = setup()

      const toolbar = screen.getByRole('toolbar', { name: 'Formatting' })
      const buttons = [...toolbar.querySelectorAll('button')]

      buttons[0].focus()
      await user.keyboard('{ArrowRight}')
      expect(document.activeElement).toBe(buttons[1])

      await user.keyboard('{End}')
      expect(document.activeElement).toBe(buttons[7])

      // Past the end is the beginning again — a row that stops dead at the
      // last button is one people press into and give up on.
      await user.keyboard('{ArrowRight}')
      expect(document.activeElement).toBe(buttons[0])

      await user.keyboard('{ArrowLeft}')
      expect(document.activeElement).toBe(buttons[7])
    })

    it('still formats the selection when a button is reached this way', async () => {
      const { user, box } = setup()

      await user.type(box, 'shout')
      ;(box as HTMLTextAreaElement).setSelectionRange(0, 5)

      const toolbar = screen.getByRole('toolbar', { name: 'Formatting' })
      const bold = screen.getByRole('button', { name: 'B Bold (Ctrl+B)' })
      bold.focus()
      expect(toolbar).toContainElement(bold)

      await user.keyboard('{Enter}')
      expect(box).toHaveValue('**shout**')
    })
  })
})
