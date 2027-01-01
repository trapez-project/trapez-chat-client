import { createContext } from 'react'
import type { NotificationPermissionState } from '../hooks/useNotifications'
import type { PrivacySwitch } from '../hooks/useReadState'
import type { DisplaySettings } from '../a11y/display'
import type { Language, LanguageChoice } from '../i18n/language'
import type { ExportHistory } from '../hooks/useHistoryExport'
import type { ScheduledMessage } from '../matrix/scheduled'
import type { ChannelFiles } from '../matrix/channelFiles'
import type { OutgoingPreview, ReactionGroup } from '../matrix/messages'
import type { ReadMarker } from '../matrix/timeline'
import type { EventSource } from '../matrix/eventSource'
import type { CryptoProblem } from '../matrix/crypto'
import type { SessionWorkerProblem } from '../matrix/sessionWorker'
import type { VerificationProblem, VerificationView } from '../matrix/verification'
import type { RecoveryProblem, RecoverySetUp, RecoveryState } from '../matrix/recovery'
import type { CallEncryption, CallParticipant, CallProblem, IncomingCall } from '../matrix/rtc'
import type { CallStatus, DeviceChoice, VideoSource } from '../matrix/callMedia'
import type { ThumbnailMethod } from '../matrix/media'
import type { KeysAtSignOut } from '../matrix/signOutKeys'
import type {
  CreatedChannel,
  DirectoryListing,
  ListedOrClosed,
  FederatedInvite,
  HistoryChoice,
  HistoryOptions,
  LoginState,
  MatrixMessage,
  MatrixRoom,
  NotificationMode,
  PresenceStatus,
  PublicRoom,
  RoomMember,
  SearchOutcome,
  SearchQuery,
  UrlPreviewResult,
} from '../types/matrix'

/**
 * What the provider hands down, and the context it travels through.
 *
 * Kept apart from the provider itself for one practical reason: a module
 * that exports anything other than components cannot be hot-reloaded with
 * its state intact. Vite has no way to know who else is holding the exported
 * value, so it reloads the whole page — and editing the provider then costs
 * the session you were in the middle of. One file of components, one file of
 * everything else.
 */
