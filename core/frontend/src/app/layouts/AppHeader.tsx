import { useEffect, useState } from 'react'
import { LuArrowRight, LuBriefcaseBusiness, LuImages, LuLogOut } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { useAuth } from '../../features/auth/authContext'
import { BrandMark, Wordmark } from './BrandMark'
import { ThemeToggle } from './ThemeToggle'

interface Props {
  onHome: () => void
  isHome?: boolean
  onTemplates?: () => void
  onLogin?: () => void
  onGallery?: () => void
  onBusiness?: () => void
}

export function AppHeader({ onHome, isHome = false, onTemplates, onLogin, onGallery, onBusiness }: Props) {
  const { user, signOut, sessionNotice, dismissSessionNotice } = useAuth()
  const [authNotice, setAuthNotice] = useState('')
  const [menuOpen, setMenuOpen] = useState(false)
  const close = () => setMenuOpen(false)

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setMenuOpen(false) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  async function handleSignOut() {
    setAuthNotice('')
    try {
      await signOut()
    } catch (error) {
      setAuthNotice(error instanceof Error ? error.message : 'Unable to sign out. Please try again.')
    }
  }

  return (
    <header className="site-header">
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:rounded-full focus:bg-card focus:px-4 focus:py-2 focus:shadow-card">
        Skip to content
      </a>
      <div className="site-nav">
        <button type="button" onClick={() => { close(); onHome() }} aria-label="Ephemora, return to start" className="group flex min-w-0 cursor-pointer items-center gap-2.5 rounded-lg text-left">
          <BrandMark className="transition-transform duration-200 group-hover:-rotate-3" />
          <Wordmark />
        </button>
        <button
          type="button"
          className="site-menu-btn"
          aria-label={menuOpen ? 'Close menu' : 'Open menu'}
          aria-expanded={menuOpen}
          aria-controls="site-menu"
          onClick={() => setMenuOpen((open) => !open)}
        >
          <span aria-hidden="true" className="site-menu-icon" />
        </button>
        <div id="site-menu" className="site-menu" data-open={menuOpen}>
          <div className="site-actions">
            <ThemeToggle className="site-action site-theme-toggle" />
            {onGallery && <Button variant="ghost" onClick={() => { close(); onGallery() }} className="site-action">
              <LuImages aria-hidden="true" />My gallery
            </Button>}
            {user && onBusiness && <Button variant="ghost" onClick={() => { close(); onBusiness() }} className="site-action">
              <LuBriefcaseBusiness aria-hidden="true" />Business
            </Button>}
            {!user && onLogin && <Button variant="secondary" onClick={() => { close(); onLogin() }} className="site-action">Sign in</Button>}
            {user && <>
              <span className="site-user" title={user.email ?? undefined}>
                <span aria-hidden="true" className="site-avatar">{(user.email ?? '?').charAt(0)}</span>
                <span className="site-user-email">{user.email}</span>
              </span>
              <Button variant="ghost" onClick={() => { close(); void handleSignOut() }} className="site-action">
                <LuLogOut aria-hidden="true" />Sign out
              </Button>
            </>}
            {isHome && onTemplates && <Button onClick={() => { close(); onTemplates() }} className="site-action group/cta">
              Get started
              <LuArrowRight aria-hidden="true" className="transition-transform group-hover/cta:translate-x-0.5" />
            </Button>}
          </div>
        </div>
      </div>
      {sessionNotice && (
        <div role="status" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border bg-blush px-4 py-2.5 text-sm text-foreground sm:px-6 lg:px-10">
          <p className="min-w-0 flex-1">{sessionNotice}</p>
          <span className="flex shrink-0 gap-2">
            {onLogin && <Button size="sm" onClick={() => { dismissSessionNotice(); onLogin() }}>Sign in</Button>}
            <Button size="sm" variant="ghost" onClick={dismissSessionNotice}>Dismiss</Button>
          </span>
        </div>
      )}
      {authNotice && <p role="status" className="px-4 pb-2 text-right text-xs text-muted-foreground sm:px-6 lg:px-10">{authNotice}</p>}
    </header>
  )
}
