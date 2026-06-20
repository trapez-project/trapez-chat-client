import { useMatrix } from '../hooks/useMatrix'
import WorkspaceSidebar from '../components/WorkspaceSidebar'
import ChannelSidebar from '../components/ChannelSidebar'
import ChatArea from '../components/ChatArea'
import ThreadSidebar from '../components/ThreadSidebar'

export default function MainView() {
  const { threadEventId } = useMatrix()

  return (
    <div className="flex h-full w-full overflow-hidden bg-gray-900">
      {/* Column 1 – Workspaces */}
      <WorkspaceSidebar />

      {/* Column 2 – Channels */}
      <ChannelSidebar />

      {/* Column 3 – Chat + optional Thread */}
      <div className="flex flex-1 overflow-hidden">
        <ChatArea />
        {threadEventId && <ThreadSidebar />}
      </div>
    </div>
  )
}
