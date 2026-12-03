import type { TimerSeconds } from './usePhotoSession'

/**
 * How long the composition video runs. Each clip was recorded for the timer in force when it was captured, and
 * the timer can change between photos, so the video lasts as long as the longest clip that exists. A shorter clip
 * simply holds its last frame. `fallback` covers sessions restored without per-photo lengths.
 */
export function compositionSeconds(clips: (string | null)[], clipSeconds: (TimerSeconds | null)[], fallback: TimerSeconds): TimerSeconds {
  const lengths = clips.map((clip, index) => (clip ? clipSeconds[index] ?? fallback : 0))
  const longest = Math.max(0, ...lengths)
  return longest === 0 ? fallback : (longest as TimerSeconds)
}
