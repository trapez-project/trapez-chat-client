import { describe, expect, it } from 'vitest'
import { firstLinkIn, linksIn, webAddress } from './links'

describe('firstLinkIn', () => {
  it('finds the first web link and nothing else', () => {
    expect(firstLinkIn('see https://a.example/x and http://b.example')).toBe('https://a.example/x')
    expect(firstLinkIn('javascript:alert(1) and mailto:x@y.example')).toBeUndefined()
  })

  it('finds an address typed with www. and no scheme, and opens it over https', () => {
    expect(firstLinkIn('look at www.ebay.de')).toBe('https://www.ebay.de')
    expect(firstLinkIn('www.example.com/a?b=1#c')).toBe('https://www.example.com/a?b=1#c')
    expect(firstLinkIn('see www.example.com.')).toBe('https://www.example.com')
    expect(firstLinkIn('(www.example.com/x)')).toBe('https://www.example.com/x')
  })

  it('takes whichever address comes first, of either kind', () => {
    expect(firstLinkIn('www.a.example then https://b.example')).toBe('https://www.a.example')
    expect(firstLinkIn('https://www.b.example then www.a.example')).toBe('https://www.b.example')
  })

  it('does not take www. that is not the start of an address', () => {
    expect(firstLinkIn('ebay.de')).toBeUndefined()
    expect(firstLinkIn('mail me at peter@www.example.com')).toBeUndefined()
    expect(firstLinkIn('www.')).toBeUndefined()
    expect(firstLinkIn('www.localhost')).toBeUndefined()
    expect(firstLinkIn('awww.example.com')).toBeUndefined()
  })

  it('leaves the punctuation that ends a sentence out of the address', () => {
    expect(firstLinkIn('Read https://example.com/a.')).toBe('https://example.com/a')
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

  it('writes a www. address as typed and links it to https', () => {
    expect(linksIn('see www.ebay.de, then')).toEqual([
      { text: 'see ' },
      { url: 'https://www.ebay.de', shown: 'www.ebay.de' },
      { text: ', then' },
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
