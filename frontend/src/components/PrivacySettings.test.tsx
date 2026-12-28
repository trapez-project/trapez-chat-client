// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { screen } from '@testing-library/react'
import PrivacySettings from './PrivacySettings'
import { renderWithMatrix } from '../test/matrix'
import type { PrivacySwitch } from '../hooks/useReadState'
import { activateLanguage } from '../i18n/activate'

/**
 * What an administrator's decision looks like on screen.
 *
 * The three states are not cosmetic — they are what a works-council
 * agreement says, and a client that draws a changeable switch for a setting
 * the operator fixed is a client that promises something it cannot keep.
 * These tests are the three sentences such an agreement is written in.
 */

const aSwitch = (overrides: Partial<PrivacySwitch> = {}): PrivacySwitch => ({
  enabled: false,
  changeable: true,
  shown: true,
  set: vi.fn(),
  ...overrides,
})

let previews = { enabled: true, openRooms: 'ask' as 'ask' | 'automatic', domains: [] as string[] }
vi.mock('../appConfig', () => ({
  getAppConfig: async () => ({ urlPreview: previews }),
}))

/** Both switches hidden unless a test says otherwise. */
const hidden = aSwitch({ shown: false, changeable: false })

describe('PrivacySettings', () => {
  beforeEach(() => {
    previews = { enabled: true, openRooms: 'ask', domains: [] }
  })

  it('says that this server fetches no previews, and that a preview in a message still appears', async () => {
    // Even with both switches fixed: a card that arrives inside somebody's
    // message shows where previews are off, and without this sentence that
    // looks like the setting not working.
    previews = { enabled: false, openRooms: 'ask', domains: [] }
    const { user } = renderWithMatrix(<PrivacySettings />, {
      readReceiptsSetting: hidden,
      presenceSetting: hidden,
    })

    await user.click(await screen.findByRole('button', { name: 'Privacy settings' }))

    expect(screen.getByRole('heading', { name: 'Link previews' })).toBeInTheDocument()
    expect(screen.getByText(/Your server fetches no link previews/)).toHaveTextContent(
      'shown with their name under it',
    )
    expect(screen.queryByRole('list', { name: 'Your domains' })).toBeNull()
  })

  it('is there for the preview list alone when both switches are fixed', async () => {
    previews = { enabled: true, openRooms: 'automatic', domains: ['intranet.example.com'] }
    const { user } = renderWithMatrix(<PrivacySettings />, {
      readReceiptsSetting: hidden,
      presenceSetting: hidden,
    })

    await user.click(await screen.findByRole('button', { name: 'Privacy settings' }))

    expect(screen.getByRole('heading', { name: 'Link previews' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Set by your administrator, for everybody here' })).toHaveTextContent(
      'intranet.example.com',
    )
    // What the administrator decided about open rooms reaches the panel too.
    expect(screen.getByText(/Your administrator has set it so/)).toBeInTheDocument()
    // The sentence about switches would be about nothing here.
    expect(screen.queryByText(/These switches control this app/)).toBeNull()
  })

  it('lets the person switch on what the operator left to them', async () => {
    const set = vi.fn()
    const { user } = renderWithMatrix(<PrivacySettings />, {
      readReceiptsSetting: aSwitch({ set }),
      presenceSetting: hidden,
    })

    await user.click(screen.getByRole('button', { name: 'Privacy settings' }))
    await user.click(screen.getByRole('switch', { name: 'Send read receipts' }))

    expect(set).toHaveBeenCalledWith(true)
  })

  it('shows a setting the operator forced on, and does not offer to change it', async () => {
    const { user } = renderWithMatrix(<PrivacySettings />, {
      readReceiptsSetting: aSwitch({ enabled: true, changeable: false }),
      presenceSetting: hidden,
    })

    await user.click(screen.getByRole('button', { name: 'Privacy settings' }))

    // Shown, because somebody whose read receipts are being sent should be
    // able to find that out.
    expect(screen.getByText('Send read receipts')).toBeTruthy()
    expect(screen.getByText(/Set by your administrator/)).toBeTruthy()
    // Not a switch — not even a disabled one. A control that cannot be
    // operated does not belong in the tab order pretending otherwise.
    expect(screen.queryByRole('switch', { name: 'Send read receipts' })).toBeNull()
  })

  it('leaves a setting the operator forced off out of the dialog entirely', async () => {
    const { user } = renderWithMatrix(<PrivacySettings />, {
      readReceiptsSetting: hidden,
      presenceSetting: aSwitch({ enabled: true }),
    })

    await user.click(screen.getByRole('button', { name: 'Privacy settings' }))

    expect(screen.getByText('Show when I am online')).toBeTruthy()
    expect(screen.queryByText('Send read receipts')).toBeNull()
  })

  it('says plainly that this is a promise about this client', async () => {
    // The sentence doc/admin-configuration.md makes in full. Somebody looking
    // at the switch should not have to read the documentation to learn that
    // a second Matrix app on the same account has its own.
    const { user } = renderWithMatrix(<PrivacySettings />, {
      readReceiptsSetting: aSwitch(),
      presenceSetting: hidden,
    })

    await user.click(screen.getByRole('button', { name: 'Privacy settings' }))

    expect(screen.getByText(/Another app signed in to the same\s+account, Element for instance, has its own/))
      .toBeTruthy()
  })

  it('closes on Escape', async () => {
    const { user } = renderWithMatrix(<PrivacySettings />, {
      readReceiptsSetting: aSwitch(),
      presenceSetting: hidden,
    })

    await user.click(screen.getByRole('button', { name: 'Privacy settings' }))
    expect(screen.getByRole('dialog', { name: 'Privacy settings' })).toBeTruthy()

    await user.keyboard('{Escape}')
    expect(screen.queryByRole('dialog', { name: 'Privacy settings' })).toBeNull()
  })
})

describe('PrivacySettings in German', () => {
  beforeEach(() => {
    previews = { enabled: true, openRooms: 'ask', domains: ['intranet.example.com'] }
  })
  afterEach(async () => {
    await activateLanguage('en', document.documentElement)
  })

  it('speaks German, "Sie" formally and "du" informally', async () => {
    await activateLanguage('de', document.documentElement)
    const formal = renderWithMatrix(<PrivacySettings />, {
      readReceiptsSetting: aSwitch(),
      presenceSetting: aSwitch({ changeable: false, enabled: true }),
    })
    await formal.user.click(await screen.findByRole('button', { name: 'Datenschutz-Einstellungen' }))
    expect(screen.getByRole('switch', { name: 'Lesebestätigungen senden' })).toBeInTheDocument()
    expect(screen.getByText('Von Ihrer Administration festgelegt. Sie können das hier nicht ändern.')).toBeInTheDocument()
    expect(screen.getByText('An')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Linkvorschauen' })).toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Von Ihrer Administration festgelegt, für alle hier' }))
      .toHaveTextContent('intranet.example.com')
    formal.unmount()

    await activateLanguage('de-x-informal', document.documentElement)
    const informal = renderWithMatrix(<PrivacySettings />, {
      readReceiptsSetting: aSwitch(),
      presenceSetting: aSwitch({ changeable: false, enabled: true }),
    })
    await informal.user.click(await screen.findByRole('button', { name: 'Datenschutz-Einstellungen' }))
    expect(screen.getByText('Von deiner Administration festgelegt. Du kannst das hier nicht ändern.')).toBeInTheDocument()
    // Addresses nobody, so it comes from the formal catalog.
    expect(screen.getByRole('switch', { name: 'Lesebestätigungen senden' })).toBeInTheDocument()
  })
})
