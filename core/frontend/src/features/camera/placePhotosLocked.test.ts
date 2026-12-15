import { describe, expect, it } from 'vitest'
import { placePhotos, type Slots } from './usePhotoSession'

describe('placePhotos with a locked slot (the other half of a duet frame)', () => {
  it('never puts a photo in the locked slot, even when it is the active one', () => {
    const r = placePhotos([null, null], 1, ['a'], [1])
    expect(r.next).toEqual(['a', null])
    expect(r.nextActive).toBe(0)
  })

  it('leaves the partner\'s photo in place and fills the open slot', () => {
    const slots: Slots = ['theirs', null]
    const r = placePhotos(slots, 1, ['mine'], [0])
    expect(r.next).toEqual(['theirs', 'mine'])
    expect(r.replaced).toEqual([])
  })

  it('discards extra photos instead of spilling into the locked slot', () => {
    const r = placePhotos([null, null], 0, ['a', 'b'], [1])
    expect(r.next).toEqual(['a', null])
    expect(r.discarded).toEqual(['b'])
    expect(r.placed).toBe(1)
  })
})
