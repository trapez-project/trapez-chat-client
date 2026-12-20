import { useEffect, useState } from 'react'
import { useMatrix } from '../hooks/useMatrix'
import WorkspaceSidebar from '../components/WorkspaceSidebar'
import ChannelSidebar from '../components/ChannelSidebar'
import ChannelToolbar from '../components/ChannelToolbar'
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
      {/*
        The first thing Tab reaches, and invisible until it is reached.
        Without it, getting from the top of the page to the conversation means
        passing every workspace, every channel and every conversation in the
        sidebar — on a busy account, dozens of presses, on every page load.
        WCAG 2.4.1.

        `focus:fixed` rather than `focus:static`: a skip link that joins the
        layout when it is focused pushes the three columns sideways, which is
        a worse surprise than the one it is fixing.
      */}
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-9999 focus:rounded-md focus:bg-purple-600 focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to the conversation
      </a>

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
      <div className={`shrink-0 flex-col w-full sm:w-60 ${mobileShowChat ? 'hidden sm:flex' : 'flex'}`}>
        <ChannelToolbar />
        {/* The sidebar below is `h-full`, so it needs a box of its own to be
            the height of: `min-h-0` lets this column shrink instead of
            pushing the toolbar off the top. */}
        <div className="min-h-0 flex-1">
          <ChannelSidebar
            onRoomSelect={() => setMobileShowChat(true)}
            onOpenWorkspace={() => setShowWorkspaceDrawer(true)}
          />
        </div>
      </div>

      {/* Chat + Thread — full-screen on mobile when chat is active */}
      <div className={`flex-1 overflow-hidden relative ${mobileShowChat ? 'flex' : 'hidden sm:flex'}`}>
        {/*
          The `main` landmark, and the target of the skip link. It wraps the
          conversation and not the thread panel beside it: the thread is a
          complementary region of its own, and nesting it here would make the
          two indistinguishable in a landmark list.

          `tabIndex={-1}` so that following the skip link actually moves the
          focus. Without it the browser scrolls to the element and leaves the
          focus at the top of the document, so the next Tab goes back to the
          workspace rail — which is the failure mode that makes people think
          skip links do not work.
        */}
        <main
          id="main-content"
          tabIndex={-1}
          className="flex min-w-0 flex-1 overflow-hidden focus:outline-hidden"
        >
          <ChatArea onMobileBack={() => setMobileShowChat(false)} />
        </main>
        {threadEventId && <ThreadSidebar />}
      </div>
    </div>
  )
}
