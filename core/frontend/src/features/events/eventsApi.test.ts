import { describe, expect, it } from 'vitest'
import type { GalleryCreation } from '../gallery/galleryApi'
import { buildSaveOptions, formatEventDate, toPage } from './eventsApi'

const photo = (id: string, at: string): GalleryCreation => ({
  id, title: id, template_id: 't', folder_id: null, png_path: `${id}.png`, thumbnail_path: `${id}-t.png`, png_bytes: 1, created_at: at,
})

describe('toPage', () => {
  it('has no next page when everything fit', () => {
    const page = toPage([photo('a', '2026-01-02'), photo('b', '2026-01-01')], 24)
    expect(page.items).toHaveLength(2)
    expect(page.next).toBeNull()
  })

  it('uses the extra row only as a signal and points the cursor at the last shown row', () => {
    const rows = [photo('a', '3'), photo('b', '2'), photo('c', '1')]
    const page = toPage(rows, 2)
    expect(page.items.map((item) => item.id)).toEqual(['a', 'b'])
    expect(page.next).toEqual({ created_at: '2', id: 'b' })
  })

  it('handles an empty gallery', () => expect(toPage([], 24)).toEqual({ items: [], next: null }))
})

describe('formatEventDate', () => {
  it('returns an empty string without a date', () => expect(formatEventDate(null)).toBe(''))
  it('reads the date as a calendar day, not a UTC instant', () => {
    expect(formatEventDate('2026-12-12')).toMatch(/12/)
    expect(formatEventDate('2026-12-12')).toMatch(/2026/)
  })
})

describe('buildSaveOptions', () => {
  const workspaces = [
    { id: 'w-owner', name: 'Studio', role: 'owner' as const },
    { id: 'w-operator', name: 'Booths Co', role: 'operator' as const },
    { id: 'w-viewer', name: 'Viewer Co', role: 'viewer' as const },
  ]
  const events = [
    { id: 'e1', workspace_id: 'w-owner', name: 'Wedding', status: 'active' as const },
    { id: 'e2', workspace_id: 'w-operator', name: 'Party', status: 'active' as const },
    { id: 'e3', workspace_id: 'w-viewer', name: 'Gala', status: 'active' as const },
    { id: 'e4', workspace_id: 'w-owner', name: 'Old', status: 'archived' as const },
    { id: 'e5', workspace_id: 'w-owner', name: 'No gallery', status: 'active' as const },
  ]
  const folders = new Map([['e1', 'f1'], ['e2', 'f2'], ['e3', 'f3'], ['e4', 'f4']])

  it('always starts with My gallery', () => {
    const options = buildSaveOptions([], [], new Map())
    expect(options).toEqual([{ id: 'personal', label: 'My gallery', destination: { kind: 'personal' } }])
  })

  it('offers active events where the person may upload, and nothing else', () => {
    const options = buildSaveOptions(workspaces, events, folders)
    expect(options.map((option) => option.id)).toEqual(['personal', 'e1', 'e2'])
  })

  it('names each event with its workspace and carries the gallery folder', () => {
    const [, wedding] = buildSaveOptions(workspaces, events, folders)
    expect(wedding.label).toBe('Wedding · Studio')
    expect(wedding.destination).toEqual({ kind: 'event', workspaceId: 'w-owner', folderId: 'f1' })
  })

  it('skips viewers, archived events and events with no gallery folder', () => {
    const ids = buildSaveOptions(workspaces, events, folders).map((option) => option.id)
    expect(ids).not.toContain('e3')
    expect(ids).not.toContain('e4')
    expect(ids).not.toContain('e5')
  })
})
