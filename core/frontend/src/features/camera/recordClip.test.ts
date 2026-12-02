import { afterEach, describe, expect, it, vi } from 'vitest'
import { recordingMimeType, recordingMimeTypes } from './recordClip'

/** A MediaRecorder stand-in that supports only the listed types. */
function browserSupporting(...types: string[]) {
  vi.stubGlobal('MediaRecorder', { isTypeSupported: (type: string) => types.includes(type) })
}

afterEach(() => vi.unstubAllGlobals())

describe('recordingMimeType', () => {
  it('prefers MP4 (H.264) when the browser can record both, because iPhones and iPads cannot play WebM', () => {
    browserSupporting('video/webm;codecs=vp8', 'video/webm', 'video/mp4;codecs=avc1.42E01E', 'video/mp4')
    expect(recordingMimeType()).toBe('video/mp4;codecs=avc1.42E01E')
  })

  it('uses plain MP4 when only that form is supported', () => {
    browserSupporting('video/webm', 'video/mp4')
    expect(recordingMimeType()).toBe('video/mp4')
  })

  it('falls back to WebM where MP4 recording does not exist (for example Firefox)', () => {
    browserSupporting('video/webm;codecs=vp8', 'video/webm')
    expect(recordingMimeType()).toBe('video/webm;codecs=vp8')
  })

  it('lists every supported type in order of preference, so a failing one can be skipped', () => {
    browserSupporting('video/webm', 'video/mp4')
    expect(recordingMimeTypes()).toEqual(['video/mp4', 'video/webm'])
  })

  it('returns null when recording is unavailable', () => {
    browserSupporting()
    expect(recordingMimeType()).toBeNull()
    vi.stubGlobal('MediaRecorder', undefined)
    expect(recordingMimeType()).toBeNull()
  })
})
