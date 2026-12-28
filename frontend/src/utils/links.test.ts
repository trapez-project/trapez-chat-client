import { describe, expect, it } from 'vitest'
import { firstLinkIn, webAddress } from './links'

describe('firstLinkIn', () => {
  it('finds the first web link and nothing else', () => {
    expect(firstLinkIn('see https://a.example/x and http://b.example')).toBe('https://a.example/x')
    expect(firstLinkIn('javascript:alert(1) and mailto:x@y.example')).toBeUndefined()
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
