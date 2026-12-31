import { afterEach, describe, expect, it, vi } from 'vitest'
import type { MatrixClient } from 'matrix-js-sdk'
import { CryptoEvent } from 'matrix-js-sdk/lib/crypto-api'
import { keepKeysBeforeSignOut } from './signOutKeys'

/** Just enough of an event emitter for the client's `on` and `off`. */
class Listeners {
  private all = new Map<string, Set<(...args: unknown[]) => void>>()
  on(name: string, fn: (...args: unknown[]) => void) {
    if (!this.all.has(name)) this.all.set(name, new Set())
    this.all.get(name)!.add(fn)
  }
  off(name: string, fn: (...args: unknown[]) => void) {
    this.all.get(name)?.delete(fn)
  }
  emit(name: string, ...args: unknown[]) {
    for (const fn of [...(this.all.get(name) ?? [])]) fn(...args)
  }
  listenerCount(name: string) {
    return this.all.get(name)?.size ?? 0
  }
}

interface FakeOptions {
  crypto?: boolean
  encryptedRoom?: boolean
  backupVersion?: string | null
  /** What the backup loop reports once it is started; nothing if undefined. */
  reports?: number[]
  canStartLoop?: boolean
}

function fakeClient({
  crypto = true,
  encryptedRoom = true,
  backupVersion = '1',
  reports = [3, 0],
  canStartLoop = true,
}: FakeOptions = {}) {
  const emitter = new Listeners()
  const started = vi.fn()
  const engine: Record<string, unknown> = {
    getActiveSessionBackupVersion: async () => backupVersion,
  }
  if (canStartLoop) {
    engine.onRoomKeysUpdated = async (keys: unknown[]) => {
      started(keys)
      // As the SDK does: a batch at a time, a moment later.
      for (const remaining of reports) {
        await Promise.resolve()
        emitter.emit(CryptoEvent.KeyBackupSessionsRemaining, remaining)
      }
    }
  }
  const room = {
    getMyMembership: () => 'join',
    hasEncryptionStateEvent: () => encryptedRoom,
  }
  const client = {
    getCrypto: () => (crypto ? engine : undefined),
    getRooms: () => [room],
    on: (name: string, fn: (...args: unknown[]) => void) => emitter.on(name, fn),
    off: (name: string, fn: (...args: unknown[]) => void) => emitter.off(name, fn),
  } as unknown as MatrixClient
  return { client, started, emitter }
}

describe('keepKeysBeforeSignOut', () => {
  afterEach(() => vi.useRealTimers())

  it('starts the backup loop and waits until it reports nothing left', async () => {
    const { client, started, emitter } = fakeClient()
    await expect(keepKeysBeforeSignOut(client)).resolves.toBe('backed-up')
    expect(started).toHaveBeenCalledWith([])
    // It stops listening once it has its answer.
    expect(emitter.listenerCount(CryptoEvent.KeyBackupSessionsRemaining)).toBe(0)
  })

  it('does not count a batch that still leaves keys as done', async () => {
    vi.useFakeTimers()
    const { client } = fakeClient({ reports: [5, 2] })
    const result = keepKeysBeforeSignOut(client, 1000)
    await vi.advanceTimersByTimeAsync(1000)
    await expect(result).resolves.toBe('unfinished')
  })

  it('says unfinished when the loop cannot be started', async () => {
    vi.useFakeTimers()
    const { client, emitter } = fakeClient({ canStartLoop: false })
    const result = keepKeysBeforeSignOut(client, 1000)
    await vi.advanceTimersByTimeAsync(1000)
    await expect(result).resolves.toBe('unfinished')
    expect(emitter.listenerCount(CryptoEvent.KeyBackupSessionsRemaining)).toBe(0)
  })

  it('says the keys are not backed up when this device keeps no backup', async () => {
    const { client, started } = fakeClient({ backupVersion: null })
    await expect(keepKeysBeforeSignOut(client)).resolves.toBe('not-backed-up')
    expect(started).not.toHaveBeenCalled()
  })

  it('has nothing to keep without an encrypted conversation', async () => {
    const { client, started } = fakeClient({ encryptedRoom: false, backupVersion: null })
    await expect(keepKeysBeforeSignOut(client)).resolves.toBe('nothing-to-keep')
    expect(started).not.toHaveBeenCalled()
  })

  it('has nothing to keep without encryption at all', async () => {
    const { client } = fakeClient({ crypto: false })
    await expect(keepKeysBeforeSignOut(client)).resolves.toBe('nothing-to-keep')
  })
})
