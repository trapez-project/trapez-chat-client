import { vi } from 'vitest'
import type { ReactNode } from 'react'
import { DEFAULT_SETTINGS, ReadAloudContext, type ReadAloud } from '../a11y/readAloud'

/** Reading aloud as a component sees it, with spies for what it asks. */
export function fakeReadAloud(overrides: Partial<ReadAloud> = {}): ReadAloud {
  return {
    available: true,
    settings: DEFAULT_SETTINGS,
    update: vi.fn(),
    voices: [],
    speaking: null,
    read: vi.fn(),
    queue: vi.fn(),
    stop: vi.fn(),
    ...overrides,
  }
}

export function WithReadAloud({ value, children }: { value: ReadAloud; children: ReactNode }) {
  return <ReadAloudContext.Provider value={value}>{children}</ReadAloudContext.Provider>
}
