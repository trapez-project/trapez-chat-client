// @vitest-environment jsdom
import { renderHook } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ReactNode } from 'react'
import { Ctx, type MatrixContextValue } from '../context/matrixContextValue'
import { aRoom, fakeMatrix, WithI18n } from '../test/matrix'
import { activateLanguage } from '../i18n/activate'
import { channelAddress, useSlashCommands } from './useSlashCommands'

const ROOM = '!general:example.org'

function setup(overrides: Partial<MatrixContextValue> = {}, thread?: Parameters<typeof useSlashCommands>[0]) {
  const matrix = fakeMatrix({ currentRoomId: ROOM, ...overrides })
  const wrapper = ({ children }: { children: ReactNode }) => (
    <WithI18n><Ctx.Provider value={matrix}>{children}</Ctx.Provider></WithI18n>
  )
  const { result } = renderHook(() => useSlashCommands(thread), { wrapper })
  return { run: result.current, matrix }
}

/** What the server says when it refuses: a Matrix error code. */
function refusal(errcode: string) {
  return Object.assign(new Error(errcode), { errcode, httpStatus: 403 })
}

describe('channelAddress', () => {
  it('puts a bare name on this person’s own server', () => {
    expect(channelAddress('general', '@alice:example.org')).toBe('#general:example.org')
    expect(channelAddress('#general', '@alice:example.org')).toBe('#general:example.org')
  })

  it('takes an address with a server as it is, adding the # it lacks', () => {
    expect(channelAddress('#ops:partner.example', '@alice:example.org')).toBe('#ops:partner.example')
    expect(channelAddress('ops:partner.example', '@alice:example.org')).toBe('#ops:partner.example')
  })

  it('takes a room ID as it is', () => {
    expect(channelAddress('!abc:example.org', '@alice:example.org')).toBe('!abc:example.org')
  })

  it('keeps a server’s port', () => {
    expect(channelAddress('general', '@alice:chat.example.org:8448')).toBe('#general:chat.example.org:8448')
  })
})