export interface MatrixContextValue {
  loginState: LoginState
  /** Whether the first sync has come back, so the list of rooms is complete. */
  synced: boolean
  currentUserId: string | null
  rooms: MatrixRoom[]
  dmRooms: MatrixRoom[]
  spaces: MatrixRoom[]
  currentRoomId: string | null
  selectedSpaceId: string | null
  messages: MatrixMessage[]
  threadEventId: string | null
  threadMessages: MatrixMessage[]
  /** The reactions on each message of the open room, by message id. */
  reactions: Record<string, ReactionGroup[]>
  /** Which message each reply answers: reply id → the message it quotes. */
  replyTargets: Record<string, string>
  /** What the open room has pinned, in the order it was pinned. */
  pinnedEventIds: string[]
  login: (homeserver: string, user: string, password: string) => Promise<void>
  register: (homeserver: string, user: string, password: string) => Promise<void>
  /**
   * Makes sure the key backup holds this device's keys before signing out,
   * and says whether it does. See `matrix/signOutKeys.ts`.
   */
  keepKeys: () => Promise<KeysAtSignOut>
  logout: () => void
  selectRoom: (roomId: string | null) => void
  selectSpace: (spaceId: string | null) => void
  sendMessage: (
    body: string,
    threadRootId?: string,
    alsoInChannel?: boolean,
    preview?: OutgoingPreview,
  ) => Promise<void>
  /** Like `sendMessage`, said as something the sender does (`m.emote`). */
  sendEmote: (body: string, threadRootId?: string, alsoInChannel?: boolean) => Promise<void>
  sendFile: (file: File, threadRootId?: string, alsoInChannel?: boolean) => Promise<void>
  openThread: (eventId: string) => void
  closeThread: () => void
  createDm: (userInput: string) => Promise<void>
  /** Opens the conversation with nobody but oneself, making it the first time. */
  openSelfRoom: () => Promise<void>
  createChannel: (
    name: string,
    topic: string | undefined,
    isPublic: boolean,
    federate: boolean,
    encrypted: boolean,
  ) => Promise<CreatedChannel | null>
  /** Asks for a channel to be listed in Browse Channels for everybody. */
  listChannel: (roomId: string) => Promise<DirectoryListing>
  /**
   * Asks again to list a channel just created, whose listing failed. Makes it
   * invite-only if the server refuses, as creating it would have.
   */
  listOrClose: (roomId: string) => Promise<ListedOrClosed>
  fetchPublicRooms: () => Promise<PublicRoom[]>
  /** By room ID or by address (`#general:example.org`). */
  joinChannel: (roomIdOrAddress: string) => Promise<void>
  /** Changes a channel's topic; the server refuses it without the right to. */
  setTopic: (roomId: string, topic: string) => Promise<void>
  presence: Record<string, PresenceStatus>
  federatedInvites: FederatedInvite[]
  acceptInvite: (roomId: string) => Promise<void>
  declineInvite: (roomId: string) => Promise<void>
  inviteToRoom: (
    roomId: string,
    userInput: string,
    /** How much of the channel's past the newcomer is given; unchanged if absent. */
    history?: HistoryChoice,
  ) => Promise<void>
  /** What the invitation screen needs in order to ask about the past well. */
  roomHistoryOptions: (roomId: string) => Promise<HistoryOptions | null>
  getRoomMembers: (roomId: string) => RoomMember[]
  createGroupDm: (userInputs: string[]) => Promise<void>
  addUserToGroupDm: (roomId: string, userInput: string) => Promise<void>
  convertGroupDmToChannel: (roomId: string, name: string) => Promise<void>
  displayName: string | null
  avatarUrl: string | null
  updateProfile: (newDisplayName: string, avatarFile?: File) => Promise<void>
  /**
   * A file's address, or a smaller copy's when both sizes are given:
   * cropped to fill the box by default, as avatars want, or `scale`d to fit
   * it whole, as a picture in a message wants. See `matrix/media.ts`.
   */
  mxcToHttp: (mxcUrl: string, width?: number, height?: number, method?: ThumbnailMethod) => string | null
  fetchUrlPreview: (url: string) => Promise<UrlPreviewResult | null>
  sendEdit: (roomId: string, eventId: string, newBody: string) => Promise<void>
  /** Answers a message inline in the channel. Not a thread; see `openThread`. */
  sendReply: (body: string, replyToEventId: string) => Promise<void>
  /** Adds your reaction to a message, or takes it back. */
  toggleReaction: (eventId: string, key: string) => Promise<void>
  /** Starts a poll in the open room, with one answer to choose. */
  /** Starts a poll in the open room, or in a thread of it. */
  startPoll: (
    question: string,
    answers: string[],
    disclosed: boolean,
    threadRootId?: string,
    alsoInChannel?: boolean,
  ) => Promise<void>
  /** Votes in a poll in the open room; an empty list takes the vote back. */
  votePoll: (pollId: string, answers: string[]) => Promise<void>
  /** Ends a poll in the open room, with the result in words for other clients. */
  endPoll: (pollId: string, text: string) => Promise<void>
  /** Deletes a message, by redacting it. */
  deleteMessage: (roomId: string, eventId: string) => Promise<void>
  /** Pins a message in the open room, or unpins it. */
  togglePinned: (eventId: string) => Promise<void>
  /** A message as raw JSON, file keys left out; `null` if it is not loaded. */
  eventSource: (roomId: string, eventId: string) => EventSource | null
  /**
   * Brings a message of the open room into what is loaded, fetching older
   * history if it has to, and opens its thread if it is a thread reply.
   * `missing`: the server will not show it to this person, or the whole
   * history does not hold it. `far`: it is further back than one go fetches.
   */
  revealMessage: (roomId: string, eventId: string) => Promise<'channel' | 'thread' | 'missing' | 'far'>
  /** The message `revealMessage` last brought into the channel, for the conversation to scroll to. */
  jumpRequest: { eventId: string } | null
  /** Whether the room would accept your deleting a message this person wrote. */
  canDeleteMessage: (senderId: string) => boolean
  /** Whether the room would accept your changing what is pinned. */
  canPinMessages: boolean
  leaveRoom: (roomId: string) => Promise<void>

  /** Is there history before what is on screen? */
  canLoadOlder: boolean
  /** Is a page of history on its way? */
  loadingOlder: boolean
  /** Fetch the page before what is on screen. */
  loadOlder: () => Promise<boolean>
  /** Fetch back to the first message in the room. */
  loadToStart: () => Promise<boolean>
  /** The files among these messages of the open conversation, and in their threads. */
  listFiles: (channel: readonly MatrixMessage[]) => ChannelFiles
  /** Fetch older history until it holds another file, the start, or a stretch without. */
  loadOlderFiles: () => Promise<boolean>

