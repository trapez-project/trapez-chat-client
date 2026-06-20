import type { MatrixMessage } from '../types/matrix'
import { useMatrix } from '../hooks/useMatrix'
import AuthImg from './AuthImg'

function initials(name: string) {
  return name
    .split(/[\s_-]/)
    .map((p) => p[0])
    .join('')
    .toUpperCase()
    .slice(0, 2)
}

function formatTime(ts: number) {
  return new Date(ts).toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })
}

interface Props {
  message: MatrixMessage
  isThread?: boolean
}

export default function MessageBubble({ message, isThread = false }: Props) {
  const { openThread, messages } = useMatrix()

  // For thread replies shown in the main channel, look up the root message for context
  const rootMsg = !isThread && message.threadRootEventId
    ? messages.find((m) => m.eventId === message.threadRootEventId)
    : undefined

  const isChannelThreadReply = !isThread && !!message.threadRootEventId

  return (
    <div className="group flex gap-3 px-4 py-1.5 hover:bg-gray-50 rounded-lg">
      {/* Avatar — initials as fallback, AuthImg overlays once blob loads */}
      <div className="relative mt-0.5 flex h-9 w-9 flex-shrink-0 items-center justify-center overflow-hidden rounded-full bg-purple-600 text-xs font-bold text-white">
        {initials(message.senderDisplayName)}
        {message.senderAvatarUrl && (
          <div className="absolute inset-0">
            <AuthImg mxcUrl={message.senderAvatarUrl} size={64} className="h-full w-full object-cover" alt={message.senderDisplayName} />
          </div>
        )}
      </div>

      {/* Content — grey left border sits right of the avatar for thread replies */}
      <div className={`min-w-0 flex-1 ${isChannelThreadReply ? 'border-l-2 border-gray-400 pl-2' : ''}`}>
        {/* Thread context header (Mattermost-style) */}
        {isChannelThreadReply && (
          <button
            onClick={() => openThread(message.threadRootEventId!)}
            className="mb-1 flex w-full items-center gap-1.5 text-left"
          >
            <svg className="h-3 w-3 flex-shrink-0 text-gray-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M3 10h10a8 8 0 018 8v2M3 10l6 6m-6-6l6-6" />
            </svg>
            <span className="truncate text-xs text-gray-400">
              {rootMsg ? (
                <>
                  <span className="font-medium text-gray-500">{rootMsg.senderDisplayName}</span>
                  {': '}
                  <span className="italic">
                    {rootMsg.body.length > 60 ? `${rootMsg.body.slice(0, 60)}…` : rootMsg.body}
                  </span>
                </>
              ) : (
                <span className="italic">thread reply</span>
              )}
            </span>
          </button>
        )}

        <div className="flex items-baseline gap-2">
          <span className="text-sm font-semibold text-gray-900">
            {message.senderDisplayName}
          </span>
          <span className="text-xs text-gray-400">{formatTime(message.timestamp)}</span>
        </div>
        <p className="text-sm text-gray-800 break-words whitespace-pre-wrap">{message.body}</p>

        {/* Thread reply count — only on root messages in the main timeline */}
        {!isThread && !isChannelThreadReply && message.replyCount > 0 && (
          <button
            onClick={() => openThread(message.eventId)}
            className="mt-1 flex items-center gap-1 text-xs font-medium text-purple-600 hover:text-purple-500 hover:underline"
          >
            <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}>
              <path strokeLinecap="round" strokeLinejoin="round" d="M7 8h10M7 12h6m-6 4h10M5 20l-2 2V6a2 2 0 012-2h14a2 2 0 012 2v10a2 2 0 01-2 2H7l-2 2z" />
            </svg>
            {message.replyCount} {message.replyCount === 1 ? 'reply' : 'replies'}
          </button>
        )}
      </div>

      {/* Hover actions — only on root messages (not on thread replies shown in channel) */}
      {!isThread && !isChannelThreadReply && (
        <div className="hidden group-hover:flex items-center gap-1 flex-shrink-0">
          <button
            onClick={() => openThread(message.eventId)}
            title="Reply in thread"
            className="rounded p-1 text-gray-400 hover:bg-gray-200 hover:text-gray-700 text-xs"
          >
            ↩ Thread
          </button>
        </div>
      )}
    </div>
  )
}
