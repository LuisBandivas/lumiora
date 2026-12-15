// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useAuth } from '../../features/auth/authContext'
import type { AppStep } from '../routes'
import { BottomNav } from './BottomNav'

vi.mock('../../features/auth/authContext', () => ({ useAuth: vi.fn() }))

function setup(step: AppStep, signedIn = false, signOut = vi.fn().mockResolvedValue(undefined)) {
  vi.mocked(useAuth).mockReturnValue({ user: signedIn ? ({ id: 'me', email: 'eva@x.test' } as never) : null, signOut } as never)
  const handlers = { onHome: vi.fn(), onTemplates: vi.fn(), onGallery: vi.fn(), onBusiness: vi.fn(), onLogin: vi.fn() }
  render(<BottomNav step={step} {...handlers} />)
  return { ...handlers, signOut }
}

describe('BottomNav', () => {
  it('offers Home, Create, Gallery and Sign in to a visitor, without Business', async () => {
    const h = setup('home')
    const nav = screen.getByRole('navigation', { name: 'Main' })
    expect(nav).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Business' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Gallery' }))
    await userEvent.click(screen.getByRole('button', { name: 'Sign in' }))
    expect(h.onGallery).toHaveBeenCalled()
    expect(h.onLogin).toHaveBeenCalled()
  })

  it('shows Business and Sign out once signed in', async () => {
    const h = setup('gallery', true)
    await userEvent.click(screen.getByRole('button', { name: 'Business' }))
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(h.onBusiness).toHaveBeenCalled()
    expect(h.signOut).toHaveBeenCalled()
  })

  it('marks the current place, and keeps Create current on every journey step', () => {
    setup('customize')
    expect(screen.getByRole('button', { name: 'Create' })).toHaveAttribute('aria-current', 'page')
    expect(screen.getByRole('button', { name: 'Home' })).not.toHaveAttribute('aria-current')
  })

  it('tells the person when signing out fails', async () => {
    setup('home', true, vi.fn().mockRejectedValue(new Error('Network down')))
    await userEvent.click(screen.getByRole('button', { name: 'Sign out' }))
    expect(await screen.findByRole('status')).toHaveTextContent('Network down')
  })
})
