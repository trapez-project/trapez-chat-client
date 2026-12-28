// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { screen, within } from '@testing-library/react'
import PreviewDomainsSettings from './PreviewDomainsSettings'
import { renderWithMatrix } from '../test/matrix'

/**
 * The person's own list of domains whose previews load without asking,
 * beside the administrator's. What matters is that a domain
 * can be taken off as easily as it went on, that nothing is saved that is
 * not a domain, and that a failed save is said, not swallowed.
 */
describe('PreviewDomainsSettings', () => {
  it('says what the list does and what it costs, and how to fill it', () => {
    renderWithMatrix(<PreviewDomainsSettings adminDomains={[]} />)
    expect(screen.getByRole('heading', { name: 'Link previews' })).toBeInTheDocument()
    // What happens to every other link, so that a channel full of buttons
    // does not look like a fault.
    expect(
      screen.getByText('A link shows a button first, and its preview is fetched only when somebody presses it.'),
    ).toBeInTheDocument()
    expect(screen.getByText(/the site learns that its link was shared here/)).toBeInTheDocument()
    expect(screen.getByText(/In an encrypted conversation your server also sees the link/)).toBeInTheDocument()
    expect(screen.getByText(/Whoever runs the server can read it/)).toBeInTheDocument()
    expect(screen.getByText(/Your list is empty/)).toBeInTheDocument()
    // Nothing decided for the person, so nothing to report.
    expect(screen.queryByText(/Your administrator has set it so/)).toBeNull()
  })

  it('says so when the administrator made open conversations preview by themselves', () => {
    renderWithMatrix(<PreviewDomainsSettings adminDomains={[]} openRoomsAutomatic />)
    expect(
      screen.getByText(
        'In an encrypted conversation a link shows a button first, and its preview is fetched only when somebody presses it. In conversations that are not encrypted, every link shows its preview without asking. Your administrator has set it so.',
      ),
    ).toBeInTheDocument()
    // Not the sentence for an installation that asks everywhere.
    expect(screen.queryByText(/^A link shows a button first/)).toBeNull()
  })

  it('lists the domains and takes one off', async () => {
    const { user, matrix } = renderWithMatrix(<PreviewDomainsSettings adminDomains={[]} />, {
      previewDomains: ['codeberg.org', 'github.com'],
    })
    const list = screen.getByRole('list', { name: 'Your domains' })
    expect(within(list).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'codeberg.orgRemove',
      'github.comRemove',
    ])
    await user.click(screen.getByRole('button', { name: 'Remove github.com' }))
    expect(matrix.removePreviewDomain).toHaveBeenCalledExactlyOnceWith('github.com')
  })

  it('adds a domain in the form the list keeps, and empties the field', async () => {
    const { user, matrix } = renderWithMatrix(<PreviewDomainsSettings adminDomains={[]} />)
    const field = screen.getByRole('textbox', { name: 'Domain to add' })
    await user.type(field, 'https://www.Wiki.Example.com/start{Enter}')
    expect(matrix.addPreviewDomain).toHaveBeenCalledExactlyOnceWith('wiki.example.com')
    expect(field).toHaveValue('')
  })

  it('saves nothing that is not a domain, and says how to write one', async () => {
    const { user, matrix } = renderWithMatrix(<PreviewDomainsSettings adminDomains={[]} />)
    const field = screen.getByRole('textbox', { name: 'Domain to add' })
    await user.type(field, 'not a domain')
    await user.click(screen.getByRole('button', { name: 'Add' }))
    expect(matrix.addPreviewDomain).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('That is not a domain. Write it like example.com.')
    expect(field).toHaveAttribute('aria-invalid', 'true')
    expect(field).toHaveAccessibleDescription('That is not a domain. Write it like example.com.')
  })

  it('says so when the list could not be saved, and keeps what was typed', async () => {
    const { user } = renderWithMatrix(<PreviewDomainsSettings adminDomains={[]} />, {
      // A refusal with nothing in it worth showing a person.
      addPreviewDomain: vi.fn().mockRejectedValue({ httpStatus: 400 }),
    })
    const field = screen.getByRole('textbox', { name: 'Domain to add' })
    await user.type(field, 'github.com{Enter}')
    expect(await screen.findByRole('alert')).toHaveTextContent('The list could not be saved. Try again.')
    expect(field).toHaveValue('github.com')
  })

  it("shows the administrator's domains, which the person cannot remove", () => {
    renderWithMatrix(<PreviewDomainsSettings adminDomains={['git.example.com', 'intranet.example.com']} />)
    const admin = screen.getByRole('list', { name: 'Set by your administrator, for everybody here' })
    expect(within(admin).getAllByRole('listitem').map((li) => li.textContent)).toEqual([
      'git.example.com',
      'intranet.example.com',
    ])
    expect(within(admin).queryByRole('button')).toBeNull()
  })
})
