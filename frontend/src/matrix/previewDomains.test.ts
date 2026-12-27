import { describe, expect, it } from 'vitest'
import {
  domainCovers,
  hostOfLink,
  normaliseDomain,
  parseDomainList,
  parsePreviewDomains,
  previewListed,
  withDomain,
  withoutDomain,
} from './previewDomains'

describe('normaliseDomain', () => {
  it('takes a domain as it is typed', () => {
    expect(normaliseDomain('github.com')).toBe('github.com')
    expect(normaliseDomain('  Wiki.Example.COM ')).toBe('wiki.example.com')
    // An intranet name with no dot in it is a domain too.
    expect(normaliseDomain('wiki')).toBe('wiki')
  })

  it('keeps only the host of a pasted link', () => {
    expect(normaliseDomain('https://git.example.com/team/repo?tab=1#top')).toBe('git.example.com')
    expect(normaliseDomain('git.example.com/team/repo')).toBe('git.example.com')
    expect(normaliseDomain('http://intranet.example.com:8080/')).toBe('intranet.example.com')
  })

  it('drops what only says "and everything under it", or nothing at all', () => {
    expect(normaliseDomain('*.example.com')).toBe('example.com')
    expect(normaliseDomain('.example.com')).toBe('example.com')
    expect(normaliseDomain('example.com.')).toBe('example.com')
    expect(normaliseDomain('www.example.com')).toBe('example.com')
  })

  it('writes names in other scripts the way links are written', () => {
    expect(normaliseDomain('bücher.de')).toBe('xn--bcher-kva.de')
  })

  it('refuses what is not a domain', () => {
    for (const bad of ['', '   ', 'not a domain', 'user@example.com', '*', 'exa_mple.com', 'mailto:someone']) {
      expect(normaliseDomain(bad), bad).toBeNull()
    }
  })

  it('takes addresses as they are', () => {
    expect(normaliseDomain('10.1.2.3')).toBe('10.1.2.3')
    expect(normaliseDomain('[::1]')).toBe('[::1]')
  })
})

describe('which links a list lets through', () => {
  it('covers a domain and everything under it, and nothing beside it', () => {
    expect(domainCovers('example.com', 'example.com')).toBe(true)
    expect(domainCovers('example.com', 'wiki.example.com')).toBe(true)
    expect(domainCovers('wiki.example.com', 'example.com')).toBe(false)
    // Ends in the same letters, but is somebody else's domain.
    expect(domainCovers('example.com', 'badexample.com')).toBe(false)
  })

  it('reads the host of web links only', () => {
    expect(hostOfLink('https://www.github.com/x')).toBe('github.com')
    expect(hostOfLink('ftp://example.com/file')).toBeNull()
    expect(hostOfLink('not a link')).toBeNull()
  })

  it('lets a link through when any list covers it', () => {
    const admin = ['intranet.example.com']
    const mine = ['github.com']
    expect(previewListed('https://intranet.example.com/page', admin, mine)).toBe(true)
    expect(previewListed('https://gist.github.com/a', admin, mine)).toBe(true)
    expect(previewListed('https://example.com/', admin, mine)).toBe(false)
    expect(previewListed('https://example.com/')).toBe(false)
  })
})

describe('the lists', () => {
  it('are read from anything, keeping only domains, sorted and once each', () => {
    expect(parseDomainList(['b.example', 'A.example', 'https://b.example/x', 42, null, 'not a domain'])).toEqual([
      'a.example',
      'b.example',
    ])
    expect(parseDomainList('github.com')).toEqual([])
    expect(parseDomainList(undefined)).toEqual([])
  })

  it('come out of their account data', () => {
    expect(parsePreviewDomains({ domains: ['github.com'] })).toEqual(['github.com'])
    expect(parsePreviewDomains({})).toEqual([])
    expect(parsePreviewDomains(null)).toEqual([])
  })

  it('take a domain once, and give it back', () => {
    const list = withDomain(['github.com'], 'codeberg.org')
    expect(list).toEqual(['codeberg.org', 'github.com'])
    expect(withDomain(list, 'github.com')).toEqual(list)
    expect(withoutDomain(list, 'github.com')).toEqual(['codeberg.org'])
  })
})
