/**
 * Rendering a component that reaches for the Matrix context.
 *
 * Components that take everything as props — `MessageInput` is the example —
 * need none of this, and that is still the better shape. But most of the
 * client reads the context directly, and without a shared way to stand one up,
 * every test file invents its own half-filled stub. Four of those drift apart
 * within a week.
 *
 * So: one fake context, every function a spy, every value overridable.
 *
 *     const { matrix, user } = renderWithMatrix(<WorkspaceSidebar />, {
 *       spaces: [aRoom({ name: 'Engineering', isSpace: true })],
 *     })
 *     await user.click(screen.getByTitle('Engineering'))
 *     expect(matrix.selectSpace).toHaveBeenCalledWith('!engineering:example.org')
 *
 * The fake is typed as the real context value, so when the interface gains a
 * method, this file stops compiling until somebody decides what the fake
 * should do about it. That is the point: a stub that silently returns
 * `undefined` for a new method fails inside the component, far from the cause.
 */
import { render } from '@testing-library/react'
import type { RenderOptions, RenderResult } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { UserEvent } from '@testing-library/user-event'
import type { ReactElement, ReactNode } from 'react'
import { i18n } from '@lingui/core'
import { I18nProvider } from '@lingui/react'
import { vi } from 'vitest'
import { Ctx } from '../context/matrixContextValue'
import type { MatrixContextValue } from '../context/matrixContextValue'
import type { MatrixMessage, MatrixRoom } from '../types/matrix'
import { DEFAULT_DISPLAY } from '../a11y/display'

/** A room, with everything you did not care about filled in. */
export function aRoom(overrides: Partial<MatrixRoom> = {}): MatrixRoom {
  const name = overrides.name ?? 'general'
  return {
    roomId: `!${name.toLowerCase().replace(/\s+/g, '-')}:example.org`,
    name,
    isSpace: false,
    memberCount: 2,
    ...overrides,
  }
}

/** A message, likewise. */
export function aMessage(overrides: Partial<MatrixMessage> = {}): MatrixMessage {
  return {
    eventId: `$event-${Math.random().toString(36).slice(2, 10)}`,
    roomId: '!general:example.org',
    sender: '@alice:example.org',
    senderDisplayName: 'Alice',
    body: 'hello there',
    msgtype: 'm.text',
    timestamp: 1_700_000_000_000,
    replyCount: 0,
    ...overrides,
  }
}

/**
 * Every value of the context, with spies for the actions.
 *
 * The defaults describe a signed-in person in a client with nothing in it:
 * no rooms, no messages, no invitations. A test says what it needs on top of
 * that, and nothing else — so what a test passes in is exactly what it is
 * about.
 */
