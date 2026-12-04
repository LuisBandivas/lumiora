import { describe, expect, it } from 'vitest'
import { templatesIn } from './catalog'
import { namesATemplate, pickSurprise, resolveSelection, selectionUrl } from './useTemplateSelection'

describe('namesATemplate', () => {
  it('is true when the address picks a template, so a saved session leaves the choice alone', () => {
    expect(namesATemplate('?category=frames&template=contact-sheet')).toBe(true)
    expect(namesATemplate('?template=2-cut')).toBe(true)
  })

  it('is false for a bare address or one with only a category', () => {
    expect(namesATemplate('')).toBe(false)
    expect(namesATemplate('?category=frames')).toBe(false)
  })
})

describe('pickSurprise', () => {
  const frames = templatesIn('frames')

  it('stays inside the options it is given', () => {
    for (let i = 0; i < 20; i++) {
      expect(frames.map((t) => t.id)).toContain(pickSurprise(frames, frames[0].id)?.id)
    }
  })

  it('never returns the template already showing, whatever the random number', () => {
    for (const roll of [0, 0.2, 0.5, 0.99, 1]) {
      expect(pickSurprise(frames, frames[2].id, () => roll)?.id).not.toBe(frames[2].id)
    }
  })

  it('can reach every other template', () => {
    // One roll in the middle of each of the (length - 1) equal slices of 0..1 must land on a different template.
    const others = frames.length - 1
    const rolls = Array.from({ length: others }, (_, i) => (i + 0.5) / others)
    const reached = new Set(rolls.map((roll) => pickSurprise(frames, frames[0].id, () => roll)?.id))
    expect(reached.size).toBe(others)
  })

  it('returns the only template when there is nothing else, and nothing for an empty list', () => {
    expect(pickSurprise([frames[0]], frames[0].id)?.id).toBe(frames[0].id)
    expect(pickSurprise([], 'x')).toBeNull()
  })
})

describe('selectionUrl', () => {
  const selection = resolveSelection('?category=frames&template=film-noir')

  it('writes the selection into the creation journey address', () => {
    expect(selectionUrl(selection, '/create')).toBe('/create?category=frames&template=film-noir')
  })

  it('leaves every other page at its own address', () => {
    for (const path of ['/', '/gallery', '/business', '/share/abc', '/invite/abc']) {
      expect(selectionUrl(selection, path)).toBeNull()
    }
  })
})

describe('resolveSelection', () => {
  it('restores a valid category and template', () => {
    const s = resolveSelection('?category=frames&template=film-noir')
    expect(s.category).toBe('frames')
    expect(s.template.id).toBe('film-noir')
    expect(s.notice).toBeNull()
  })

  it('defaults to the photostrips category and its first template with no notice for an empty URL', () => {
    const s = resolveSelection('')
    expect(s.category).toBe('photostrips')
    expect(s.template.id).toBe('2-cut')
    expect(s.notice).toBeNull()
  })

  it('falls back with a notice for an unknown template', () => {
    const s = resolveSelection('?category=frames&template=gone')
    expect(s.category).toBe('frames')
    expect(s.template.category).toBe('frames')
    expect(s.notice).not.toBeNull()
  })

  it('falls back with a notice for an unknown category', () => {
    const s = resolveSelection('?category=gone&template=3-cut')
    expect(s.category).toBe('photostrips')
    expect(s.notice).not.toBeNull()
  })

  it('does not accept a template from a different category', () => {
    const s = resolveSelection('?category=single&template=3-cut')
    expect(s.category).toBe('single')
    expect(s.template.category).toBe('single')
    expect(s.notice).not.toBeNull()
  })
})