  /** How far the person had read when they opened this room. */
  visitMarker: ReadMarker | null
  /** Everything on screen has been read. */
  markRoomRead: (roomId: string, messages: MatrixMessage[]) => void
  /** How many messages are unread in a room. */
  unreadCountFor: (roomId: string) => number
  /** Whether this client sends `m.read`, and who decides. */
  readReceiptsSetting: PrivacySwitch
  /**
   * Whether this client publishes presence, and who decides.
   *
   * Named apart from `presence`, which is the other people's status this
   * client has been told about. One is what we say, the other is what we
   * hear, and a single name for both is how they would come to be confused.
   */
  presenceSetting: PrivacySwitch
  /**
   * Contrast, the size of the controls and the size of the text, kept in the
   * account so that every device signed in to it looks the same.
   */
  display: DisplaySettings
  setDisplay: (change: Partial<DisplaySettings>) => void
  /** Whether this device asks for more contrast; see `useDisplaySettings`. */
  deviceMoreContrast: boolean
  /** The language Trapez speaks right now; see `useLanguage`. */
  language: Language
  /** What the language menu shows: the person's choice, else the administrator's default. */
  languageChoice: LanguageChoice
  /** Chooses a language, kept in the account like the display settings. */
  setLanguage: (choice: LanguageChoice) => void
  /** Loads a conversation back to its start and writes it out as a file. */
  exportHistory: ExportHistory
  /**
   * The person's own domains whose link previews load in an encrypted room
   * without asking, kept in the account. See `matrix/previewDomains.ts`.
   */
  previewDomains: string[]
  addPreviewDomain: (domain: string) => Promise<void>
  removePreviewDomain: (domain: string) => Promise<void>

  /**
   * Messages held by the server and sent later. See `matrix/scheduled.ts`
   * and `hooks/useScheduledMessages.ts`.
   */
  canSchedule: boolean
  scheduled: ScheduledMessage[]
  scheduleMessage: (roomId: string, body: string, sendAt: number, preview?: OutgoingPreview) => Promise<void>
  /** Sends a reminder of a message to the note to self, later. See `matrix/reminders.ts`. */
  scheduleReminder: (message: MatrixMessage, sendAt: number) => Promise<void>
  cancelScheduled: (delayId: string) => Promise<void>
  sendScheduledNow: (delayId: string) => Promise<void>
  /** Finds messages, through the homeserver. */
  searchMessages: (query: SearchQuery) => Promise<SearchOutcome>

  /** Who is typing in the open room, excluding you. */
  typingUserIds: string[]
  /** Say that you are typing in the open room, or have stopped. */
  setTyping: (typing: boolean) => void

  /** What the browser has been asked, and answered, about notifications. */
  notificationPermission: NotificationPermissionState
  /** What the user asked to be told about. */
  notificationMode: NotificationMode
  /** Asks the browser's permission. Only ever call this from a user action. */
  enableNotifications: (mode?: 'all' | 'mentions') => Promise<NotificationPermissionState>
  disableNotifications: () => void
  /** Rooms this account has muted, as push rules on the homeserver. */
  mutedRoomIds: string[]
  /** Rejects if the homeserver did not take the change, which is undone. */
  setRoomMuted: (roomId: string, muted: boolean) => Promise<void>

