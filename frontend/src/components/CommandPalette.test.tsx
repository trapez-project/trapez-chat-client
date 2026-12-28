// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { act, screen, within } from '@testing-library/react'
import { useRef, useState } from 'react'
import CommandPalette from './CommandPalette'
import PaletteProvider from '../palette/PaletteProvider'
import { usePaletteAction } from '../palette/paletteContext'
import { aRoom, renderWithMatrix } from '../test/matrix'
import { activateLanguage } from '../i18n/activate'
import type { MatrixContextValue } from '../context/matrixContextValue'

const general = aRoom({ roomId: '!general:t', name: 'general' })
const random = aRoom({ roomId: '!random:t', name: 'random' })
const devGeneral = aRoom({ roomId: '!dev:t', name: 'dev-general' })
const bob = aRoom({ roomId: '!bob:t', name: 'Bob Müller', dmPeerUserId: '@bob:t' })

/** A panel that offers itself to quick access, the way the real ones do. */
function FakePanel({ onRun }: { onRun?: (query: string) => void }) {
  const [open, setOpen] = useState(false)
  const button = useRef<HTMLButtonElement>(null)
  usePaletteAction({
    id: 'fake-display',
    label: 'Display settings',
    keywords: 'theme contrast',
    scope: 'workspace',
    run: (query) => { onRun?.(query); setOpen(true); button.current?.focus() },
  })
  return (
    <>
      <button ref={button} type="button">Display</button>
      {open && <p>display panel open</p>}
    </>
  )
}

/** A panel that can be taken off the screen, the way a room's header goes. */
function RemovablePanel() {
  const [shown, setShown] = useState(true)
  return (
    <>
      {shown && <FakePanel />}
      <button type="button" onClick={() => setShown(false)}>remove the panel</button>
    </>
  )
}

/** Something that has just happened, offered first. */
function JustArrived() {
  usePaletteAction({
    id: 'arrivals',
    label: 'Go to the first of the 3 new messages',
    keywords: 'unread',
    scope: 'conversation',
    prominent: true,
    run: () => {},
  })
  return null
}

function SearchOffer({ onRun }: { onRun: (query: string) => void }) {
  usePaletteAction({
    id: 'search',
    label: 'Search messages',
    labelFor: (query) => `Search messages for “${query}”`,
    scope: 'workspace',
    run: onRun,
  })
  return null
}

function setup(overrides: Partial<MatrixContextValue> = {}, extra: React.ReactNode = null) {
  const result = renderWithMatrix(
    <PaletteProvider>
      <input aria-label="Message box" />
      {extra}
      <CommandPalette />
    </PaletteProvider>,
    { rooms: [general, random, devGeneral], dmRooms: [bob], currentRoomId: random.roomId, ...overrides },
  )
  return result
}

const options = () => within(screen.getByRole('listbox')).getAllByRole('option').map((o) => o.textContent)

