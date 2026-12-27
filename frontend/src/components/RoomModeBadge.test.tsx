// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it } from 'vitest'
import { screen } from '@testing-library/react'
import { renderWithMatrix, aRoom } from '../test/matrix'
import RoomModeBadge from './RoomModeBadge'

describe('the room mode badge', () => {
  it('says encrypted, in words, for an encrypted room', () => {
    // Words and not only a padlock: clients disagree about what a padlock
    // means, and here it does not mean "invitation only".
    renderWithMatrix(<RoomModeBadge room={aRoom({ encrypted: true, isPrivate: true })} />)

    expect(screen.getByRole('button', { name: 'Encryption: Encrypted' })).toBeInTheDocument()
  })

  it('does not call an invite-only room encrypted', () => {
    renderWithMatrix(<RoomModeBadge room={aRoom({ isPrivate: true })} />)

    expect(screen.getByRole('button', { name: 'Encryption: Not encrypted' })).toBeInTheDocument()
  })

  it('keeps the sentence one press away', async () => {
    const { user } = renderWithMatrix(<RoomModeBadge room={aRoom({ encrypted: true })} />)
    expect(screen.queryByLabelText('Encryption')).not.toBeInTheDocument()

    await user.click(screen.getByRole('button', { name: /Encryption/ }))

    expect(screen.getByLabelText('Encryption')).toHaveTextContent(
      'Only the people in this conversation can read it',
    )
  })

  it('says what an encrypted room costs, where somebody will read it', async () => {
    const { user } = renderWithMatrix(<RoomModeBadge room={aRoom({ encrypted: true })} />)
    await user.click(screen.getByRole('button', { name: /Encryption/ }))

    const panel = screen.getByLabelText('Encryption')
    expect(panel).toHaveTextContent(/Searching does not reach/)
    expect(panel).toHaveTextContent(/Link previews are not fetched/)
  })

  it('tells an open channel that anybody can join it', async () => {
    const { user } = renderWithMatrix(<RoomModeBadge room={aRoom({ isPrivate: false })} />)
    await user.click(screen.getByRole('button', { name: /Encryption/ }))

    expect(screen.getByLabelText('Encryption')).toHaveTextContent(/Anybody on this server/)
  })

  it('closes on Escape', async () => {
    const { user } = renderWithMatrix(<RoomModeBadge room={aRoom({ encrypted: true })} />)
    await user.click(screen.getByRole('button', { name: /Encryption/ }))

    await user.keyboard('{Escape}')

    expect(screen.queryByLabelText('Encryption')).not.toBeInTheDocument()
  })
})
