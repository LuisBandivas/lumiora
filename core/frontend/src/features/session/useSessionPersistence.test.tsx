// @vitest-environment jsdom
import { act, renderHook } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { defaultEdits } from '../editor/useEditSettings'
import { SESSION_MAX_AGE_MS, toSnapshot, type PhotoState, type SessionSnapshot } from './sessionSnapshot'
import type { SessionStore } from './sessionStore'
import { SAVE_DELAY_MS, SAVE_PROBLEM_MESSAGE, useSessionPersistence } from './useSessionPersistence'

const stateWith = (photo: string | null): PhotoState<string> => ({
  slots: { '2-cut': [photo, null] },
  clips: { '2-cut': [null, null] },
  cameras: { '2-cut': [photo ? 'user' : null, null] },
  clipSeconds: { '2-cut': [null, null] },
  timers: {},
  lastTimer: 3,
  lastFilledId: photo ? '2-cut' : null,
  cameraFacing: 'user',
})

const snapshotAt = (savedAt: number): Promise<SessionSnapshot> =>
  toSnapshot(stateWith('p1'), defaultEdits, '2-cut', async () => new Blob(['x']), savedAt)

function makeStore(overrides: Partial<SessionStore> = {}) {
  const store = {
    load: vi.fn<SessionStore['load']>().mockResolvedValue(null),
    save: vi.fn<SessionStore['save']>().mockResolvedValue(undefined),
    clear: vi.fn<SessionStore['clear']>().mockResolvedValue(undefined),
    ...overrides,
  }
  return store
}

interface Props { photos: PhotoState<string> }

function setup(store: SessionStore, initial: PhotoState<string>, skipRestore = false) {
  const onRestore = vi.fn()
  const view = renderHook(
    ({ photos }: Props) => useSessionPersistence({ photos, edits: defaultEdits, templateId: '2-cut', onRestore, skipRestore, store }),
    { initialProps: { photos: initial } },
  )
  return { ...view, onRestore }
}

const flush = () => act(async () => { await vi.advanceTimersByTimeAsync(0) })
const wait = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms) })

beforeEach(() => {
  vi.useFakeTimers({ now: 5_000_000 })
  vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: () => 'blob:restored', revokeObjectURL: vi.fn() }))
})

describe('useSessionPersistence', () => {
  it('puts a saved session back and says when it was saved', async () => {
    const saved = await snapshotAt(4_000_000)
    const store = makeStore({ load: vi.fn().mockResolvedValue(saved) })
    const { result, onRestore } = setup(store, stateWith(null))
    await flush()
    expect(onRestore).toHaveBeenCalledTimes(1)
    expect(onRestore.mock.calls[0][0].templateId).toBe('2-cut')
    expect(result.current.restoredAt).toBe(4_000_000)
  })

  it('does not save or delete anything before the restore attempt has finished', async () => {
    let finishLoading!: (value: SessionSnapshot | null) => void
    const store = makeStore({ load: vi.fn(() => new Promise<SessionSnapshot | null>((resolve) => { finishLoading = resolve })) })
    setup(store, stateWith(null))
    await wait(SAVE_DELAY_MS * 2)
    expect(store.clear).not.toHaveBeenCalled()
    expect(store.save).not.toHaveBeenCalled()
    await act(async () => { finishLoading(null) })
    await flush()
  })

  it('forgets an expired session instead of restoring it', async () => {
    const old = await snapshotAt(5_000_000 - SESSION_MAX_AGE_MS - 1000)
    const store = makeStore({ load: vi.fn().mockResolvedValue(old) })
    const { onRestore } = setup(store, stateWith(null))
    await flush()
    expect(onRestore).not.toHaveBeenCalled()
    expect(store.clear).toHaveBeenCalled()
  })

  it('saves once after a burst of changes, not after each one', async () => {
    const store = makeStore()
    const { rerender } = setup(store, stateWith('p1'))
    await flush()
    rerender({ photos: stateWith('p1') })
    await wait(SAVE_DELAY_MS - 100)
    rerender({ photos: stateWith('p1') })
    await wait(SAVE_DELAY_MS - 100)
    expect(store.save).not.toHaveBeenCalled()
    await wait(200)
    expect(store.save).toHaveBeenCalledTimes(1)
  })

  it('keeps nothing when there are no photos, and deletes the saved copy when the session is emptied', async () => {
    const store = makeStore()
    const { rerender } = setup(store, stateWith('p1'))
    await flush()
    await wait(SAVE_DELAY_MS + 10)
    expect(store.save).toHaveBeenCalledTimes(1)
    vi.mocked(store.clear).mockClear()
    rerender({ photos: stateWith(null) })
    await flush()
    expect(store.clear).toHaveBeenCalledTimes(1)
    await wait(SAVE_DELAY_MS * 2)
    expect(store.save).toHaveBeenCalledTimes(1)
  })

  it('leaves the saved session alone for this visit when it cannot be read', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const store = makeStore({ load: vi.fn().mockRejectedValue(new Error('blocked')) })
    const { rerender } = setup(store, stateWith(null))
    await flush()
    rerender({ photos: stateWith('p1') })
    await wait(SAVE_DELAY_MS * 2)
    expect(store.save).not.toHaveBeenCalled()
    expect(store.clear).not.toHaveBeenCalled()
  })

  it('does not read the saved session when the return from sign-in is restoring it', async () => {
    const store = makeStore()
    const { onRestore } = setup(store, stateWith(null), true)
    await flush()
    expect(store.load).not.toHaveBeenCalled()
    expect(onRestore).not.toHaveBeenCalled()
  })

  it('says so when the session cannot be kept, and recovers on the next successful save', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined)
    const save = vi.fn<SessionStore['save']>().mockRejectedValueOnce(new Error('quota')).mockResolvedValue(undefined)
    const store = makeStore({ save })
    const { result, rerender } = setup(store, stateWith('p1'))
    await flush()
    await wait(SAVE_DELAY_MS + 10)
    expect(result.current.problem).toBe(SAVE_PROBLEM_MESSAGE)
    rerender({ photos: stateWith('p1') })
    await wait(SAVE_DELAY_MS + 10)
    expect(result.current.problem).toBeNull()
  })
})
