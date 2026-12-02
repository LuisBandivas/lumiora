import { useEffect, useState } from 'react'
import { useAuth } from '../../features/auth/authContext'
import { BrandMark } from './BrandMark'

interface Props {
  onHome: () => void
  isHome?: boolean
  onTemplates?: () => void
  onLogin?: () => void
  onGallery?: () => void
  onBusiness?: () => void
}

export function AppHeader({ onHome, isHome = false, onTemplates, onLogin, onGallery, onBusiness }: Props) {
  const { user, signOut } = useAuth()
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
      <a href="#main-content" className="sr-only focus:not-sr-only focus:absolute focus:left-4 focus:top-2 focus:z-50 focus:rounded-full focus:bg-surface focus:px-4 focus:py-2">
        Skip to content
      </a>
      <div className="site-nav">
        <button type="button" onClick={() => { close(); onHome() }} aria-label="Ephemora, return to start" className="site-brand group flex min-w-0 items-center gap-3 rounded-lg text-left">
          <BrandMark />
          <span className="flex min-w-0 flex-col">
            <span className="font-editorial text-xl leading-tight group-hover:text-accent sm:text-2xl">Ephemora</span>
          </span>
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
            {onGallery && <button type="button" onClick={() => { close(); onGallery() }} className="site-link">
              My gallery
            </button>}
            {user && onBusiness && <button type="button" onClick={() => { close(); onBusiness() }} className="site-link">
              Business
            </button>}
            {!user && onLogin && <button type="button" onClick={() => { close(); onLogin() }} className="site-link site-link-muted">Sign in</button>}
            {user && <>
              <span className="site-user" title={user.email ?? undefined}>
                <span aria-hidden="true" className="site-avatar">{(user.email ?? '?').charAt(0)}</span>
                <span className="site-user-email">{user.email}</span>
              </span>
              <button type="button" onClick={() => { close(); void handleSignOut() }} className="site-link site-link-outline">
                Sign out
              </button>
            </>}
            {isHome && onTemplates && <button type="button" onClick={() => { close(); onTemplates() }} className="landing-nav-cta">
              Get started
              <span aria-hidden="true" className="landing-nav-cta-arrow"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M5 12h14" /><path d="m13 6 6 6-6 6" /></svg></span>
            </button>}
          </div>
        </div>
      </div>
      {authNotice && <p role="status" className="px-4 pb-2 text-right text-xs text-muted sm:px-6 lg:px-10">{authNotice}</p>}
    </header>
  )
}
