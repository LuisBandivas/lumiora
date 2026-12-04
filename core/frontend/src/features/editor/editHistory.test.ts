import { describe, expect, it } from 'vitest'
import { COALESCE_MS, HISTORY_LIMIT, createHistory, historyReducer, type EditHistory, type HistoryAction } from './editHistory'

const set = (value: number, at: number, key?: string) => ({ type: 'edit' as const, next: () => value, at, key })
const run = <T,>(state: EditHistory<T>, ...actions: HistoryAction<T>[]) => actions.reduce(historyReducer<T>, state)

describe('editHistory', () => {
  it('undoes and redoes one change at a time', () => {
    let state = run(createHistory(0), set(1, 0), set(2, 5000))
    state = run(state, { type: 'undo' })
    expect(state.present).toBe(1)
    state = run(state, { type: 'undo' })
    expect(state.present).toBe(0)
    state = run(state, { type: 'redo' })
    expect(state.present).toBe(1)
  })

  it('does nothing when there is nothing to undo or redo', () => {
    const start = createHistory(7)
    expect(run(start, { type: 'undo' })).toBe(start)
    expect(run(start, { type: 'redo' })).toBe(start)
  })

  it('throws away the redo stack when a new change is made after an undo', () => {
    const state = run(createHistory(0), set(1, 0), { type: 'undo' }, set(9, 9000))
    expect(state.future).toEqual([])
    expect(run(state, { type: 'redo' }).present).toBe(9)
  })

  it('merges quick changes of the same kind into one undo step', () => {
    let state = run(createHistory(''), { type: 'edit', next: () => 'a', at: 0, key: 'caption' })
    state = run(state, { type: 'edit', next: () => 'ab', at: 100, key: 'caption' }, { type: 'edit', next: () => 'abc', at: 200, key: 'caption' })
    expect(state.past).toEqual([''])
    expect(run(state, { type: 'undo' }).present).toBe('')
  })

  it('starts a new step after a pause, or for a different kind of change', () => {
    const paused = run(createHistory(0), set(1, 0, 'k'), set(2, COALESCE_MS + 1, 'k'))
    expect(paused.past).toEqual([0, 1])
    const other = run(createHistory(0), set(1, 0, 'a'), set(2, 10, 'b'))
    expect(other.past).toEqual([0, 1])
  })

  it('never merges a change that has no kind', () => {
    const state = run(createHistory(0), set(1, 0), set(2, 10))
    expect(state.past).toEqual([0, 1])
  })

  it('ignores an edit that changes nothing', () => {
    const start = run(createHistory(3), set(4, 0))
    expect(run(start, { type: 'edit', next: (current) => current, at: 9000 })).toBe(start)
  })

  it('keeps only the most recent steps', () => {
    let state = createHistory(0)
    for (let i = 1; i <= HISTORY_LIMIT + 20; i++) state = run(state, set(i, i * 10_000))
    expect(state.past).toHaveLength(HISTORY_LIMIT)
    expect(state.past[0]).toBe(20)
  })

  it('starts fresh when a value is replaced', () => {
    const state = run(createHistory(0), set(1, 0), { type: 'replace', value: 50 })
    expect(state).toMatchObject({ present: 50, past: [], future: [] })
  })
})
