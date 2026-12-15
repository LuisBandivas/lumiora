import { useState, type ReactNode } from 'react'
import { LuBriefcaseBusiness, LuCirclePlus, LuHouse, LuImages, LuLogIn, LuLogOut } from 'react-icons/lu'
import { cn } from '@/lib/utils'
import { useAuth } from '../../features/auth/authContext'
import { isOutsideJourney, type AppStep } from '../routes'

interface Props {
  step: AppStep
  onHome: () => void
  onTemplates: () => void
  onGallery: () => void
  onBusiness: () => void
  onLogin: () => void
}

interface ItemProps {
  label: string
  icon: ReactNode
  active?: boolean
  onClick: () => void
}

function NavItem({ label, icon, active = false, onClick }: ItemProps) {
  return (
    <li className="flex min-w-0 flex-1">
      <button
        type="button"
        onClick={onClick}
        aria-current={active ? 'page' : undefined}
        className={cn(
          'flex min-h-14 w-full cursor-pointer flex-col items-center justify-center gap-0.5 px-1 text-[0.6875rem] font-medium transition-colors focus-visible:outline-none focus-visible:ring-[3px] focus-visible:ring-inset focus-visible:ring-ring/35',
          active ? 'text-primary' : 'text-muted-foreground hover:text-foreground',
        )}
      >
        <span
          aria-hidden="true"
          className={cn('grid h-7 w-12 place-items-center rounded-full text-[1.25rem] transition-colors', active && 'bg-blush')}
        >
          {icon}
        </span>
        <span className="max-w-full truncate">{label}</span>
      </button>
    </li>
  )
}

/**
 * Phone navigation. From the md breakpoint the header carries these actions instead (see AppHeader), so this bar
 * is hidden there. It is fixed to the bottom edge, where a thumb reaches it; --bottom-nav-h tells the page and
 * the journey action bar how much room to leave.
 */
export function BottomNav({ step, onHome, onTemplates, onGallery, onBusiness, onLogin }: Props) {
  const { user, signOut } = useAuth()
  const [problem, setProblem] = useState('')

  async function handleSignOut() {
    setProblem('')
    try {
      await signOut()
    } catch (error) {
      setProblem(error instanceof Error ? error.message : 'Unable to sign out. Please try again.')
    }
  }

  return (
    <div className="fixed inset-x-0 bottom-0 z-40 md:hidden">
      {problem && <p role="status" className="m-0 border-t border-border bg-blush px-4 py-2 text-center text-xs text-foreground">{problem}</p>}
      <nav
        aria-label="Main"
        className="border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] shadow-[0_-6px_20px_-12px_var(--elev-print)] backdrop-blur-md"
      >
        <ul className="m-0 flex list-none p-0">
          <NavItem label="Home" icon={<LuHouse />} active={step === 'home'} onClick={onHome} />
          <NavItem label="Create" icon={<LuCirclePlus />} active={!isOutsideJourney(step)} onClick={onTemplates} />
          <NavItem label="Gallery" icon={<LuImages />} active={step === 'gallery'} onClick={onGallery} />
          {user && <NavItem label="Business" icon={<LuBriefcaseBusiness />} active={step === 'business'} onClick={onBusiness} />}
          {user
            ? <NavItem label="Sign out" icon={<LuLogOut />} onClick={() => void handleSignOut()} />
            : <NavItem label="Sign in" icon={<LuLogIn />} onClick={onLogin} />}
        </ul>
      </nav>
    </div>
  )
}
