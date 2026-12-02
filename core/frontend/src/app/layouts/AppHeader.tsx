import { useEffect, useState } from 'react'
import { useAuth } from '../../features/auth/authContext'
import { BrandMark } from './BrandMark'

interface Props {
  onHome: () => void
  isHome?: boolean
  onTemplates?: () => void
  onLogin?: () => void
  onGallery?: () => void
}

export function AppHeader({ onHome, isHome = false, onTemplates, onLogin, onGallery }: Props) {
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
        <button type="button" onClick={() => { close(); onHome() }} aria-label="Ephemora, return to start" className="group flex min-w-0 items-center gap-3 rounded-xl text-left">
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
          {isHome && <nav aria-label="Main navigation" className="landing-nav-links">
            <a href="#how-it-works" onClick={close}>How it works</a>
            <a href="#templates" onClick={close}>Templates</a>
          </nav>}
          <div className="site-actions">
            {onGallery && <button type="button" onClick={() => { close(); onGallery() }} className="site-link">My gallery</button>}
            {!user && onLogin && <button type="button" onClick={() => { close(); onLogin() }} className="site-link site-link-muted">Sign in</button>}
            {user && <>
              <span className="site-user-email" title={user.email ?? undefined}>{user.email}</span>
              <button type="button" onClick={() => { close(); void handleSignOut() }} className="site-link site-link-outline">Sign out</button>
            </>}
            <p className="site-privacy-pill" title="Photos stay here until you choose to save online">
              <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-sage" />
              <span className="xl:hidden">Private by default</span>
              <span className="hidden xl:inline">Photos stay here until you choose to save online</span>
            </p>
            {isHome && onTemplates && <button type="button" onClick={() => { close(); onTemplates() }} className="landing-nav-cta">Get started <span aria-hidden="true">↗</span></button>}
          </div>
        </div>
      </div>
      {authNotice && <p role="status" className="px-4 pb-2 text-right text-xs text-muted sm:px-6 lg:px-10">{authNotice}</p>}
    </header>
  )
}
