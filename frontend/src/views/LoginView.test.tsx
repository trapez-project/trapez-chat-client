// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import LoginView from './LoginView'
import { fakeMatrix, renderWithMatrix } from '../test/matrix'
import { Ctx } from '../context/matrixContextValue'
import { SESSION_WORKER_MESSAGES } from '../matrix/sessionWorker'

vi.mock('../appConfig', () => ({
  getAppConfig: () => Promise.resolve({ homeserver: { default: 'https://matrix.example.org' } }),
}))

/**
 * The sign-in form while the part of Trapez that holds the sign-in is not in
 * charge of the page.
 *
 * Found on the test instance: after a forced reload the form showed the same
 * sentence twice, once as a standing condition and once as the answer to a
 * sign-in that should not have been sent at all.
 */
describe('LoginView when the worker is not in charge', () => {
  it('does not sign in, even when something submits the form past the disabled button', async () => {
    // A password manager that fills the form and submits it itself does not
    // care whether the button is disabled.
    const { matrix, user } = renderWithMatrix(<LoginView />, { sessionProblem: 'refused' })

    await user.type(screen.getByLabelText('Username'), 'alice')
    await user.type(screen.getByLabelText('Password'), 'secret')
    expect(screen.getByRole('button', { name: 'Sign in' })).toBeDisabled()
    fireEvent.submit(screen.getByRole('button', { name: 'Sign in' }).closest('form')!)

    await Promise.resolve()
    expect(matrix.login).not.toHaveBeenCalled()
  })

  it('says it once when a sign-in runs into it, and says it out loud', async () => {
    const login = vi.fn().mockRejectedValue(new Error(SESSION_WORKER_MESSAGES.refused))
    const { user, rerender } = renderWithMatrix(<LoginView />, { login })

    await user.type(screen.getByLabelText('Username'), 'alice')
    await user.type(screen.getByLabelText('Password'), 'secret')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await waitFor(() => expect(screen.getByRole('alert')).toBeInTheDocument())

    // The sign-in also reports the problem as the page's standing condition.
    rerender(
      <Ctx.Provider value={fakeMatrix({ login, sessionProblem: 'refused' })}>
        <LoginView />
      </Ctx.Provider>,
    )

    expect(screen.getAllByText(SESSION_WORKER_MESSAGES.refused)).toHaveLength(1)
    expect(screen.getByRole('alert')).toHaveTextContent(SESSION_WORKER_MESSAGES.refused)
  })

  it('says what to do next', () => {
    renderWithMatrix(<LoginView />, { sessionProblem: 'refused' })
    expect(screen.getByText(/Reload the page/)).toBeInTheDocument()
  })
})
