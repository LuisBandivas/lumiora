export interface CameraChoice {
  id: string
  label: string
}

/**
 * The cameras a person can pick from. Browsers only reveal device names after permission is granted, so before
 * that (or when a name is blank) a numbered fallback is used. Audio devices and speakers are ignored.
 */
export function cameraChoices(devices: Pick<MediaDeviceInfo, 'kind' | 'deviceId' | 'label'>[]): CameraChoice[] {
  return devices
    .filter((device) => device.kind === 'videoinput' && device.deviceId)
    .map((device, index) => ({ id: device.deviceId, label: device.label.trim() || `Camera ${index + 1}` }))
}
