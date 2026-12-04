import { useCallback, useReducer } from 'react'
import type { Template } from '../templates/catalog'
import { createHistory, historyReducer, type EditHistory, type HistoryAction } from './editHistory'
import { filterPresets, framePresets } from './presets'
import type { OverlayItem, OverlayPatch } from './overlays'

/**
 * Edit choices are data. Renders combine them with the original photos, so edits never alter a capture.
 * A null frame or filter means "use the template's default", so changing template shows its own look
 * until the person picks something explicitly.
 */
export interface EditSettings {
  frameId: string | null
  filterId: string | null
  caption: string
  captionFontId: string
  backgroundUrl: string | null
  overlays: OverlayItem[]
}

export const defaultEdits: EditSettings = { frameId: null, filterId: null, caption: '', captionFontId: 'default', backgroundUrl: null, overlays: [] }

export const resolveEdits = (settings: EditSettings, template: Template) => ({
  frame:
    framePresets.find((f) => f.id === (settings.frameId ?? template.defaults.frameId)) ?? framePresets[0],
  filter:
    filterPresets.find((f) => f.id === (settings.filterId ?? template.defaults.filterId)) ??
    filterPresets[0],
  caption: settings.caption.trim(),
  overlays: settings.overlays,
})

export function useEditSettings() {
  const [history, dispatch] = useReducer(
    historyReducer as (state: EditHistory<EditSettings>, action: HistoryAction<EditSettings>) => EditHistory<EditSettings>,
    defaultEdits,
    createHistory<EditSettings>,
  )
  const settings = history.present
  const undo = useCallback(() => dispatch({ type: 'undo' }), [])
  const redo = useCallback(() => dispatch({ type: 'redo' }), [])
  // `key` names the kind of change so rapid repeats (typing, dragging) merge into one undo step.
  const edit = (next: (current: EditSettings) => EditSettings, key?: string) => dispatch({ type: 'edit', next, key, at: Date.now() })
  return {
    settings,
    /** Replaces everything and forgets the undo history, for restoring a saved draft. */
    restore: (value: EditSettings) => dispatch({ type: 'replace', value }),
    update: (patch: Partial<Pick<EditSettings, 'frameId' | 'filterId' | 'caption' | 'captionFontId' | 'backgroundUrl'>>) =>
      edit((s) => ({ ...s, ...patch }), 'caption' in patch ? 'caption' : undefined),
    addOverlay: (item: OverlayItem) => edit((s) => ({ ...s, overlays: [...s.overlays, item] })),
    updateOverlay: (id: string, patch: OverlayPatch) =>
      edit(
        (s) => ({
          ...s,
          overlays: s.overlays.map((o) => (o.id === id ? ({ ...o, ...patch } as OverlayItem) : o)),
        }),
        `overlay:${id}:${Object.keys(patch).sort().join(',')}`,
      ),
    removeOverlay: (id: string) => edit((s) => ({ ...s, overlays: s.overlays.filter((o) => o.id !== id) })),
    /** Back to the template's own look. This can be undone. */
    reset: () => edit(() => defaultEdits),
    undo,
    redo,
    canUndo: history.past.length > 0,
    canRedo: history.future.length > 0,
    isDefault:
      settings.frameId === null &&
      settings.filterId === null &&
      settings.caption === '' &&
      settings.captionFontId === 'default' &&
      settings.backgroundUrl === null &&
      settings.overlays.length === 0,
  }
}

export type EditSession = ReturnType<typeof useEditSettings>