export function fakeMatrix(overrides: Partial<MatrixContextValue> = {}): MatrixContextValue {
  return {
    loginState: 'logged_in',
    synced: true,
    currentUserId: '@alice:example.org',
    rooms: [],
    dmRooms: [],
    spaces: [],
    currentRoomId: null,
    selectedSpaceId: null,
    messages: [],
    threadEventId: null,
    threadMessages: [],
    reactions: {},
    replyTargets: {},
    pinnedEventIds: [],
    // The defaults describe an ordinary room: you may delete what you wrote
    // and you may not change what is pinned. A test about a moderator says so.
    canPinMessages: false,
    canDeleteMessage: vi.fn((senderId: string) => senderId === '@alice:example.org'),
    presence: {},
    federatedInvites: [],
    displayName: 'Alice',
    avatarUrl: null,

    login: vi.fn().mockResolvedValue(undefined),
    register: vi.fn().mockResolvedValue(undefined),
    keepKeys: vi.fn(async () => 'nothing-to-keep' as const),
    logout: vi.fn(),
    selectRoom: vi.fn(),
    selectSpace: vi.fn(),
    sendMessage: vi.fn().mockResolvedValue(undefined),
    sendEmote: vi.fn().mockResolvedValue(undefined),
    sendFile: vi.fn().mockResolvedValue(undefined),
    sendEdit: vi.fn().mockResolvedValue(undefined),
    sendReply: vi.fn().mockResolvedValue(undefined),
    toggleReaction: vi.fn().mockResolvedValue(undefined),
    startPoll: vi.fn().mockResolvedValue(undefined),
    votePoll: vi.fn().mockResolvedValue(undefined),
    endPoll: vi.fn().mockResolvedValue(undefined),
    deleteMessage: vi.fn().mockResolvedValue(undefined),
    togglePinned: vi.fn().mockResolvedValue(undefined),
    eventSource: vi.fn().mockReturnValue(null),
    revealMessage: vi.fn().mockResolvedValue('channel'),
    jumpRequest: null,
    openThread: vi.fn(),
    closeThread: vi.fn(),
    createDm: vi.fn().mockResolvedValue(undefined),
    openSelfRoom: vi.fn().mockResolvedValue(undefined),
    createGroupDm: vi.fn().mockResolvedValue(undefined),
    addUserToGroupDm: vi.fn().mockResolvedValue(undefined),
    convertGroupDmToChannel: vi.fn().mockResolvedValue(undefined),
    createChannel: vi.fn().mockResolvedValue(null),
    listChannel: vi.fn().mockResolvedValue('listed'),
    listOrClose: vi.fn().mockResolvedValue({ listing: 'listed', isPublic: true }),
    fetchPublicRooms: vi.fn().mockResolvedValue([]),
    joinChannel: vi.fn().mockResolvedValue(undefined),
    setTopic: vi.fn().mockResolvedValue(undefined),
    leaveRoom: vi.fn().mockResolvedValue(undefined),
    inviteToRoom: vi.fn().mockResolvedValue(undefined),
    roomHistoryOptions: vi.fn().mockResolvedValue(null),
    acceptInvite: vi.fn().mockResolvedValue(undefined),
    declineInvite: vi.fn().mockResolvedValue(undefined),
    getRoomMembers: vi.fn().mockReturnValue([]),
    updateProfile: vi.fn().mockResolvedValue(undefined),
    // A plain https URL, so a component that puts it in an `src` behaves as it
    // would against a real homeserver.
    mxcToHttp: vi.fn((mxcUrl: string) =>
      `https://matrix.example.org/_matrix/media/${mxcUrl.replace('mxc://', '')}`),
    fetchUrlPreview: vi.fn().mockResolvedValue(null),

    // History: a room with nothing before what is on screen, which is the
    // case a test that is not about pagination wants.
    canLoadOlder: false,
    loadingOlder: false,
    loadOlder: vi.fn().mockResolvedValue(true),
    loadToStart: vi.fn().mockResolvedValue(true),
    listFiles: vi.fn(() => ({ files: [], unreadable: 0 })),
    loadOlderFiles: vi.fn().mockResolvedValue(true),

    // Read state: nothing read yet, and both privacy switches left to the
    // person — the shape `config.json` has out of the box.
    visitMarker: null,
    markRoomRead: vi.fn(),
    unreadCountFor: vi.fn().mockReturnValue(0),
    readReceiptsSetting: {
      enabled: false,
      changeable: true,
      shown: true,
      set: vi.fn(),
    },
    presenceSetting: {
      enabled: true,
      changeable: true,
      shown: true,
      set: vi.fn(),
    },
    // The look a new account has: no low-vision mode, the browser's own size.
    display: DEFAULT_DISPLAY,
    setDisplay: vi.fn(),
    deviceMoreContrast: false,
    language: 'en',
    languageChoice: 'device',
    setLanguage: vi.fn(),
    previewDomains: [],
    addPreviewDomain: vi.fn(async () => {}),
    removePreviewDomain: vi.fn(async () => {}),
    canSchedule: false,
    scheduled: [],
    scheduleMessage: vi.fn(async () => {}),
    scheduleReminder: vi.fn(async () => {}),
    cancelScheduled: vi.fn(async () => {}),
    sendScheduledNow: vi.fn(async () => {}),
    exportHistory: vi.fn().mockResolvedValue({
      fileName: 'trapez-general-2026-12-27.html',
      content: '<!DOCTYPE html>',
      mimeType: 'text/html;charset=utf-8',
      complete: true,
      messages: 2,
    }),
    searchMessages: vi.fn().mockResolvedValue({
      hits: [],
      count: 0,
      source: 'server',
      unsearchableRoomIds: [],
    }),

    typingUserIds: [],
    setTyping: vi.fn(),

    // Nobody has been asked anything yet, which is what a first visit looks
    // like — and a test that wants the prompt answered says so.
    notificationPermission: 'default',
    notificationMode: 'none',
    enableNotifications: vi.fn().mockResolvedValue('granted'),
    disableNotifications: vi.fn(),
    mutedRoomIds: [],
    setRoomMuted: vi.fn().mockResolvedValue(undefined),

    // No call running, which is the state almost every test is in.
    callRoomId: null,
    callParticipants: [],
    callStatus: 'idle',
    callJoining: false,
    callMuted: false,
    callAudioBlocked: false,
    callMicrophones: [],
    callMicrophoneId: null,
    callCameraOn: false,
    callCameras: [],
    callCameraId: null,
    callBlurAvailable: false,
    callBlurred: false,
    callBlurStarting: false,
    callBlurTooSlow: false,
    callSharingScreen: false,
    callEncryption: 'none',
    callProblem: null,
    roomCallPeople: 0,
    inRoomCall: false,
    cryptoProblem: null,
    sessionProblem: null,
    sessionEnded: false,
    connectionLost: false,
  recoveryState: 'not-set-up',
  setUpRecovery: vi.fn().mockResolvedValue({ key: 'EsTx' }),
  unlockRecovery: vi.fn().mockResolvedValue(null),
  verification: null,
  verificationProblem: null,
  startVerification: vi.fn().mockResolvedValue(undefined),
  acceptVerification: vi.fn().mockResolvedValue(undefined),
  confirmEmoji: vi.fn().mockResolvedValue(undefined),
  rejectEmoji: vi.fn(),
  dismissVerification: vi.fn(),
  incomingCall: undefined,
    joinCall: vi.fn().mockResolvedValue(undefined),
    switchCallTo: null,
    confirmSwitchCall: vi.fn().mockResolvedValue(undefined),
    cancelSwitchCall: vi.fn(),
    answerCall: vi.fn().mockResolvedValue(undefined),
    declineCall: vi.fn().mockResolvedValue(undefined),
    leaveCall: vi.fn().mockResolvedValue(undefined),
    dismissCallProblem: vi.fn(),
    toggleMute: vi.fn().mockResolvedValue(undefined),
    selectMicrophone: vi.fn().mockResolvedValue(undefined),
    toggleCamera: vi.fn().mockResolvedValue(undefined),
    selectCamera: vi.fn().mockResolvedValue(undefined),
    toggleBlur: vi.fn().mockResolvedValue(undefined),
    retryBlur: vi.fn(),
    toggleScreenShare: vi.fn().mockResolvedValue(undefined),
    attachCallVideo: vi.fn().mockReturnValue(() => {}),
    startCallAudio: vi.fn().mockResolvedValue(undefined),
    setCallAudioContainer: vi.fn(),

    ...overrides,
  }
}

export interface MatrixRenderResult extends RenderResult {
  /** The context the component saw. Its actions are spies. */
  matrix: MatrixContextValue
  user: UserEvent
}

/** Render `ui` inside a fake Matrix context. */
/** The translations, in English: see `src/test/i18n.ts`. */
export function WithI18n({ children }: { children: ReactNode }) {
  return <I18nProvider i18n={i18n}>{children}</I18nProvider>
}

export function renderWithMatrix(
  ui: ReactElement,
  overrides: Partial<MatrixContextValue> = {},
  options?: Omit<RenderOptions, 'wrapper'>,
): MatrixRenderResult {
  const matrix = fakeMatrix(overrides)
  // As a wrapper rather than part of the tree, so that it stays in place when
  // a test rerenders with a provider of its own.
  const result = render(<Ctx.Provider value={matrix}>{ui}</Ctx.Provider>, { ...options, wrapper: WithI18n })
  return { ...result, matrix, user: userEvent.setup() }
}
