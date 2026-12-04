import { LuShieldCheck, LuTrash2 } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { BrandMark, Wordmark } from './BrandMark'

interface Props {
  /** True while photos are being kept on this device, so the person can delete them. */
  hasSavedPhotos?: boolean
  onClearSaved?: () => void
}

// A slim, light footer so it never competes with the photo on journey screens.
export function AppFooter({ hasSavedPhotos = false, onClearSaved }: Props) {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="flex items-center gap-2.5">
          <BrandMark className="size-6 rounded-[7px] [&_svg]:size-3.5" />
          <Wordmark className="text-lg" />
          <span className="hidden text-muted-foreground sm:inline">· Inspired by ephemeral moments.</span>
        </div>
        <div className="flex max-w-xl flex-col gap-2">
          <p className="flex items-start gap-2 leading-relaxed">
            <LuShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-sage" />
            <span>
              <strong className="font-medium text-foreground">Made here. Kept by you.</strong> Your photos never leave your device unless you choose Save to gallery. While you work, a copy is kept in this browser so a refresh does not lose it. It is deleted after 7 days, or whenever you start over or clear it here.
            </span>
          </p>
          {hasSavedPhotos && onClearSaved && (
            <Button variant="ghost" size="sm" onClick={onClearSaved} className="-ml-2 self-start">
              <LuTrash2 aria-hidden="true" />
              Clear saved photos
            </Button>
          )}
        </div>
        <p className="text-xs">© {new Date().getFullYear()} Ephemora</p>
      </div>
    </footer>
  )
}
