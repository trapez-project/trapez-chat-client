import { describe, expect, it } from 'vitest'
import { matchRank, ranked } from './matching'

describe('matchRank', () => {
  it('ranks the start of the name above the start of a word above anywhere', () => {
    expect(matchRank('ops', 'ops-alerts')).toBe(0)
    expect(matchRank('alerts', 'ops-alerts')).toBe(1)
    expect(matchRank('lert', 'ops-alerts')).toBe(2)
    expect(matchRank('xyz', 'ops-alerts')).toBeNull()
  })

  it('ignores case and accents, so "mu" finds Müller', () => {
    expect(matchRank('mu', 'Jana Müller')).toBe(1)
    expect(matchRank('MÜLL', 'jana muller')).toBe(1)
  })

  it('needs every word typed, in any order', () => {
    expect(matchRank('set dis', 'Display settings')).toBe(1)
    expect(matchRank('set pri', 'Display settings')).toBeNull()
  })

  it('matches everything when nothing is typed', () => {
    expect(matchRank('', 'anything')).toBe(0)
    expect(matchRank('   ', 'anything')).toBe(0)
  })

  it('finds by the extra words as well as the name, ranked below the name', () => {
    expect(matchRank('theme', 'Display settings', 'theme contrast text size')).toBe(4)
    expect(matchRank('display', 'Display settings', 'theme')).toBe(0)
  })
})

describe('ranked', () => {
  const names = ['random', 'general', 'dev-general', 'gardening']

  it('keeps what matches, best first, ties in their own order', () => {
    expect(ranked('gen', names, (n) => n)).toEqual(['general', 'dev-general'])
    expect(ranked('ga', names, (n) => n)).toEqual(['gardening'])
  })

  it('keeps the order as it came when nothing is typed', () => {
    expect(ranked('', names, (n) => n)).toEqual(names)
  })
})
