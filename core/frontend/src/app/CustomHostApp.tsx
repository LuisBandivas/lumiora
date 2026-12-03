import { SharedGalleryPage } from './pages/SharedGalleryPage'

/**
 * What a business's custom domain serves: client share pages and nothing else. There is no header, sign-in, gallery or
 * Business page here, and no account or workspace data is loaded.
 */
export function CustomHostApp({ pathname, host }: { pathname: string; host: string }) {
  return (
    <div className="flex min-h-screen flex-col">
      <main id="main-content" className="flex flex-1 flex-col">
        {pathname.startsWith('/share/') ? (
          <SharedGalleryPage token={pathname.slice('/share/'.length)} host={host} />
        ) : (
          <section className="gallery-page flex flex-1 items-center justify-center px-4 py-12" aria-labelledby="custom-host-heading">
            <div className="max-w-md text-center">
              <h1 id="custom-host-heading" className="text-3xl">This address only shows shared galleries</h1>
              <p className="mt-3 text-muted-foreground">Open the link you were sent to see the photos.</p>
            </div>
          </section>
        )}
      </main>
    </div>
  )
}
