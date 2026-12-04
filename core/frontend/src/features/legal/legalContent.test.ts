import { describe, expect, it } from 'vitest'
import { MAX_SAVED_CREATIONS } from '../gallery/galleryApi'
import {
  LEGAL_IS_DRAFT,
  PLACEHOLDERS,
  PRIVACY_VERSION,
  TERMS_VERSION,
  acceptanceRecord,
  legalDocuments,
  privacyPolicy,
  remainingPlaceholders,
  termsOfService,
} from './legalContent'

const textOf = (doc: typeof termsOfService) => doc.sections.flatMap((s) => [s.heading, ...s.paragraphs, ...(s.bullets ?? [])]).join('\n')

describe('legal documents', () => {
  it('give every section a heading and something to read', () => {
    for (const doc of Object.values(legalDocuments)) {
      expect(doc.sections.length).toBeGreaterThan(5)
      for (const section of doc.sections) {
        expect(section.heading.trim().length, doc.id).toBeGreaterThan(0)
        expect(section.paragraphs.length + (section.bullets?.length ?? 0), `${doc.id}: ${section.heading}`).toBeGreaterThan(0)
      }
      expect(new Set(doc.sections.map((s) => s.heading)).size, doc.id).toBe(doc.sections.length)
    }
  })

  it('cover what the product owner asked them to cover', () => {
    const all = `${textOf(termsOfService)}\n${textOf(privacyPolicy)}`
    // Photos stay in the browser unless saved.
    expect(all).toMatch(/stay (on your device|in your browser)/i)
    expect(all).toMatch(/Save to gallery/)
    // Gallery retention, the limit, and account deletion.
    expect(all).toMatch(/keep saved content until you delete it/i)
    expect(all).toContain(`${MAX_SAVED_CREATIONS} creations`)
    expect(all).toMatch(/delete your account/i)
    expect(all).toMatch(/share link/i)
    // The kept-on-device session copy is disclosed.
    expect(all).toMatch(/copy of your (current )?session/i)
  })

  it('only claim what the product does: no ads, no analytics, nothing sold', () => {
    const privacy = textOf(privacyPolicy)
    expect(privacy).toMatch(/do not run ads/)
    expect(privacy).toMatch(/do not use analytics or tracking/)
    expect(privacy).toMatch(/do not sell your data/)
  })

  it('stay in step with the limits in the code', () => {
    expect(textOf(termsOfService)).toContain('25 MB')
    expect(textOf(termsOfService)).toContain('7 days')
  })

  it('use only declared placeholders, so the owner knows everything they have to fill in', () => {
    const declared = new Set<string>(PLACEHOLDERS)
    for (const found of remainingPlaceholders()) expect(declared.has(found), `undeclared placeholder ${found}`).toBe(true)
  })

  it('cannot be called final while any placeholder is left', () => {
    if (remainingPlaceholders().length > 0) expect(LEGAL_IS_DRAFT).toBe(true)
  })

  it('carry a dated version', () => {
    expect(TERMS_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(PRIVACY_VERSION).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(termsOfService.version).toBe(TERMS_VERSION)
    expect(privacyPolicy.version).toBe(PRIVACY_VERSION)
  })
})

describe('acceptanceRecord', () => {
  it('records which versions were agreed to and when', () => {
    const record = acceptanceRecord(new Date('2026-12-04T10:30:00Z'))
    expect(record).toEqual({
      terms_version: TERMS_VERSION,
      privacy_version: PRIVACY_VERSION,
      terms_accepted_at: '2026-12-04T10:30:00.000Z',
    })
  })
})
