import { describe, expect, it } from 'vitest'
import { isOutsideJourney, stepFromPath } from './routes'

describe('stepFromPath', () => {
  it('opens the legal pages at their own addresses', () => {
    expect(stepFromPath('/terms')).toBe('terms')
    expect(stepFromPath('/privacy')).toBe('privacy')
  })

  it('keeps the existing addresses', () => {
    expect(stepFromPath('/create')).toBe('select')
    expect(stepFromPath('/gallery')).toBe('gallery')
    expect(stepFromPath('/share/abc')).toBe('share')
    expect(stepFromPath('/invite/abc')).toBe('invite')
    expect(stepFromPath('/contribute/abc')).toBe('contribute')
    expect(stepFromPath('/')).toBe('home')
    expect(stepFromPath('/terms/extra')).toBe('home')
  })

  it('treats the legal pages as outside the five-step journey, so no step bar shows', () => {
    expect(isOutsideJourney('terms')).toBe(true)
    expect(isOutsideJourney('privacy')).toBe(true)
    expect(isOutsideJourney('select')).toBe(false)
  })
})
