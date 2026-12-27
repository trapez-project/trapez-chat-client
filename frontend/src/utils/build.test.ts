import { describe, expect, it } from 'vitest'
import { BUILD, builtAtDate, shortRevision } from './build'

describe('shortRevision', () => {
  it('shows a commit the way git log does', () => {
    expect(shortRevision('0fd8e47ce60aa983922457570003ec62ae731d3c')).toBe('0fd8e47')
  })

  it('keeps saying that the checkout had changes of its own', () => {
    // The case the line exists for: somebody patched the machine to try
    // something. Showing the bare commit would be a lie.
    expect(shortRevision('0fd8e47ce60aa983922457570003ec62ae731d3c-dirty')).toBe('0fd8e47-dirty')
  })

  it('takes a commit that is already short', () => {
    expect(shortRevision('0fd8e47')).toBe('0fd8e47')
  })

  it('has nothing to show for a build that was not told', () => {
    expect(shortRevision('unknown')).toBeNull()
    expect(shortRevision('')).toBeNull()
    expect(shortRevision('ci')).toBeNull()
  })
})

describe('builtAtDate', () => {
  it('reads the timestamp the build wrote', () => {
    expect(builtAtDate('2026-12-27T17:40:00.000Z')?.toISOString()).toBe('2026-12-27T17:40:00.000Z')
  })

  it('says nothing about a time it does not have', () => {
    expect(builtAtDate('')).toBeNull()
    expect(builtAtDate('unknown')).toBeNull()
  })
})

describe('BUILD', () => {
  it('is honest about an unbuilt run', () => {
    expect(BUILD).toEqual({ revision: 'unknown', builtAt: '' })
  })
})