  /** The room whose call this device is in — not the room on screen. */
  callRoomId: string | null
  /** Everyone in that call, oldest join first. */
  callParticipants: CallParticipant[]
  /** How the connection to the media server is doing. */
  callStatus: CallStatus
  /** A join is under way. */
  callJoining: boolean
  /** This device's microphone is off. */
  callMuted: boolean
  /** The browser is holding the sound back until the person asks for it. */
  callAudioBlocked: boolean
  /** The microphones to choose between, once the browser will name them. */
  callMicrophones: readonly DeviceChoice[]
  callMicrophoneId: string | null
  callCameraOn: boolean
  callCameras: readonly DeviceChoice[]
  callCameraId: string | null
  /** This browser can blur the background of our camera. */
  callBlurAvailable: boolean
  /** Our camera is blurred, or will start blurred when it comes on. */
  callBlurred: boolean
  /** The blur is being set up: its files loading. */
  callBlurStarting: boolean
  /** This device was found too slow to blur, and the blur is not offered. */
  callBlurTooSlow: boolean
  callSharingScreen: boolean
  /** How far the call we are in is encrypted end to end. */
  callEncryption: CallEncryption
  /**
   * What went wrong with the call, as a code. `explainCallProblem` puts it in
   * words where it is shown, so the words follow the page's language.
   */
  callProblem: CallProblem | null
  /** How many people are in the open room's call. Zero means none. */
  roomCallPeople: number
  /** Whether this device is already in the open room's call. */
  inRoomCall: boolean
  /**
   * Why encryption did not start on this device, or null when it did.
   *
   * Read by the placeholder shown in place of a message this device cannot
   * decrypt: a reader is owed the actual reason, and "encryption never started
   * here" is a different problem from "this message was not for you".
   */
  cryptoProblem: CryptoProblem | null
  /**
   * Why this browser cannot hold a sign-in, when it cannot.
   *
   * Signing in is impossible in that state rather than merely degraded: the
   * token has nowhere to go that is not the page itself.
   */
  sessionProblem: SessionWorkerProblem | null
  /**
   * Whether the last session ended without anybody signing out: the server
   * refused its token, or the worker lost it. The sign-in form says so, so
   * that nobody wonders what they did.
   */
  sessionEnded: boolean
  /**
   * Whether the server has stopped answering this session for long enough
   * that what is on the screen may no longer be current. See `useConnection`.
   */
  connectionLost: boolean
  /** Whether this account has a recovery key, and whether this device can read it. */
  recoveryState: RecoveryState
  /**
   * Sets recovery up and returns the key to show once.
   *
   * The key is the only copy: it is not stored anywhere by us and cannot be
   * fetched again.
   */
  setUpRecovery: (password: string) => Promise<RecoverySetUp>
  /** Lets this device in with a recovery key; resolves to the problem, or null. */
  unlockRecovery: (typed: string) => Promise<RecoveryProblem | null>
  /** The verification being carried out right now, or null when there is none. */
  verification: VerificationView | null
  /** Why a verification could not be started. */
  verificationProblem: VerificationProblem | null
  /** Asks this account's other devices to verify this one. */
  startVerification: () => Promise<void>
  /** Says yes to a request that came in from another device. */
  acceptVerification: () => Promise<void>
  /** The seven pictures match on both screens. */
  confirmEmoji: () => Promise<void>
  /** They do not match — said out loud, because that is the one alarming case. */
  rejectEmoji: () => void
  /** Stops a verification, or clears away a finished one. */
  dismissVerification: () => void
  /** A call ringing on this device, waiting to be answered. */
  incomingCall: IncomingCall | undefined
  /**
   * Starts or joins the call there. In a call somewhere else already, it asks
   * first: `switchCallTo` is then set, and nothing else has happened yet.
   */
  joinCall: (roomId: string) => Promise<void>
  /** The room whose call is wanted while in another one, until answered. */
  switchCallTo: string | null
  /** Leaves the call this device is in, and joins the one wanted. */
  confirmSwitchCall: () => Promise<void>
  /** Stays in the call this device is in. */
  cancelSwitchCall: () => void
  /** Joins the call that is ringing, and stops the ringing. */
  answerCall: () => Promise<void>
  /** Says no to the call that is ringing, so the caller knows. */
  declineCall: () => Promise<void>
  leaveCall: () => Promise<void>
  /** Puts away the reason a call could not start, once it has been read. */
  dismissCallProblem: () => void
  toggleMute: () => Promise<void>
  selectMicrophone: (deviceId: string) => Promise<void>
  toggleCamera: () => Promise<void>
  selectCamera: (deviceId: string) => Promise<void>
  /** Blurs our camera's background, or stops; remembered on this device. */
  toggleBlur: () => Promise<void>
  /** Takes back "too slow" on this device, so the blur is offered again. */
  retryBlur: () => void
  toggleScreenShare: () => Promise<void>
  /** Draws somebody's camera into this element; the result takes it away. */
  attachCallVideo: (identity: string, source: VideoSource, element: HTMLVideoElement) => () => void
  /** Lets sound through after the browser blocked it. Needs a user action. */
  startCallAudio: () => Promise<void>
  /** Where the other people's audio elements are put. */
  setCallAudioContainer: (container: HTMLElement | null) => void
}

export const Ctx = createContext<MatrixContextValue | null>(null)
