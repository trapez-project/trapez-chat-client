import { useEffect, useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'
import WorkspaceSidebar from '../components/WorkspaceSidebar'
import ChannelSidebar from '../components/ChannelSidebar'
import ChatArea from '../components/ChatArea'
import ThreadSidebar from '../components/ThreadSidebar'

export default function MainView() {
  const { threadEventId, currentRoomId } = useMatrix()
  const [mobileShowChat, setMobileShowChat] = useState(false)
  const [showWorkspaceDrawer, setShowWorkspaceDrawer] = useState(false)

  // Catch room selections that come through join/accept-invite (not direct sidebar taps)
  useEffect(() => {
    if (currentRoomId) setMobileShowChat(true)
  }, [currentRoomId])

  return (
    <div className="flex h-full w-full overflow-hidden bg-gray-900">
      {/* WorkspaceSidebar
          Desktop (lg+): always visible in the normal flex layout
          Mobile/tablet: hidden by default; slides in as a fixed drawer when open */}
      <div className={
        showWorkspaceDrawer
          ? 'fixed inset-y-0 left-0 z-50 flex lg:static lg:z-auto'
          : 'hidden lg:flex'
      }>
        <WorkspaceSidebar />
      </div>

      {/* Backdrop — closes the drawer when tapped, mobile only */}
      {showWorkspaceDrawer && (
        <div
          className="fixed inset-0 z-40 bg-black/60 lg:hidden"
          onClick={() => setShowWorkspaceDrawer(false)}
        />
      )}

      {/* ChannelSidebar — full-width on mobile unless chat is active */}
      <div className={`flex-shrink-0 flex-col w-full sm:w-60 ${mobileShowChat ? 'hidden sm:flex' : 'flex'}`}>
        <ChannelSidebar
          onRoomSelect={() => setMobileShowChat(true)}
          onOpenWorkspace={() => setShowWorkspaceDrawer(true)}
        />
      </div>

      {/* Chat + Thread — full-screen on mobile when chat is active */}
      <div className={`flex-1 overflow-hidden relative ${mobileShowChat ? 'flex' : 'hidden sm:flex'}`}>
        <ChatArea onMobileBack={() => setMobileShowChat(false)} />
        {threadEventId && <ThreadSidebar />}
      </div>
    </div>
  )
}
