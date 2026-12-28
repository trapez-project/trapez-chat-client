import { describe, expect, it } from 'vitest'
import { firstLinkIn, linksIn, webAddress } from './links'

describe('firstLinkIn', () => {
  it('finds the first web link and nothing else', () => {
    expect(firstLinkIn('see https://a.example/x and http://b.example')).toBe('https://a.example/x')
    expect(firstLinkIn('javascript:alert(1) and mailto:x@y.example')).toBeUndefined()
  })
})

describe('linksIn', () => {
  it('splits text into its words and its web addresses', () => {
    expect(linksIn('see https://example.com/a and http://x.org')).toEqual([
      { text: 'see ' },
      { url: 'https://example.com/a' },
      { text: ' and ' },
      { url: 'http://x.org' },
    ])
  })

  it('leaves the punctuation that ends a sentence outside the link', () => {
    expect(linksIn('Read https://example.com/a.')).toEqual([
      { text: 'Read ' },
      { url: 'https://example.com/a' },
      { text: '.' },
    ])
    expect(linksIn('Is it https://example.com/?')).toEqual([
      { text: 'Is it ' },
      { url: 'https://example.com/' },
      { text: '?' },
    ])
  })

  it('keeps a closing bracket that belongs to the address, and not one that does not', () => {
    expect(linksIn('(https://en.wikipedia.org/wiki/Foo_(bar))')).toEqual([
      { text: '(' },
      { url: 'https://en.wikipedia.org/wiki/Foo_(bar)' },
      { text: ')' },
    ])
  })

  it('gives back text without an address whole', () => {
    expect(linksIn('nothing here, not even ftp://x.org')).toEqual([{ text: 'nothing here, not even ftp://x.org' }])
    expect(linksIn('')).toEqual([])
  })
})

describe('webAddress', () => {
  it('lets a web address through', () => {
    expect(webAddress('https://a.example/x?y=1')).toBe('https://a.example/x?y=1')
    expect(webAddress('http://b.example/')).toBe('http://b.example/')
  })

  it('refuses anything a link could run or that is not an address', () => {
    expect(webAddress('javascript:alert(1)')).toBeUndefined()
    expect(webAddress('JavaScript:alert(1)')).toBeUndefined()
    expect(webAddress('data:text/html,<script>alert(1)</script>')).toBeUndefined()
    expect(webAddress('not a link')).toBeUndefined()
  })
})
