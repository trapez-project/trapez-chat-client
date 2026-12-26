import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { getAppConfig } from '../appConfig'
import {
  ReadAloudContext,
  SETTINGS_KEY,
  loadSettings,
  localVoices,
  pickVoice,
  type ReadAloud,
  type ReadAloudSettings,
} from './readAloud'

function browserStorage(): Storage | undefined {
  try {
    return globalThis.localStorage
  } catch {
    return undefined
  }
}

/**
 * The speech engine behind `useReadAloud`.
 *
 * One per signed-in screen, so there is one queue: a message read on request
 * and the messages read as they arrive take turns rather than talking over
 * each other. Leaving the screen, by signing out, stops whatever is being said.
 *
 * `synth` and `Utterance` are the browser's, passed in so that a test can
 * hand in its own.
 */
export default function ReadAloudProvider({
  children,
  synth = globalThis.speechSynthesis,
  Utterance = globalThis.SpeechSynthesisUtterance,
}: {
  children: ReactNode
  synth?: SpeechSynthesis
  Utterance?: typeof SpeechSynthesisUtterance
}) {
  const [allowed, setAllowed] = useState(false)
  const [settings, setSettings] = useState<ReadAloudSettings>(() => loadSettings(browserStorage()))
  const [allVoices, setAllVoices] = useState<SpeechSynthesisVoice[]>([])
  const [speaking, setSpeaking] = useState<string | null>(null)
  const current = useRef<SpeechSynthesisUtterance | null>(null)

  useEffect(() => {
    let live = true
    void getAppConfig().then((config) => {
      if (live) setAllowed(config.readAloud.enabled)
    })
    return () => {
      live = false
    }
  }, [])

  // Most browsers load their voices after the page; Chrome starts with none
  // at all and says so with `voiceschanged`.
  useEffect(() => {
    if (!synth) return
    const refresh = () => setAllVoices(synth.getVoices())
    refresh()
    synth.addEventListener?.('voiceschanged', refresh)
    return () => {
      synth.removeEventListener?.('voiceschanged', refresh)
      synth.cancel()
    }
  }, [synth])

  const voices = useMemo(() => localVoices(allVoices), [allVoices])
  const available = allowed && !!synth && !!Utterance && voices.length > 0

  const update = useCallback((change: Partial<ReadAloudSettings>) => {
    setSettings((before) => {
      const after = { ...before, ...change }
      try {
        browserStorage()?.setItem(SETTINGS_KEY, JSON.stringify(after))
      } catch {
        // Private browsing without storage: the setting holds until reload.
      }
      return after
    })
  }, [])

  const say = useCallback(
    (key: string, text: string, interrupt: boolean) => {
      if (!available || !synth || !Utterance) return
      const voice = pickVoice(allVoices, settings.voiceURI, document.documentElement.lang || navigator.language)
      // Never without a local voice: a browser left to choose may pick one
      // that sends the text away to be spoken.
      if (!voice) return
      if (interrupt) {
        synth.cancel()
        current.current = null
        setSpeaking(null)
      }
      const utterance = new Utterance(text)
      utterance.voice = voice
      utterance.lang = voice.lang
      utterance.rate = settings.rate
      utterance.pitch = settings.pitch
      utterance.onstart = () => {
        current.current = utterance
        setSpeaking(key)
      }
      const finished = () => {
        // An utterance cut off by `cancel` reports its end after the next one
        // may already have started; only the one still speaking may clear.
        if (current.current !== utterance) return
        current.current = null
        setSpeaking(null)
      }
      utterance.onend = finished
      utterance.onerror = finished
      synth.speak(utterance)
    },
    [available, synth, Utterance, allVoices, settings],
  )

  const read = useCallback((key: string, text: string) => say(key, text, true), [say])
  const queue = useCallback((key: string, text: string) => say(key, text, false), [say])
  const stop = useCallback(() => {
    synth?.cancel()
    current.current = null
    setSpeaking(null)
  }, [synth])

  const value = useMemo<ReadAloud>(
    () => ({ available, settings, update, voices, speaking, read, queue, stop }),
    [available, settings, update, voices, speaking, read, queue, stop],
  )

  return <ReadAloudContext.Provider value={value}>{children}</ReadAloudContext.Provider>
}
