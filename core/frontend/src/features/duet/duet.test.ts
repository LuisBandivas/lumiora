// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest'
import { findTemplate, templates, templatesIn } from '../templates/catalog'
import { defaultEdits } from '../editor/useEditSettings'
import { editsFromDuet, lookFromEdits } from './duetApi'
import { forgetJoin, forgetDuet, joiningDuet, pendingDuet, rememberDuet, rememberJoin, tokenFromDuetPath } from './pendingDuet'

const token = '123e4567-e89b-42d3-a456-426614174000'

describe('the duet templates', () => {
  it('are the Duet tab, and every one has exactly two photos: one for each person', () => {
    const duets = templates.filter((t) => t.duet)
    expect(duets.length).toBeGreaterThan(1)
    expect(duets.map((t) => t.id)).toEqual(templatesIn('duet').map((t) => t.id))
    duets.forEach((t) => expect(t.photoCount, t.id).toBe(2))
  })

  it('keep the first duet frame, so existing frames and links still open', () => {
    expect(findTemplate('duet-frame')?.category).toBe('duet')
    expect(templatesIn('duet')[0].id).toBe('duet-frame')
  })
})

describe('what a first person shares with their partner', () => {
  it('is only the frame, filter, caption, caption font, orientation and frame style', () => {
    const look = lookFromEdits({
      ...defaultEdits, frameId: 'pink', filterId: 'warm', caption: 'Us', captionFontId: 'serif',
      backgroundUrl: 'blob:private', overlays: [{ id: 'x' } as never],
    })
    expect(look).toEqual({ frameId: 'pink', filterId: 'warm', caption: 'Us', captionFontId: 'serif', rotated: false, frameStyleId: 'bare' })
  })

  it('arrives as full edits with no stickers or background, even from a hand-made frame', () => {
    const edits = editsFromDuet({ edits: { frameId: 'pink', caption: 'x'.repeat(100), overlays: [1], backgroundUrl: 'https://evil' } as never })
    expect(edits.overlays).toEqual([])
    expect(edits.backgroundUrl).toBeNull()
    expect(edits.caption).toHaveLength(30)
    expect(edits.captionFontId).toBe('default')
  })
})

describe('remembering a duet link', () => {
  beforeEach(() => { forgetDuet(); forgetJoin() })

  it('keeps a valid token for this tab and forgets it on request', () => {
    expect(pendingDuet()).toBeNull()
    rememberDuet(token)
    expect(pendingDuet()).toBe(token)
    forgetDuet()
    expect(pendingDuet()).toBeNull()
  })

  it('keeps the frame being completed separate from the link that was opened', () => {
    rememberDuet(token)
    rememberJoin(token)
    forgetDuet()
    expect(joiningDuet()).toBe(token)
  })

  it('ignores a stored value that is not a token', () => {
    window.sessionStorage.setItem('ephemora.pendingDuet', 'not-a-token')
    expect(pendingDuet()).toBeNull()
  })

  it('reads the token from /duet/<token> only', () => {
    expect(tokenFromDuetPath(`/duet/${token}`)).toBe(token)
    expect(tokenFromDuetPath(`/duet/${token}/`)).toBe(token)
    expect(tokenFromDuetPath('/duet')).toBeNull()
    expect(tokenFromDuetPath('/duet/nope')).toBeNull()
  })
})
