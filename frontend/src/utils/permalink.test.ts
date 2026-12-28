import { describe, expect, it } from 'vitest'
import { OPEN_MESSAGE_LINK, messageFragment, messageLink, messageLinkElsewhere, openMessageLinkHere, ownLinkFragment, parseMessageLink } from './permalink'

const page = { origin: 'https://chat.example.org', pathname: '/' }

describe('messageLink', () => {
  it('is this page with the room and the event after the #, and comes back the same', () => {
    const link = messageLink('!abc:example.org', '$def/ghi', page)
    expect(link).toBe('https://chat.example.org/#/room/!abc%3Aexample.org/%24def%2Fghi')
    expect(parseMessageLink(new URL(link).hash)).toEqual({ roomId: '!abc:example.org', eventId: '$def/ghi' })
  })

  it('ends in the fragment that opens the message on this page', () => {
    const fragment = messageFragment('!abc:example.org', '$def')
    expect(messageLink('!abc:example.org', '$def', page)).toBe(`https://chat.example.org/${fragment}`)
    expect(parseMessageLink(fragment)).toEqual({ roomId: '!abc:example.org', eventId: '$def' })
  })
})

describe('parseMessageLink', () => {
  it('takes a link to a room alone', () => {
    expect(parseMessageLink('#/room/!abc%3Aexample.org')).toEqual({ roomId: '!abc:example.org' })
  })

  it('leaves every other fragment alone, the skip link among them', () => {
    expect(parseMessageLink('#main-content')).toBeNull()
    expect(parseMessageLink('')).toBeNull()
    expect(parseMessageLink('#/room/')).toBeNull()
    expect(parseMessageLink('#/room/not-a-room')).toBeNull()
    expect(parseMessageLink('#/room/!abc%3Aexample.org/not-an-event')).toBeNull()
    expect(parseMessageLink('#/room/!abc%3Aexample.org/%24e/extra')).toBeNull()
    expect(parseMessageLink('#/room/%E0%A4%A')).toBeNull()
  })
})

describe('messageLinkElsewhere', () => {
  it("knows a link to a message on another page, and keeps where it is from", () => {
    const theirs = 'https://chat.partner.example/#/room/!abc%3Aexample.org/%24def'
    expect(messageLinkElsewhere(theirs, page)).toEqual({ roomId: '!abc:example.org', eventId: '$def', elsewhere: theirs })
    expect(messageLinkElsewhere('https://chat.example.org/other/#/room/!abc%3Aexample.org', page))
      .toEqual({ roomId: '!abc:example.org', elsewhere: 'https://chat.example.org/other/#/room/!abc%3Aexample.org' })
  })

  it('leaves links to this page, other fragments and other schemes alone', () => {
    expect(messageLinkElsewhere(messageLink('!abc:example.org', '$def', page), page)).toBeNull()
    expect(messageLinkElsewhere('https://chat.partner.example/#main-content', page)).toBeNull()
    expect(messageLinkElsewhere('https://chat.partner.example/', page)).toBeNull()
    expect(messageLinkElsewhere('ftp://chat.partner.example/#/room/!abc%3Aexample.org/%24def', page)).toBeNull()
    expect(messageLinkElsewhere('not a url', page)).toBeNull()
  })
})

describe('openMessageLinkHere', () => {
  it('hands the link over as an event', () => {
    const target = new EventTarget()
    const got: unknown[] = []
    target.addEventListener(OPEN_MESSAGE_LINK, (event) => got.push((event as CustomEvent).detail))
    openMessageLinkHere({ roomId: '!abc:example.org', eventId: '$def', elsewhere: 'https://x.example/' }, target)
    expect(got).toEqual([{ roomId: '!abc:example.org', eventId: '$def', elsewhere: 'https://x.example/' }])
  })
})

describe('ownLinkFragment', () => {
  it('knows a link to a message here, and nothing else', () => {
    const link = messageLink('!abc:example.org', '$def', page)
    expect(ownLinkFragment(link, page)).toBe('#/room/!abc%3Aexample.org/%24def')
    expect(ownLinkFragment('https://other.example.org/#/room/!abc%3Aexample.org/%24def', page)).toBeNull()
    expect(ownLinkFragment('https://chat.example.org/elsewhere#/room/!abc%3Aexample.org', page)).toBeNull()
    expect(ownLinkFragment('https://chat.example.org/#main-content', page)).toBeNull()
    expect(ownLinkFragment('not a url', page)).toBeNull()
  })
})
