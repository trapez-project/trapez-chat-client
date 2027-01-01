// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { useSwitchCall } from './useSwitchCall'

function setup(callRoomId: string | null) {
  const join = vi.fn().mockResolvedValue(undefined)
  const view = renderHook(({ inCall }) => useSwitchCall(inCall, join), {
    initialProps: { inCall: callRoomId },
  })
  return { join, ...view }
}

describe('useSwitchCall', () => {
  it('joins straight away when there is no call to lose', async () => {
    const { join, result } = setup(null)
    await act(() => result.current.joinCall('!b'))
    expect(join).toHaveBeenCalledExactlyOnceWith('!b')
    expect(result.current.switchCallTo).toBeNull()
  })

  it('asks instead of joining while in a call somewhere else', async () => {
    const { join, result } = setup('!a')
    await act(() => result.current.joinCall('!b'))
    expect(join).not.toHaveBeenCalled()
    expect(result.current.switchCallTo).toBe('!b')
  })

  it('joins once the person agrees, and asks no more', async () => {
    const { join, result } = setup('!a')
    await act(() => result.current.joinCall('!b'))
    await act(() => result.current.confirmSwitchCall())
    expect(join).toHaveBeenCalledExactlyOnceWith('!b')
    expect(result.current.switchCallTo).toBeNull()
  })

  it('leaves the call alone when the person stays', async () => {
    const { join, result } = setup('!a')
    await act(() => result.current.joinCall('!b'))
    act(() => result.current.cancelSwitchCall())
    expect(join).not.toHaveBeenCalled()
    expect(result.current.switchCallTo).toBeNull()
  })

  it('drops the question when the call ends by itself, and does not ask it again in the next one', async () => {
    const { result, rerender } = setup('!a')
    await act(() => result.current.joinCall('!b'))
    rerender({ inCall: null })
    expect(result.current.switchCallTo).toBeNull()
    rerender({ inCall: '!c' })
    expect(result.current.switchCallTo).toBeNull()
  })
})
