import { useMatrix } from '../hooks/useMatrix'

const WORKSPACE_COLORS = [
  'bg-purple-600',
  'bg-blue-600',
  'bg-green-600',
  'bg-orange-500',
  'bg-pink-600',
  'bg-teal-600',
]

export default function WorkspaceSidebar() {
  const { spaces, selectedSpaceId, selectSpace, currentUserId, logout } = useMatrix()

  const userInitial = currentUserId?.split(':')[0].replace('@', '').slice(0, 1).toUpperCase() ?? '?'

  return (
    <nav className="flex h-full w-16 flex-col items-center gap-2 bg-gray-900 py-3 sidebar-scroll overflow-y-auto flex-shrink-0">
      {/* "All channels" home */}
      <button
        onClick={() => selectSpace(null)}
        title="All channels"
        className={`flex h-10 w-10 items-center justify-center rounded-xl text-lg font-bold transition-all ${
          selectedSpaceId === null
            ? 'bg-white text-gray-900 rounded-2xl'
            : 'bg-gray-700 text-white hover:bg-gray-600 hover:rounded-2xl'
        }`}
      >
        ☁
      </button>

      <div className="my-1 h-px w-8 bg-gray-700" />

      {/* Space list */}
      {spaces.map((space, i) => (
        <button
          key={space.roomId}
          onClick={() => selectSpace(space.roomId)}
          title={space.name}
          className={`group relative flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-xl text-sm font-bold text-white transition-all ${
            WORKSPACE_COLORS[i % WORKSPACE_COLORS.length]
          } ${
            selectedSpaceId === space.roomId
              ? 'rounded-2xl ring-2 ring-white ring-offset-2 ring-offset-gray-900'
              : 'hover:rounded-2xl'
          }`}
        >
          {space.name.slice(0, 2).toUpperCase()}
          <span className="pointer-events-none absolute left-14 z-50 hidden whitespace-nowrap rounded-md bg-black px-2 py-1 text-xs text-white group-hover:block">
            {space.name}
          </span>
        </button>
      ))}

      {/* Add space placeholder */}
      <button
        title="Add workspace (coming soon)"
        className="flex h-10 w-10 items-center justify-center rounded-xl bg-gray-700 text-xl text-gray-400 hover:bg-gray-600 hover:text-white hover:rounded-2xl transition-all"
      >
        +
      </button>

      {/* Spacer */}
      <div className="flex-1" />

      {/* User avatar / logout */}
      <button
        onClick={logout}
        title={`Signed in as ${currentUserId ?? ''} — click to sign out`}
        className="flex h-10 w-10 items-center justify-center rounded-xl bg-purple-600 text-sm font-bold text-white hover:bg-red-600 transition-colors"
      >
        {userInitial}
      </button>
    </nav>
  )
}
