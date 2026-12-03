import { describe, expect, it } from 'vitest'
import { nextThemePreference, parseThemePreference, resolveTheme } from './theme'

describe('colour theme', () => {
  it('follows the device setting until the person chooses', () => {
    expect(resolveTheme('system', true)).toBe('dark')
    expect(resolveTheme('system', false)).toBe('light')
  })

  it('keeps an explicit choice whatever the device prefers', () => {
    expect(resolveTheme('light', true)).toBe('light')
    expect(resolveTheme('dark', false)).toBe('dark')
  })

  it('cycles through every choice with one button', () => {
    expect(nextThemePreference('system')).toBe('light')
    expect(nextThemePreference('light')).toBe('dark')
    expect(nextThemePreference('dark')).toBe('system')
  })

  it('treats a missing or unknown stored value as system', () => {
    expect(parseThemePreference(null)).toBe('system')
    expect(parseThemePreference('sepia')).toBe('system')
    expect(parseThemePreference('dark')).toBe('dark')
  })
})
