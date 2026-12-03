import { describe, expect, it } from 'vitest'
import { cameraChoices } from './cameraDevices'

const device = (kind: MediaDeviceKind, deviceId: string, label: string) => ({ kind, deviceId, label })

describe('cameraChoices', () => {
  it('lists only cameras, using the device name', () => {
    const result = cameraChoices([
      device('videoinput', 'a', 'FaceTime HD Camera'),
      device('audioinput', 'm', 'Microphone'),
      device('videoinput', 'b', 'Logitech C920'),
    ])
    expect(result).toEqual([{ id: 'a', label: 'FaceTime HD Camera' }, { id: 'b', label: 'Logitech C920' }])
  })

  it('numbers cameras whose name is hidden until permission is granted', () => {
    expect(cameraChoices([device('videoinput', 'a', ''), device('videoinput', 'b', '  ')]).map((c) => c.label)).toEqual(['Camera 1', 'Camera 2'])
  })

  it('skips entries without an id', () => {
    expect(cameraChoices([device('videoinput', '', 'Ghost')])).toEqual([])
  })
})
