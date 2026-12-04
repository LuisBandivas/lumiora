// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { COALESCE_MS } from './editHistory'
import { createSticker } from './overlays'
import { defaultEdits, useEditSettings } from './useEditSettings'

beforeEach(() => { vi.useFakeTimers({ now: 1_000_000 }) })
afterEach(() => { vi.useRealTimers() })

const pause = () => vi.setSystemTime(Date.now() + COALESCE_MS + 1)

describe('undo and redo in Customize', () => {
  it('undoes a frame change and redoes it', () => {
    const { result } = renderHook(() => useEditSettings())
    act(() => result.current.update({ frameId: 'sage' }))
    expect(result.current.settings.frameId).toBe('sage')
    expect(result.current.canUndo).toBe(true)
    act(() => result.current.undo())
    expect(result.current.settings.frameId).toBeNull()
    expect(result.current.canRedo).toBe(true)
    act(() => result.current.redo())
    expect(result.current.settings.frameId).toBe('sage')
  })

  it('treats typing a whole caption as one step', () => {
    const { result } = renderHook(() => useEditSettings())
    for (const text of ['H', 'He', 'Hel', 'Hello']) {
      act(() => result.current.update({ caption: text }))
      vi.setSystemTime(Date.now() + 50)
    }
    act(() => result.current.undo())
    expect(result.current.settings.caption).toBe('')
  })

  it('treats one drag as one step, but separate drags as separate steps', () => {
    const { result } = renderHook(() => useEditSettings())
    const sticker = createSticker('heart', 0)
    act(() => result.current.addOverlay(sticker))
    pause()
    for (const x of [0.3, 0.4, 0.5]) {
      act(() => result.current.updateOverlay(sticker.id, { x, y: x }))
      vi.setSystemTime(Date.now() + 30)
    }
    pause()
    act(() => result.current.updateOverlay(sticker.id, { x: 0.9, y: 0.9 }))

    act(() => result.current.undo())
    expect(result.current.settings.overlays[0]).toMatchObject({ x: 0.5, y: 0.5 })
    act(() => result.current.undo())
    expect(result.current.settings.overlays[0]).toMatchObject({ x: sticker.x, y: sticker.y })
  })

  it('brings back a removed sticker and undoes Reset edits', () => {
    const { result } = renderHook(() => useEditSettings())
    const sticker = createSticker('star', 0)
    act(() => result.current.addOverlay(sticker))
    pause()
    act(() => result.current.removeOverlay(sticker.id))
    expect(result.current.settings.overlays).toHaveLength(0)
    act(() => result.current.undo())
    expect(result.current.settings.overlays).toHaveLength(1)

    pause()
    act(() => result.current.update({ frameId: 'sage' }))
    pause()
    act(() => result.current.reset())
    expect(result.current.isDefault).toBe(true)
    act(() => result.current.undo())
    expect(result.current.settings.frameId).toBe('sage')
    expect(result.current.settings.overlays).toHaveLength(1)
  })

  it('does not record a Reset when nothing was edited', () => {
    const { result } = renderHook(() => useEditSettings())
    act(() => result.current.reset())
    expect(result.current.canUndo).toBe(false)
  })

  it('forgets the history when a saved draft is restored', () => {
    const { result } = renderHook(() => useEditSettings())
    act(() => result.current.update({ frameId: 'sage' }))
    act(() => result.current.restore({ ...defaultEdits, caption: 'Back from sign-in' }))
    expect(result.current.settings.caption).toBe('Back from sign-in')
    expect(result.current.canUndo).toBe(false)
    expect(result.current.canRedo).toBe(false)
  })
})
