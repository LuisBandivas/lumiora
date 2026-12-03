import { LuShieldCheck } from 'react-icons/lu'
import { BrandMark, Wordmark } from './BrandMark'

// A slim, light footer so it never competes with the photo on journey screens.
export function AppFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="flex items-center gap-2.5">
          <BrandMark className="size-6 rounded-[7px] [&_svg]:size-3.5" />
          <Wordmark className="text-lg" />
          <span className="hidden text-muted-foreground sm:inline">· Inspired by ephemeral moments.</span>
        </div>
        <p className="flex max-w-xl items-start gap-2 leading-relaxed">
          <LuShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-sage" />
          <span>
            <strong className="font-medium text-foreground">Made here. Kept by you.</strong> Your photos stay in this browser while you create. Download your finished image or choose Save to gallery to keep it online. Refreshing or closing this page clears your current editing session.
          </span>
        </p>
        <p className="text-xs">© {new Date().getFullYear()} Ephemora</p>
      </div>
    </footer>
  )
}
