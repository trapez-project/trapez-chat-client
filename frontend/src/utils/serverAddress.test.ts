import { describe, expect, it } from 'vitest'
import { serverAddress } from './serverAddress'

describe('serverAddress', () => {
  it('takes a bare name to be a server that answers over https', () => {
    expect(serverAddress('chat.example.com')).toBe('https://chat.example.com')
    expect(serverAddress('chat.example.com:8448')).toBe('https://chat.example.com:8448')
  })

  it('leaves an address that names its scheme alone', () => {
    expect(serverAddress('http://localhost:8008')).toBe('http://localhost:8008')
    expect(serverAddress('https://chat.example.com')).toBe('https://chat.example.com')
    expect(serverAddress('HTTPS://chat.example.com')).toBe('HTTPS://chat.example.com')
  })

  it('drops spaces around it and a slash at the end, so one server is one string', () => {
    expect(serverAddress('  https://chat.example.com/  ')).toBe('https://chat.example.com')
    expect(serverAddress('chat.example.com//')).toBe('https://chat.example.com')
  })

  it('keeps a path, for a server that lives under one', () => {
    expect(serverAddress('example.com/matrix/')).toBe('https://example.com/matrix')
  })

  it('gives back nothing for nothing, so the field still reports it as missing', () => {
    expect(serverAddress('   ')).toBe('')
  })
})