describe('useSlashCommands', () => {
  afterEach(async () => { await activateLanguage('en') })

  it('sends /me as an emote, into the thread it was typed in', async () => {
    const { run, matrix } = setup({}, { threadRootId: '$root', alsoInChannel: false })
    expect(await run('me', 'waves')).toEqual({ ok: true, say: null })
    expect(matrix.sendEmote).toHaveBeenCalledWith('waves', '$root', false)
  })

  it('does not call, invite or ask anybody in the note to oneself', async () => {
    const openInvite = vi.fn()
    const openPoll = vi.fn()
    const { run, matrix } = setup(
      { dmRooms: [aRoom({ roomId: ROOM, name: 'Note to self', isSelf: true })] },
      { openInvite, openPoll },
    )
    for (const [name, args] of [['call', ''], ['invite', 'bob'], ['poll', 'Lunch?']] as const) {
      expect(await run(name, args)).toEqual({ ok: false, say: 'This works in a conversation with others. Here there is only you.' })
    }
    expect(matrix.joinCall).not.toHaveBeenCalled()
    expect(openInvite).not.toHaveBeenCalled()
    expect(openPoll).not.toHaveBeenCalled()
  })

  it('sends /shrug as a message with the shrug at the end', async () => {
    const { run, matrix } = setup()
    await run('shrug', 'no idea')
    expect(matrix.sendMessage).toHaveBeenCalledWith('no idea ¯\\\\\\_(ツ)\\_/¯', undefined, undefined)
  })

  it('changes the topic of the open channel and says so', async () => {
    const { run, matrix } = setup()
    const outcome = await run('topic', 'Release on Friday')
    expect(matrix.setTopic).toHaveBeenCalledWith(ROOM, 'Release on Friday')
    expect(outcome).toEqual({ ok: true, say: 'The topic is now “Release on Friday”.' })
  })

  it('says in words when the topic may not be changed', async () => {
    const { run } = setup({ setTopic: vi.fn().mockRejectedValue(refusal('M_FORBIDDEN')) })
    expect(await run('topic', 'Mine now')).toEqual({
      ok: false,
      say: 'You are not allowed to change the topic of this channel.',
    })
  })

  it('opens the invitation with the name filled in, and invites nobody by itself', async () => {
    // In an encrypted channel the invitation hands over the keys to the
    // past; the dialog is where that is asked, and a command must not skip it.
    const openInvite = vi.fn()
    const { run, matrix } = setup({}, { openInvite })
    expect(await run('invite', '@bob:example.org')).toEqual({ ok: true, say: null })
    expect(openInvite).toHaveBeenCalledWith('@bob:example.org')
    expect(matrix.inviteToRoom).not.toHaveBeenCalled()
  })

  it('points to the channel when /invite is typed where there is no dialog', async () => {
    const { run, matrix } = setup({}, { threadRootId: '$root' })
    const outcome = await run('invite', 'bob')
    expect(outcome.ok).toBe(false)
    expect(outcome.say).toMatch(/use \/invite in the channel/)
    expect(matrix.inviteToRoom).not.toHaveBeenCalled()
  })

  it('joins by address, on this server when none is named', async () => {
    const { run, matrix } = setup()
    expect(await run('join', 'general')).toEqual({ ok: true, say: null })
    expect(matrix.joinChannel).toHaveBeenCalledWith('#general:example.org')
  })

  it('names the address it could not find', async () => {
    const { run } = setup({ joinChannel: vi.fn().mockRejectedValue(refusal('M_NOT_FOUND')) })
    const outcome = await run('join', '#nowhere')
    expect(outcome).toEqual({ ok: false, say: 'There is no channel at #nowhere:example.org.' })
  })

  it('opens a direct conversation with the person named', async () => {
    const { run, matrix } = setup()
    expect(await run('dm', '@anna:example.org')).toEqual({ ok: true, say: null })
    expect(matrix.createDm).toHaveBeenCalledWith('@anna:example.org')
  })

  it('says so when there is nobody by that name', async () => {
    const { run } = setup({ createDm: vi.fn().mockRejectedValue(refusal('M_NOT_FOUND')) })
    expect(await run('dm', 'nobody')).toEqual({ ok: false, say: 'There is no such person on that server.' })
  })

  it('starts or joins the call in the open conversation', async () => {
    const { run, matrix } = setup()
    expect(await run('call', '')).toEqual({ ok: true, say: null })
    expect(matrix.joinCall).toHaveBeenCalledWith(ROOM)
  })

  it('is done once the call is on its way, without waiting for it to be joined', async () => {
    // While the command waited, the box counted as still sending, and a
    // second /call typed in that moment was swallowed without a word.
    const { run, matrix } = setup({ joinCall: vi.fn(() => new Promise<void>(() => {})) })
    expect(await run('call', '')).toEqual({ ok: true, say: null })
    expect(matrix.joinCall).toHaveBeenCalledWith(ROOM)
  })

  it('knows you are in the call before the server has counted you among its members', async () => {
    // Connected, and the membership not yet back from the server: a second
    // /call in that moment joined the call again.
    const { run, matrix } = setup({ inRoomCall: false, callRoomId: ROOM })
    expect(await run('call', '')).toEqual({ ok: true, say: 'You are already in the call here.' })
    expect(matrix.joinCall).not.toHaveBeenCalled()
  })

  it('says you are in the call here while the call here is still being joined', async () => {
    // Connected shows before the microphone is published, and in an
    // encrypted call that takes a moment longer: a second /call then said
    // nothing at all.
    const { run, matrix } = setup({ inRoomCall: false, callRoomId: ROOM, callJoining: true })
    expect(await run('call', '')).toEqual({ ok: true, say: 'You are already in the call here.' })
    expect(matrix.joinCall).not.toHaveBeenCalled()
  })

  it('does not hang up and rejoin the call you are already in', async () => {
    const { run, matrix } = setup({ inRoomCall: true })
    expect(await run('call', '')).toEqual({ ok: true, say: 'You are already in the call here.' })
    expect(matrix.joinCall).not.toHaveBeenCalled()
  })

  it('starts nothing for a message that only begins like /call', async () => {
    const { run, matrix } = setup()
    const outcome = await run('call', 'me when you are back')
    expect(outcome.ok).toBe(false)
    expect(outcome.say).toMatch(/begin it with \/\//)
    expect(matrix.joinCall).not.toHaveBeenCalled()
  })

  it('opens the poll dialog with the question filled in, and starts nothing by itself', async () => {
    const openPoll = vi.fn()
    const { run, matrix } = setup({}, { openPoll })
    expect(await run('poll', 'Lunch where?')).toEqual({ ok: true, say: null })
    expect(openPoll).toHaveBeenCalledWith('Lunch where?')
    expect(matrix.startPoll).not.toHaveBeenCalled()
  })

  it('points to the channel when /poll is typed in a thread', async () => {
    const { run } = setup({}, { threadRootId: '$root' })
    expect((await run('poll', '')).ok).toBe(false)
  })

  it('answers in German', async () => {
    await activateLanguage('de')
    const { run } = setup({ setTopic: vi.fn().mockRejectedValue(refusal('M_FORBIDDEN')) })
    const outcome = await run('topic', 'x')
    expect(outcome.say).toMatch(/Thema/)
  })
})
