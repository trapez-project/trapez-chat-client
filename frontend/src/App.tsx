import type React from 'react'
import { MatrixProvider } from './context/MatrixContext'
import { useMatrix } from './hooks/useMatrix'
import LoginView from './views/LoginView'
import MainView from './views/MainView'
import NewVersionNotice from './components/NewVersionNotice'

/**
 * The sign-in form and the moment before it, with the new-version notice on top.
 *
 * The main view places the notice itself, after its skip link, which has to
 * stay the first thing Tab reaches there.
 */
function WithNotice({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex h-full flex-col">
      <NewVersionNotice />
      <div className="min-h-0 flex-1">{children}</div>
    </div>
  )
}

function AppInner() {
  const { loginState } = useMatrix()

  if (loginState === 'loading') {
    return (
      <WithNotice>
        <div className="flex h-full items-center justify-center bg-gray-900">
          <div className="text-gray-400 text-sm animate-pulse">Connecting…</div>
        </div>
      </WithNotice>
    )
  }

  if (loginState === 'logged_out') {
    return (
      <WithNotice>
        <LoginView />
      </WithNotice>
    )
  }

  return <MainView />
}

export default function App() {
  return (
    <MatrixProvider>
      <AppInner />
    </MatrixProvider>
  )
}
