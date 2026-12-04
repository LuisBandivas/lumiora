import { describe, expect, it } from 'vitest'
import { defaultEdits } from '../editor/useEditSettings'
import { createImageSticker } from '../editor/overlays'
import { SESSION_MAX_AGE_MS, fromSnapshot, hasPhotos, isExpired, toSnapshot, type PhotoState } from './sessionSnapshot'

const blobOf = (text: string) => new Blob([text])
const toBlob = async (url: string) => blobOf(`bytes of ${url}`)
let counter = 0
const toUrl = (blob: Blob) => `blob:restored-${counter++}-${blob.size}`
const slotCount = (id: string) => ({ '2-cut': 2, '4-cut': 4 } as Record<string, number>)[id]

const live = (): PhotoState<string> => ({
  slots: { '2-cut': ['p1', null], '4-cut': [null, null, null, null] },
  clips: { '2-cut': ['c1', null], '4-cut': [null, null, null, null] },
  cameras: { '2-cut': ['user', null], '4-cut': [null, null, null, null] },
  clipSeconds: { '2-cut': [3, null], '4-cut': [null, null, null, null] },
  timers: { '2-cut': 3 },
  lastTimer: 5,
  lastFilledId: '2-cut',
  cameraFacing: 'environment',
})

describe('hasPhotos', () => {
  it('is true when any template holds a photo', () => {
    expect(hasPhotos(live())).toBe(true)
  })
  it('is false when every slot is empty, so there is nothing worth saving', () => {
    const empty = live()
    empty.slots = { '2-cut': [null, null] }
    expect(hasPhotos(empty)).toBe(false)
  })
})

describe('isExpired', () => {
  it('forgets a session after seven days', () => {
    expect(isExpired(1000, 1000 + SESSION_MAX_AGE_MS)).toBe(false)
    expect(isExpired(1000, 1001 + SESSION_MAX_AGE_MS)).toBe(true)
  })
})

describe('toSnapshot and fromSnapshot', () => {
  it('turns object URLs into bytes and back, keeping order, clips and the rest of the session', async () => {
    const snapshot = await toSnapshot(live(), defaultEdits, '2-cut', toBlob, 42)
    expect(snapshot.savedAt).toBe(42)
    expect(snapshot.photos.slots['2-cut'][0]).toBeInstanceOf(Blob)
    expect(snapshot.photos.slots['2-cut'][1]).toBeNull()

    const restored = fromSnapshot(snapshot, toUrl, slotCount)
    expect(restored?.templateId).toBe('2-cut')
    expect(restored?.photos.slots['2-cut'][0]).toMatch(/^blob:restored-/)
    expect(restored?.photos.slots['2-cut'][1]).toBeNull()
    expect(restored?.photos.clips['2-cut'][0]).toMatch(/^blob:restored-/)
    expect(restored?.photos.cameras['2-cut']).toEqual(['user', null])
    expect(restored?.photos.clipSeconds['2-cut']).toEqual([3, null])
    expect(restored?.photos.lastTimer).toBe(5)
    expect(restored?.photos.cameraFacing).toBe('environment')
    expect(restored?.photos.lastFilledId).toBe('2-cut')
  })

  it('carries a custom image used by the edits and points the edits at the restored copy', async () => {
    const sticker = createImageSticker('blob:asset-1', 'logo.png', 0)
    const edits = { ...defaultEdits, backgroundUrl: 'blob:asset-bg', overlays: [sticker] }
    const snapshot = await toSnapshot(live(), edits, '2-cut', toBlob, 1)
    expect(snapshot.editAssets.map(([url]) => url).sort()).toEqual(['blob:asset-1', 'blob:asset-bg'])

    const restored = fromSnapshot(snapshot, toUrl, slotCount)
    expect(restored?.edits.backgroundUrl).toMatch(/^blob:restored-/)
    const image = restored?.edits.overlays[0]
    expect(image && image.kind === 'image' && image.src).toMatch(/^blob:restored-/)
  })

  it('drops data for a template that no longer exists or whose slot count changed', async () => {
    const state = live()
    state.slots['gone'] = ['x']
    state.clips['gone'] = [null]
    state.slots['4-cut'] = ['a', 'b']
    const snapshot = await toSnapshot(state, defaultEdits, '2-cut', toBlob, 1)
    const restored = fromSnapshot(snapshot, toUrl, slotCount)
    expect(Object.keys(restored?.photos.slots ?? {})).toEqual(['2-cut'])
  })

  it('falls back to a template that still has photos when the open one was removed', async () => {
    const snapshot = await toSnapshot(live(), defaultEdits, 'retired-template', toBlob, 1)
    expect(fromSnapshot(snapshot, toUrl, slotCount)?.templateId).toBe('2-cut')
  })

  it('returns nothing when no usable photo is left, or the format is unknown', async () => {
    const state = live()
    state.slots = { gone: ['x'] }
    state.clips = {}
    expect(fromSnapshot(await toSnapshot(state, defaultEdits, 'gone', toBlob, 1), toUrl, slotCount)).toBeNull()
    const old = { ...(await toSnapshot(live(), defaultEdits, '2-cut', toBlob, 1)), version: 2 } as never
    expect(fromSnapshot(old, toUrl, slotCount)).toBeNull()
  })
})
