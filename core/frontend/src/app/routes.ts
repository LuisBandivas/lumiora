import type { JourneyStep } from './journey'

/** Every screen the app can show. Journey steps are the creation flow; the rest sit outside it. */
export type AppStep = JourneyStep | 'home' | 'gallery' | 'share' | 'business' | 'invite' | 'contribute' | 'duet' | 'terms' | 'privacy'
export type OutsideStep = Exclude<AppStep, JourneyStep>

const OUTSIDE: readonly AppStep[] = ['home', 'gallery', 'share', 'business', 'invite', 'contribute', 'duet', 'terms', 'privacy']
export const isOutsideJourney = (step: AppStep): step is OutsideStep => OUTSIDE.includes(step)

export function stepFromPath(path: string): AppStep {
  if (path === '/create') return 'select'
  if (path === '/gallery') return 'gallery'
  if (path === '/business') return 'business'
  if (path === '/terms') return 'terms'
  if (path === '/privacy') return 'privacy'
  if (path.startsWith('/share/')) return 'share'
  if (path.startsWith('/invite/')) return 'invite'
  if (path.startsWith('/contribute/')) return 'contribute'
  if (path === '/duet' || path.startsWith('/duet/')) return 'duet'
  return 'home'
}
