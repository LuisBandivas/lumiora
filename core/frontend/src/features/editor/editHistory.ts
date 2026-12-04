/**
 * Undo and redo for edit choices. The state is a stack of earlier values, the current value, and a stack of undone
 * ones. Changes of the same kind that arrive in quick succession (each keystroke of a caption, each step of a drag)
 * merge into one undo step, so one Undo reverts the whole gesture rather than a single pixel of it.
 */
export interface EditHistory<T> {
  present: T
  past: T[]
  future: T[]
  /** Which kind of change produced the latest step, for merging. */
  lastKey: string | null
  lastAt: number
}

export type HistoryAction<T> =
  | { type: 'edit'; next: (current: T) => T; key?: string; at: number }
  | { type: 'undo' }
  | { type: 'redo' }
  /** Starts a fresh history from a value, for example when a saved draft is restored. */
  | { type: 'replace'; value: T }

export const HISTORY_LIMIT = 100
export const COALESCE_MS = 800

export const createHistory = <T,>(present: T): EditHistory<T> => ({ present, past: [], future: [], lastKey: null, lastAt: 0 })

export function historyReducer<T>(state: EditHistory<T>, action: HistoryAction<T>): EditHistory<T> {
  switch (action.type) {
    case 'edit': {
      const next = action.next(state.present)
      if (next === state.present) return state
      const merge = action.key !== undefined && action.key === state.lastKey && action.at - state.lastAt < COALESCE_MS && state.past.length > 0
      if (merge) return { ...state, present: next, future: [], lastAt: action.at }
      return {
        present: next,
        past: [...state.past, state.present].slice(-HISTORY_LIMIT),
        future: [],
        lastKey: action.key ?? null,
        lastAt: action.at,
      }
    }
    case 'undo': {
      if (state.past.length === 0) return state
      return {
        present: state.past[state.past.length - 1],
        past: state.past.slice(0, -1),
        future: [state.present, ...state.future],
        lastKey: null,
        lastAt: 0,
      }
    }
    case 'redo': {
      if (state.future.length === 0) return state
      return {
        present: state.future[0],
        past: [...state.past, state.present],
        future: state.future.slice(1),
        lastKey: null,
        lastAt: 0,
      }
    }
    case 'replace':
      return createHistory(action.value)
  }
}
