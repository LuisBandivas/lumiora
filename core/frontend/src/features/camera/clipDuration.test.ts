import { describe, expect, it } from 'vitest'
import { compositionSeconds } from './clipDuration'

describe('compositionSeconds', () => {
  it('uses the length every clip was recorded with', () => {
    expect(compositionSeconds(['a', 'b'], [3, 3], 5)).toBe(3)
  })

  it('lasts as long as the longest clip when the timer changed between photos', () => {
    expect(compositionSeconds(['a', 'b', 'c'], [3, 5, 3], 3)).toBe(5)
  })

  it('ignores slots that have no clip', () => {
    expect(compositionSeconds(['a', null, 'c'], [3, 5, 3], 0)).toBe(3)
  })

  it('falls back to the current timer for restored clips with no recorded length', () => {
    expect(compositionSeconds(['a'], [null], 5)).toBe(5)
  })

  it('falls back when there are no clips at all', () => {
    expect(compositionSeconds([null, null], [null, null], 3)).toBe(3)
  })
})
