import { BrandMark } from './BrandMark'

export function AppFooter() {
  return (
    <footer className="site-footer">
      <div className="site-footer-inner">
        <div className="site-footer-brand">
          <div className="flex items-center gap-3">
            <BrandMark />
            <p className="font-editorial text-2xl text-white">Ephemora</p>
          </div>
          <p className="mt-3 text-zinc-300">Inspired by ephemeral moments.</p>
        </div>
        <div className="site-footer-note">
          <p className="font-semibold text-white">Made here. Kept by you.</p>
          <p className="mt-2 leading-relaxed text-zinc-300">
            Your photos stay in this browser while you create. Download your finished image or choose Save to gallery to keep it online. Refreshing or closing this page clears your current editing session.
          </p>
        </div>
      </div>
      <div className="site-footer-base">
        <p>© {new Date().getFullYear()} Ephemora</p>
        <p>Made with care, kept in your browser.</p>
      </div>
    </footer>
  )
}
