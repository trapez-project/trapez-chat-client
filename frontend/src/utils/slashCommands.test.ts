// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { COMMANDS, commandsMatching, parseCommand, shrugged } from './slashCommands'
import { toHtml } from './markdown'

describe('parseCommand', () => {
  it('leaves ordinary text alone', () => {
    expect(parseCommand('hello there')).toEqual({ kind: 'text', body: 'hello there' })
  })

  it('reads a command and what follows it', () => {
    expect(parseCommand('/me waves')).toEqual({ kind: 'command', name: 'me', args: 'waves' })
    expect(parseCommand('/topic  Release on Thursday ')).toEqual({
      kind: 'command',
      name: 'topic',
      args: 'Release on Thursday',
    })
  })

  it('takes the command name in any case, as people type it on a phone', () => {
    expect(parseCommand('/Me waves')).toEqual({ kind: 'command', name: 'me', args: 'waves' })
  })

  it('keeps line breaks in what follows the command', () => {
    expect(parseCommand('/me waves\nand leaves')).toEqual({ kind: 'command', name: 'me', args: 'waves\nand leaves' })
  })

  it('sends a path as text: a slash followed by more than a word is not a command', () => {
    expect(parseCommand('/etc/hosts is wrong again')).toEqual({ kind: 'text', body: '/etc/hosts is wrong again' })
  })

  it('sends text that begins with a slash when it begins with two', () => {
    expect(parseCommand('//me is how you do it')).toEqual({ kind: 'text', body: '/me is how you do it' })
  })

  it('names a command it does not know, rather than sending it', () => {
    expect(parseCommand('/usr is full')).toEqual({ kind: 'unknown', name: 'usr' })
  })

  it('says when a command needs something after it', () => {
    expect(parseCommand('/invite')).toMatchObject({ kind: 'missing', name: 'invite' })
    expect(parseCommand('/me   ')).toMatchObject({ kind: 'missing', name: 'me' })
    expect(parseCommand('/dm')).toMatchObject({ kind: 'missing', name: 'dm' })
  })

  it('takes /call on its own, and hands on whatever follows it to be refused', () => {
    expect(parseCommand('/call')).toEqual({ kind: 'command', name: 'call', args: '' })
    expect(parseCommand('/call me later')).toEqual({ kind: 'command', name: 'call', args: 'me later' })
  })

  it('lets a shrug stand alone', () => {
    expect(parseCommand('/shrug')).toEqual({ kind: 'command', name: 'shrug', args: '' })
  })
})

describe('commandsMatching', () => {
  it('offers every command for a slash on its own', () => {
    expect(commandsMatching('/').map((c) => c.name)).toEqual(COMMANDS.map((c) => c.name))
  })

  it('narrows the list as the name is typed', () => {
    expect(commandsMatching('/to').map((c) => c.name)).toEqual(['topic'])
  })

  it('leaves out what needs somebody else where there is nobody', () => {
    const names = commandsMatching('/', { onlyMe: true }).map((c) => c.name)
    expect(names).toEqual(['me', 'shrug', 'topic', 'join', 'dm'])
  })

  it('offers nothing once the name is finished, or for ordinary text', () => {
    expect(commandsMatching('/me ')).toEqual([])
    expect(commandsMatching('hello')).toEqual([])
    expect(commandsMatching('//')).toEqual([])
  })
})

describe('shrugged', () => {
  it('comes out as the shrug once the message is formatted', () => {
    // The backslash and the underscores are Markdown; sent as typed, the
    // arm would vanish and the face would turn italic.
    expect(toHtml(shrugged(''))).toContain('¯\\_(ツ)_/¯')
    expect(toHtml(shrugged('no idea'))).toContain('no idea ¯\\_(ツ)_/¯')
  })
})
