// @vitest-environment jsdom
import { act, render } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useEffect } from 'react'
import ReadAloudProvider from './ReadAloudProvider'
import { SETTINGS_KEY, useReadAloud, type ReadAloud } from './readAloud'

let readAloudEnabled = true
vi.mock('../appConfig', () => ({
  getAppConfig: async () => ({ readAloud: { enabled: readAloudEnabled } }),
}))

/** A stand-in for the browser's speech engine that remembers what it was asked. */
class FakeUtterance {
  text: string
  voice: SpeechSynthesisVoice | null = null
  lang = ''
  rate = 1
  pitch = 1
  onstart: (() => void) | null = null
  onend: (() => void) | null = null
  onerror: (() => void) | null = null
  constructor(text: string) {
    this.text = text
  }
}

function fakeSynth(voices: Partial<SpeechSynthesisVoice>[]) {
  const spoken: FakeUtterance[] = []
  const synth = {
    spoken,
    getVoices: () => voices as SpeechSynthesisVoice[],
    speak: vi.fn((u: FakeUtterance) => spoken.push(u)),
    cancel: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }
  return synth
}

const LOCAL = { voiceURI: 'local-en', name: 'Local', lang: 'en-US', localService: true, default: true }
const REMOTE = { voiceURI: 'Google US English', name: 'Google', lang: 'en-US', localService: false, default: false }

let api: ReadAloud
function Probe() {
  const value = useReadAloud()
  useEffect(() => {
    api = value
  })
  return null
}

async function setup(voices: Partial<SpeechSynthesisVoice>[] = [LOCAL]) {
  const synth = fakeSynth(voices)
  const view = render(
    <ReadAloudProvider
      synth={synth as unknown as SpeechSynthesis}
      Utterance={FakeUtterance as unknown as typeof SpeechSynthesisUtterance}
    >
      <Probe />
    </ReadAloudProvider>,
  )
  await act(async () => {})
  return { synth, view }
}

beforeEach(() => {
  readAloudEnabled = true
  localStorage.clear()
})

describe('ReadAloudProvider', () => {
  it('is available with a local voice and the administrator not objecting', async () => {
    await setup()
    expect(api.available).toBe(true)
  })

  it('is not offered when the administrator turned it off', async () => {
    readAloudEnabled = false
    await setup()
    expect(api.available).toBe(false)
  })

  it('is not offered on a device whose only voices speak somewhere else', async () => {
    await setup([REMOTE])
    expect(api.available).toBe(false)
    expect(api.voices).toEqual([])
  })

  it('reads with the local voice, speed and pitch, interrupting what was being read', async () => {
    const { synth } = await setup([REMOTE, LOCAL])
    act(() => api.update({ rate: 1.5, pitch: 0.8 }))
    act(() => api.read('$e1', 'Bob: hello'))

    expect(synth.cancel).toHaveBeenCalled()
    const [u] = synth.spoken
    expect(u.text).toBe('Bob: hello')
    expect(u.voice?.voiceURI).toBe('local-en')
    expect(u.rate).toBe(1.5)
    expect(u.pitch).toBe(0.8)
  })

  it('queues without interrupting', async () => {
    const { synth } = await setup()
    act(() => api.queue('$e1', 'one'))
    act(() => api.queue('$e2', 'two'))
    expect(synth.cancel).not.toHaveBeenCalled()
    expect(synth.spoken.map((u) => u.text)).toEqual(['one', 'two'])
  })

  it('says what is being read, and stops saying so when it ends', async () => {
    const { synth } = await setup()
    act(() => api.read('$e1', 'hello'))
    act(() => synth.spoken[0].onstart?.())
    expect(api.speaking).toBe('$e1')
    act(() => synth.spoken[0].onend?.())
    expect(api.speaking).toBeNull()
  })

  it('is not fooled by the late end of a message it cut off', async () => {
    const { synth } = await setup()
    act(() => api.read('$e1', 'first'))
    act(() => synth.spoken[0].onstart?.())
    act(() => api.read('$e2', 'second'))
    act(() => synth.spoken[1].onstart?.())
    act(() => synth.spoken[0].onerror?.())
    expect(api.speaking).toBe('$e2')
  })

  it('stops', async () => {
    const { synth } = await setup()
    act(() => api.read('$e1', 'hello'))
    act(() => synth.spoken[0].onstart?.())
    act(() => api.stop())
    expect(synth.cancel).toHaveBeenCalled()
    expect(api.speaking).toBeNull()
  })

  it('says nothing when it is not available', async () => {
    readAloudEnabled = false
    const { synth } = await setup()
    act(() => api.read('$e1', 'hello'))
    expect(synth.speak).not.toHaveBeenCalled()
  })

  it('keeps the settings in this browser', async () => {
    await setup()
    act(() => api.update({ continuous: true }))
    expect(JSON.parse(localStorage.getItem(SETTINGS_KEY)!)).toMatchObject({ continuous: true })
  })

  it('stops speaking when the screen goes away', async () => {
    const { synth, view } = await setup()
    view.unmount()
    expect(synth.cancel).toHaveBeenCalled()
  })
})
