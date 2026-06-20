import { MatrixProvider } from './context/MatrixContext'
import { useMatrix } from './hooks/useMatrix'
import LoginView from './views/LoginView'
import MainView from './views/MainView'

function AppInner() {
  const { loginState } = useMatrix()

  if (loginState === 'loading') {
    return (
      <div className="flex h-full items-center justify-center bg-gray-900">
        <div className="text-gray-400 text-sm animate-pulse">Connecting…</div>
      </div>
    )
  }

  if (loginState === 'logged_out') {
    return <LoginView />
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
