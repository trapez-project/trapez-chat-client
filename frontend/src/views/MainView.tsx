import { useState } from 'react'
import { Trans } from '@lingui/react/macro'
import { useMatrix } from '../hooks/useMatrix'
import { useCompactScreen } from '../hooks/useCompactScreen'
import WorkspaceSidebar from '../components/WorkspaceSidebar'
import ChannelSidebar from '../components/ChannelSidebar'
import ChatArea from '../components/ChatArea'
import ThreadSidebar from '../components/ThreadSidebar'
import CallBar from '../components/call/CallBar'
import NewVersionNotice from '../components/NewVersionNotice'
import ConnectionNotice from '../components/ConnectionNotice'
import PermalinkOpener from '../components/PermalinkOpener'
import CallInvite from '../components/call/CallInvite'
import SwitchCallDialog from '../components/call/SwitchCallDialog'
import ReadAloudProvider from '../a11y/ReadAloudProvider'
import PaletteProvider from '../palette/PaletteProvider'
import CommandPalette from '../components/CommandPalette'

export default function MainView() {
  const { threadEventId, currentRoomId, callRoomId } = useMatrix()
  const [mobileShowChat, setMobileShowChat] = useState(false)
  const [showWorkspaceDrawer, setShowWorkspaceDrawer] = useState(false)

  // A room opened some other way than a tap in the sidebar (joining,
  // accepting an invitation, a room already open at sign-in) shows the
  // conversation on a phone too. Followed while rendering, the way React
  // advises for state that tracks a value, rather than in an effect that
  // would draw the sidebar once more first. It starts at null so that a room
  // open from the start counts as a change.
  const [roomFollowed, setRoomFollowed] = useState<string | null>(null)
  if (currentRoomId !== roomFollowed) {
    setRoomFollowed(currentRoomId)
    if (currentRoomId) setMobileShowChat(true)
  }

  // On a phone a call takes the whole screen, and can be made small to read
  // the conversation. Every call starts big: followed while rendering, like
  // the room above, so a new call never inherits the last one's choice.
  const compactScreen = useCompactScreen()
  const [callView, setCallView] = useState<{ roomId: string | null; small: boolean }>({ roomId: null, small: false })
  if (callView.roomId !== callRoomId) setCallView({ roomId: callRoomId, small: false })
  // What the call covers is out of reach while it does: a screen reader or a
  // Tab must not wander into a conversation nobody can see.
  const callCovers = compactScreen && callRoomId !== null && !callView.small

  return (
    // One speech engine for the whole signed-in screen, so that a message read
    // on request and the messages read as they arrive share one queue.
    <ReadAloudProvider>
      {/* Around everything, because anything on screen may offer an action
          to quick access (Ctrl+K). */}
      <PaletteProvider>
      {/*
        A column, so that the call bar can stand above the three panels
        rather than inside one of them. A call outlives the channel it
        started in, and anything drawn inside the conversation would go
        away with it.
      */}
      <div className="flex h-full w-full flex-col overflow-hidden bg-gray-900">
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
          <Trans>Skip to the conversation</Trans>
        </a>

        {/*
          Below the skip link on purpose. The call bar carries buttons, and if
          it came first then every Tab from the top of a page with a call
          running would land on them before the way out of the sidebars.
        */}
        <CallInvite />
        <SwitchCallDialog />
        <div className="contents" inert={callCovers}>
          <ConnectionNotice />
          <NewVersionNotice />
          <PermalinkOpener />
        </div>
        <CallBar
          compact={compactScreen}
          minimized={callView.small}
          onMinimize={() => setCallView((view) => ({ ...view, small: true }))}
          onExpand={() => setCallView((view) => ({ ...view, small: false }))}
        />
        <div className="flex min-h-0 w-full flex-1 overflow-hidden" inert={callCovers}>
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
            {/* The sidebar below is `h-full`, so it needs a box of its own to be
                the height of: `min-h-0` lets this column shrink instead of
                running off the bottom of the screen. */}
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
      </div>
        <CommandPalette />
      </PaletteProvider>
    </ReadAloudProvider>
  )
}
