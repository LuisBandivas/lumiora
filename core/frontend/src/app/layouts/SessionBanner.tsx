import { LuHistory, LuTriangleAlert } from 'react-icons/lu'
import { Button } from '@/components/ui/button'

interface Props {
  /** When the restored session was saved, or null when nothing was restored this visit. */
  restoredAt: number | null
  /** Set when the session could not be kept for the next visit. */
  problem: string | null
  /** Whether the person is already inside the five steps; if not, offer a way back into them. */
  inJourney: boolean
  onContinue: () => void
  onStartOver: () => void
  onDismiss: () => void
}

const when = (time: number) => new Date(time).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' })

/** Tells the person their photos from a previous visit are back (and lets them start fresh), or that saving failed. */
export function SessionBanner({ restoredAt, problem, inJourney, onContinue, onStartOver, onDismiss }: Props) {
  if (problem) {
    return (
      <div role="status" className="border-b border-border bg-blush px-4 py-2.5 text-sm text-foreground sm:px-6 lg:px-10">
        <p className="flex items-start gap-2"><LuTriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />{problem}</p>
      </div>
    )
  }
  if (restoredAt === null) return null
  return (
    <div role="status" className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b border-border bg-blush px-4 py-2.5 text-sm text-foreground sm:px-6 lg:px-10">
      <p className="flex min-w-0 flex-1 items-start gap-2">
        <LuHistory aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
        <span>Welcome back. Your photos from {when(restoredAt)} are still here, kept on this device only.</span>
      </p>
      <span className="flex shrink-0 flex-wrap gap-2">
        {!inJourney && <Button size="sm" onClick={onContinue}>Continue</Button>}
        <Button size="sm" variant="secondary" onClick={onStartOver}>Start over</Button>
        <Button size="sm" variant="ghost" onClick={onDismiss}>Dismiss</Button>
      </span>
    </div>
  )
}