describe('CommandPalette', () => {
  afterEach(async () => { await act(() => activateLanguage('en')) })

  it('opens on Ctrl+K with the focus in its field, and closes on it again', async () => {
    const { user } = setup()
    await user.keyboard('{Control>}k{/Control}')
    const field = screen.getByRole('combobox', { name: 'Go to a conversation or find an action' })
    expect(screen.getByRole('dialog', { name: 'Quick access' })).toBeInTheDocument()
    expect(field).toHaveFocus()

    await user.keyboard('{Control>}k{/Control}')
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('opens on Cmd+K too, and gives the focus back on Escape', async () => {
    const { user } = setup()
    await user.click(screen.getByLabelText('Message box'))
    await user.keyboard('{Meta>}k{/Meta}')
    expect(screen.getByRole('dialog')).toBeInTheDocument()
    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByLabelText('Message box')).toHaveFocus()
  })

  it('offers the other conversations, with the ones where something is new first', async () => {
    const { user } = setup({ unreadCountFor: vi.fn((id: string) => (id === bob.roomId ? 3 : 0)) })
    await user.keyboard('{Control>}k{/Control}')
    // Not the one already open.
    expect(options()).toEqual([
      'Bob MüllerDirect message, 3 new messages',
      '#generalChannel',
      '#dev-generalChannel',
    ])
  })

  it('narrows to what was typed, a # and accents notwithstanding, and opens it on Enter', async () => {
    const { user, matrix } = setup()
    await user.keyboard('{Control>}k{/Control}')
    await user.keyboard('#gen')
    expect(options()).toEqual(['#generalChannel', '#dev-generalChannel'])

    await user.keyboard('{ArrowDown}{Enter}')
    expect(matrix.selectRoom).toHaveBeenCalledWith(devGeneral.roomId)
    expect(screen.queryByRole('dialog')).toBeNull()
  })

  it('finds a person by a name without the accent', async () => {
    const { user } = setup()
    await user.keyboard('{Control>}k{/Control}')
    await user.keyboard('mul')
    expect(options()).toEqual(['Bob MüllerDirect message'])
  })

  it('points the field at the highlighted option, and moves it with the arrow keys', async () => {
    const { user } = setup()
    await user.keyboard('{Control>}k{/Control}')
    const field = screen.getByRole('combobox')
    const [first, second] = within(screen.getByRole('listbox')).getAllByRole('option')
    expect(field).toHaveAttribute('aria-activedescendant', first.id)
    expect(first).toHaveAttribute('aria-selected', 'true')
    await user.keyboard('{ArrowDown}')
    expect(field).toHaveAttribute('aria-activedescendant', second.id)
    await user.keyboard('{ArrowUp}{ArrowUp}')
    // Round to the last.
    const all = within(screen.getByRole('listbox')).getAllByRole('option')
    expect(field).toHaveAttribute('aria-activedescendant', all[all.length - 1].id)
  })

  it('runs an action a panel offers, after closing, so the panel keeps the focus it takes', async () => {
    const onRun = vi.fn()
    const { user } = setup({}, <FakePanel onRun={onRun} />)
    await user.click(screen.getByLabelText('Message box'))
    await user.keyboard('{Control>}k{/Control}')
    await user.keyboard('theme')
    expect(options()).toEqual(['Display settings'])
    await user.keyboard('{Enter}')

    expect(onRun).toHaveBeenCalledWith('theme')
    expect(screen.getByText('display panel open')).toBeInTheDocument()
    // Not handed back to the message box over the top of the panel.
    expect(screen.getByRole('button', { name: 'Display' })).toHaveFocus()
  })

  it('offers what was typed as a search whatever it is, and searches for it on Enter', async () => {
    const onSearch = vi.fn()
    const { user } = setup({}, <SearchOffer onRun={onSearch} />)
    await user.keyboard('{Control>}k{/Control}')
    await user.keyboard('quarterly report')
    // Nothing else fits, so Enter is the search: what Ctrl+K used to be.
    expect(options()).toEqual(['Search messages for “quarterly report”'])
    await user.keyboard('{Enter}')
    expect(onSearch).toHaveBeenCalledWith('quarterly report')
  })

  it('stops offering an action when the panel that offered it goes', async () => {
    const { user } = setup({}, <RemovablePanel />)
    await user.keyboard('{Control>}k{/Control}')
    await user.keyboard('display')
    expect(options()).toEqual(['Display settings'])
    await user.keyboard('{Escape}')

    await user.click(screen.getByRole('button', { name: 'remove the panel' }))
    await user.keyboard('{Control>}k{/Control}')
    await user.keyboard('display')
    expect(screen.queryByRole('option')).toBeNull()
    expect(screen.getByRole('status')).toHaveTextContent('Nothing fits “display”.')
  })

  it('puts what has just happened above everything while nothing is typed', async () => {
    const { user } = setup({}, <><FakePanel /><JustArrived /></>)
    await user.keyboard('{Control>}k{/Control}')
    // So that Ctrl+K and Enter is enough.
    expect(options()[0]).toBe('Go to the first of the 3 new messages')
    expect(screen.getByRole('group', { name: 'Just arrived' })).toBeInTheDocument()

    // Typed for, it is ranked like any other action in its conversation.
    await user.keyboard('unread')
    expect(screen.queryByRole('group', { name: 'Just arrived' })).toBeNull()
    expect(options()).toEqual(['Go to the first of the 3 new messages'])
  })

  it('speaks German', async () => {
    await act(() => activateLanguage('de'))
    const { user } = setup({}, <FakePanel />)
    await user.keyboard('{Control>}k{/Control}')
    expect(screen.getByRole('dialog', { name: 'Schnellzugriff' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Unterhaltungen' })).toBeInTheDocument()
    expect(screen.getByRole('group', { name: 'Aktionen' })).toBeInTheDocument()
  })
})
