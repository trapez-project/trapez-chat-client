// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest'
import { describe, expect, it, vi } from 'vitest'
import { fireEvent, screen, waitFor } from '@testing-library/react'
import LoginView from './LoginView'
import { fakeMatrix, renderWithMatrix } from '../test/matrix'
import { Ctx } from '../context/matrixContextValue'
import { sessionWorkerMessage } from '../matrix/sessionWorker'
import { matrixError } from '../test/matrixError'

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
    const login = vi.fn().mockRejectedValue(new Error(sessionWorkerMessage('refused')))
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

    expect(screen.getAllByText(sessionWorkerMessage('refused'))).toHaveLength(1)
    expect(screen.getByRole('alert')).toHaveTextContent(sessionWorkerMessage('refused'))
  })

  it('says what to do next', () => {
    renderWithMatrix(<LoginView />, { sessionProblem: 'refused' })
    expect(screen.getByText(/Reload the page/)).toBeInTheDocument()
  })
})

describe('LoginView when the server says no', () => {
  async function signInWith(login: (homeserver: string, user: string, password: string) => Promise<void>) {
    const { user } = renderWithMatrix(<LoginView />, { login })
    await user.type(screen.getByLabelText('Username'), 'alice')
    await user.type(screen.getByLabelText('Password'), 'secret')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    return screen.findByRole('alert')
  }

  it('says the password is wrong, without the status, the class name or the API address', async () => {
    const alert = await signInWith(vi.fn().mockRejectedValue(matrixError('M_FORBIDDEN', 'Invalid username or password')))
    expect(alert).toHaveTextContent('The username or password is wrong.')
    expect(alert).not.toHaveTextContent(/MatrixError|403|_matrix/)
  })

  it('names the server it could not reach', async () => {
    const offline = Object.assign(new Error('fetch failed'), { name: 'ConnectionError' })
    const alert = await signInWith(vi.fn().mockRejectedValue(offline))
    await waitFor(() => expect(alert).toHaveTextContent('Trapez could not reach'))
  })
})

describe('LoginView in plain words', () => {
  it('asks for the server, and takes its name without https:// in front', async () => {
    // The field was "Homeserver" and `type="url"`: the browser turned away
    // `chat.example.com` before Trapez saw it.
    const login = vi.fn().mockResolvedValue(undefined)
    const { user } = renderWithMatrix(<LoginView />, { login })

    const server = screen.getByLabelText('Server')
    await user.clear(server)
    await user.type(server, ' chat.example.com/ ')
    await user.type(screen.getByLabelText('Username'), 'alice')
    await user.type(screen.getByLabelText('Password'), 'secret')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    await waitFor(() => expect(login).toHaveBeenCalledWith('https://chat.example.com', 'alice', 'secret'))
  })

  it('says there is no chat server at an address with none, not a Matrix one', async () => {
    const login = vi.fn().mockRejectedValue(matrixError('M_NOT_FOUND', 'Not found'))
    const { user } = renderWithMatrix(<LoginView />, { login })

    await user.type(screen.getByLabelText('Username'), 'alice')
    await user.type(screen.getByLabelText('Password'), 'secret')
    await user.click(screen.getByRole('button', { name: 'Sign in' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('There is no chat server at this address.')
  })
})

describe('LoginView after a session ended by itself', () => {
  it('says why the sign-in form is there', () => {
    renderWithMatrix(<LoginView />, { sessionEnded: true })
    expect(screen.getByRole('status')).toHaveTextContent(/sign-in in this browser has ended/)
  })

  it('says nothing of the kind to somebody who simply came to sign in', () => {
    renderWithMatrix(<LoginView />)
    expect(screen.queryByText(/sign-in in this browser has ended/)).not.toBeInTheDocument()
  })
})
