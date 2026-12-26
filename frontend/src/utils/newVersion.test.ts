// @vitest-environment jsdom
import { describe, expect, it } from 'vitest'
import { buildKey, buildOf, compareBuilds } from './newVersion'

function page(head: string): Document {
  return new DOMParser().parseFromString(
    `<!doctype html><html><head>${head}</head><body><div id="root"></div></body></html>`,
    'text/html',
  )
}

const BUILT = `
  <meta name="trapez-session-worker" content="aaaa">
  <script type="module" crossorigin src="/assets/index-B1x2.js"></script>
  <link rel="modulepreload" crossorigin href="/assets/vendor-C3y4.js">
  <link rel="stylesheet" crossorigin href="/assets/index-D5z6.css">
  <link rel="icon" href="/favicon.svg">`

describe('buildOf', () => {
  it('reads the hashed files and the session worker a page was built with', () => {
    expect(buildOf(page(BUILT))).toEqual({
      assets: ['/assets/index-B1x2.js', '/assets/index-D5z6.css', '/assets/vendor-C3y4.js'],
      sessionWorker: 'aaaa',
    })
  })

  it('takes full addresses as well as paths, and counts a file once', () => {
    const build = buildOf(page(`
      <script type="module" src="https://chat.example.org/assets/index-B1x2.js"></script>
      <link rel="modulepreload" href="/assets/index-B1x2.js">`))
    expect(build.assets).toEqual(['/assets/index-B1x2.js'])
  })

  it('ignores whatever is not a built file', () => {
    // The icon is served from a fixed path and says nothing about the build.
    expect(buildOf(page('<link rel="icon" href="/favicon.svg">'))).toEqual({
      assets: [],
      sessionWorker: null,
    })
  })
})

describe('compareBuilds', () => {
  const running = buildOf(page(BUILT))

  it('finds nothing new in the same build', () => {
    expect(compareBuilds(running, buildOf(page(BUILT)))).toEqual({
      newer: false,
      sessionWorkerChanged: false,
    })
  })

  it('finds a new build when a hashed file changed', () => {
    const served = buildOf(page(BUILT.replace('index-B1x2', 'index-E7w8')))
    expect(compareBuilds(running, served)).toEqual({ newer: true, sessionWorkerChanged: false })
  })

  it('says so when the session worker changed', () => {
    const served = buildOf(page(BUILT.replace('content="aaaa"', 'content="bbbb"')))
    expect(compareBuilds(running, served)).toEqual({ newer: true, sessionWorkerChanged: true })
  })

  it('makes no claim about a worker a page does not mention', () => {
    // A build from before the meta tag existed.
    const served = buildOf(page(BUILT.replace('<meta name="trapez-session-worker" content="aaaa">', '')))
    expect(compareBuilds(running, served).sessionWorkerChanged).toBe(false)
  })

  it('stays quiet on the development server, which loads no hashed files', () => {
    const dev = buildOf(page('<script type="module" src="/src/main.tsx"></script>'))
    expect(compareBuilds(dev, dev).newer).toBe(false)
  })

  it('stays quiet when what came back is no build at all', () => {
    // An error page from a proxy, say, during an update.
    expect(compareBuilds(running, buildOf(page('<title>502 Bad Gateway</title>'))).newer).toBe(false)
  })
})

describe('buildKey', () => {
  it('tells two builds apart, and the same build from itself', () => {
    const one = buildOf(page(BUILT))
    const other = buildOf(page(BUILT.replace('index-B1x2', 'index-E7w8')))
    expect(buildKey(one)).toBe(buildKey(buildOf(page(BUILT))))
    expect(buildKey(one)).not.toBe(buildKey(other))
  })
})
