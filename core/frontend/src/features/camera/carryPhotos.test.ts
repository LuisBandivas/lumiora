import { describe, expect, it } from 'vitest'
import { carryMessage, carryPhotos, swapSlotData, type SlotData } from './carryPhotos'

const data = (photos: (string | null)[]): SlotData => ({
  photos,
  clips: photos.map((photo) => (photo ? `${photo}-clip` : null)),
  cameras: photos.map((photo) => (photo ? 'user' : null)),
  seconds: photos.map((photo) => (photo ? 3 : null)),
})

describe('carryPhotos', () => {
  it('fills the new template from the first slot, in order, skipping empty source slots', () => {
    const result = carryPhotos(data(['a', null, 'b', 'c']), 4)
    expect(result.moved.photos).toEqual(['a', 'b', 'c', null])
    expect(result.movedCount).toBe(3)
    expect(result.leftOutCount).toBe(0)
  })

  it('takes each photo’s clip, camera and clip length with it', () => {
    const result = carryPhotos(data([null, 'b']), 2)
    expect(result.moved.photos).toEqual(['b', null])
    expect(result.moved.clips).toEqual(['b-clip', null])
    expect(result.moved.cameras).toEqual(['user', null])
    expect(result.moved.seconds).toEqual([3, null])
  })

  it('leaves what does not fit on the old template instead of losing it', () => {
    const result = carryPhotos(data(['a', 'b', 'c', 'd']), 1)
    expect(result.moved.photos).toEqual(['a'])
    expect(result.remaining.photos).toEqual([null, 'b', 'c', 'd'])
    expect(result.remaining.clips).toEqual([null, 'b-clip', 'c-clip', 'd-clip'])
    expect(result.leftOutCount).toBe(3)
  })

  it('moves rather than copies, so no photo has two owners', () => {
    const result = carryPhotos(data(['a', 'b']), 3)
    const owned = [...result.moved.photos, ...result.remaining.photos].filter(Boolean)
    expect(owned.sort()).toEqual(['a', 'b'])
  })

  it('does not change its input', () => {
    const source = data(['a', 'b'])
    carryPhotos(source, 1)
    expect(source.photos).toEqual(['a', 'b'])
  })
})

describe('swapSlotData', () => {
  it('swaps two photos and keeps each clip, camera and clip length with its own photo', () => {
    const source: SlotData = {
      photos: ['a', 'b', null],
      clips: ['a-clip', null, null],
      cameras: ['user', 'environment', null],
      seconds: [3, null, null],
    }
    const result = swapSlotData(source, 0, 1)
    expect(result.photos).toEqual(['b', 'a', null])
    expect(result.clips).toEqual([null, 'a-clip', null])
    expect(result.cameras).toEqual(['environment', 'user', null])
    expect(result.seconds).toEqual([null, 3, null])
  })

  it('moves a photo into an empty slot', () => {
    const result = swapSlotData(data(['a', null, 'c']), 0, 1)
    expect(result.photos).toEqual([null, 'a', 'c'])
  })

  it('does not change its input', () => {
    const source = data(['a', 'b'])
    swapSlotData(source, 0, 1)
    expect(source.photos).toEqual(['a', 'b'])
  })
})

describe('carryMessage', () => {
  const base = { sourceName: '4-cut strip', targetName: 'Postcard' }

  it('says how many photos came along and how many slots are left', () => {
    expect(carryMessage({ ...base, movedCount: 2, leftOutCount: 0, targetSlots: 4 })).toBe('Your 2 photos came with you to Postcard. 2 slots are left to fill.')
    expect(carryMessage({ ...base, movedCount: 3, leftOutCount: 0, targetSlots: 4 })).toContain('1 slot is left to fill.')
    expect(carryMessage({ ...base, movedCount: 1, leftOutCount: 0, targetSlots: 1 })).toBe('Your 1 photo came with you to Postcard.')
  })

  it('warns, and says where the rest is, when the new template has fewer slots', () => {
    expect(carryMessage({ ...base, movedCount: 1, leftOutCount: 3, targetSlots: 1 })).toBe(
      'Postcard holds 1 photo, so 1 came along and 3 stayed on 4-cut strip. Switch back to 4-cut strip to use them.',
    )
    expect(carryMessage({ ...base, movedCount: 2, leftOutCount: 1, targetSlots: 2 })).toContain('use it.')
  })
})
