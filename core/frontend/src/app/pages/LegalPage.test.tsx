// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { termsOfService, privacyPolicy } from '../../features/legal/legalContent'
import { LegalPage } from './LegalPage'

function setup(document: 'terms' | 'privacy') {
  const handlers = { onHome: vi.fn(), onOpen: vi.fn() }
  render(<LegalPage document={document} {...handlers} />)
  return handlers
}

describe('LegalPage', () => {
  it('shows the document with a numbered heading for every section', () => {
    setup('terms')
    expect(screen.getByRole('heading', { level: 1, name: 'Terms of Service' })).toBeInTheDocument()
    const headings = screen.getAllByRole('heading', { level: 2 })
    expect(headings).toHaveLength(termsOfService.sections.length)
    expect(headings[0]).toHaveTextContent(`1. ${termsOfService.sections[0].heading}`)
  })

  it('says plainly that it is a draft, and lists what is still to be filled in', () => {
    setup('privacy')
    const note = screen.getByRole('note')
    expect(note).toHaveTextContent('Draft for review')
    expect(note).toHaveTextContent('[CONTACT EMAIL]')
  })

  it('shows the privacy policy too, including what is kept on the device', () => {
    setup('privacy')
    expect(screen.getByRole('heading', { level: 1, name: 'Privacy Policy' })).toBeInTheDocument()
    expect(screen.getAllByRole('heading', { level: 2 })).toHaveLength(privacyPolicy.sections.length)
    expect(screen.getByRole('heading', { name: /What stays on your device/ })).toBeInTheDocument()
  })

  it('switches to the other document without leaving the app, and goes home', async () => {
    const user = userEvent.setup()
    const { onOpen, onHome } = setup('terms')
    await user.click(within(screen.getByRole('link', { name: 'Privacy Policy' }).parentElement!).getByRole('link', { name: 'Privacy Policy' }))
    expect(onOpen).toHaveBeenCalledWith('privacy')
    await user.click(screen.getByRole('button', { name: /Back to Ephemora/ }))
    expect(onHome).toHaveBeenCalled()
  })
})
