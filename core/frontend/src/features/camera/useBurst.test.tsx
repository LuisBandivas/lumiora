// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { BURST_GAP_MS, useBurst } from './useBurst'

beforeEach(() => { vi.useFakeTimers() })
afterEach(() => { vi.useRealTimers() })

function setup(remaining: number) {
  const onNext = vi.fn()
  const view = renderHook(({ remaining: left }) => useBurst({ remaining: left, onNext }), { initialProps: { remaining } })
  return { ...view, onNext }
}

describe('useBurst', () => {
  it('starts the first shot straight away', () => {
    const { result, onNext } = setup(3)
    act(() => result.current.start())
    expect(onNext).toHaveBeenCalledTimes(1)
    expect(result.current.active).toBe(true)
  })

  it('waits a short pause after each shot before starting the next', () => {
    const { result, onNext } = setup(3)
    act(() => result.current.start())
    act(() => result.current.shotDone(true, true))
    act(() => { vi.advanceTimersByTime(BURST_GAP_MS - 1) })
    expect(onNext).toHaveBeenCalledTimes(1)
    act(() => { vi.advanceTimersByTime(2) })
    expect(onNext).toHaveBeenCalledTimes(2)
  })

  it('ends by itself after the last empty slot is filled', () => {
    const { result, onNext } = setup(1)
    act(() => result.current.start())
    act(() => result.current.shotDone(true, false))
    expect(result.current.active).toBe(false)
    act(() => { vi.advanceTimersByTime(BURST_GAP_MS * 3) })
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('ends when the slots turn out to be full once the pause is over', () => {
    const { result, rerender, onNext } = setup(2)
    act(() => result.current.start())
    act(() => result.current.shotDone(true, true))
    rerender({ remaining: 0 })
    act(() => { vi.advanceTimersByTime(BURST_GAP_MS + 1) })
    expect(onNext).toHaveBeenCalledTimes(1)
    expect(result.current.active).toBe(false)
  })

  it('stops after a failed shot instead of carrying on', () => {
    const { result, onNext } = setup(3)
    act(() => result.current.start())
    act(() => result.current.shotDone(false, true))
    expect(result.current.active).toBe(false)
    act(() => { vi.advanceTimersByTime(BURST_GAP_MS * 3) })
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('can be stopped during the pause, and then takes no more shots', () => {
    const { result, onNext } = setup(3)
    act(() => result.current.start())
    act(() => result.current.shotDone(true, true))
    act(() => result.current.stop())
    act(() => { vi.advanceTimersByTime(BURST_GAP_MS * 3) })
    expect(onNext).toHaveBeenCalledTimes(1)
    expect(result.current.active).toBe(false)
  })

  it('ignores a second start while a burst is running and a shot report when none is', () => {
    const { result, onNext } = setup(3)
    act(() => result.current.shotDone(true, true))
    act(() => { vi.advanceTimersByTime(BURST_GAP_MS * 2) })
    expect(onNext).not.toHaveBeenCalled()
    act(() => result.current.start())
    act(() => result.current.start())
    expect(onNext).toHaveBeenCalledTimes(1)
  })

  it('cancels a pending shot when the screen is left', () => {
    const { result, unmount, onNext } = setup(3)
    act(() => result.current.start())
    act(() => result.current.shotDone(true, true))
    unmount()
    act(() => { vi.advanceTimersByTime(BURST_GAP_MS * 3) })
    expect(onNext).toHaveBeenCalledTimes(1)
  })
})
