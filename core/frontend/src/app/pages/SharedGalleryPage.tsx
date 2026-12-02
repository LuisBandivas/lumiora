import { useEffect, useState } from 'react'
import { BrandBand, PoweredBy, type Brand } from '../../features/branding/BrandBand'
import { isAppHost } from '../../platform/hosts'

interface SharedImage { id: string; title: string; created_at: string }
interface SharedData { title: string; kind: 'folder' | 'image'; brand: Brand | null; images: SharedImage[] }

/**
 * A page on a custom domain tells the function which host it is served from, so the function can refuse a link that
 * belongs to a different business. Ephemora's own addresses send nothing extra.
 */
export function SharedGalleryPage({ token, host = window.location.hostname }: { token: string; host?: string }) {
  const [data, setData] = useState<SharedData | null>(null)
  const [error, setError] = useState('')
  const endpoint = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/shared-gallery`
  const query = `token=${encodeURIComponent(token)}${isAppHost(host) ? '' : `&host=${encodeURIComponent(host)}`}`
  useEffect(() => {
    const controller = new AbortController()
    fetch(`${endpoint}?${query}`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok) throw new Error(result.error ?? 'This share is unavailable.')
        setData(result as SharedData)
      })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'This share is unavailable.') })
    return () => controller.abort()
  }, [endpoint, query])

  const brand = data?.brand ?? null
  return (
    <section className="gallery-page flex-1 px-4 py-12" aria-labelledby="shared-heading">
      <div className="mx-auto max-w-5xl">
        {brand ? <BrandBand brand={brand} logoSrc={`${endpoint}?${query}&asset=logo`} />
          : <p className="text-xs font-semibold uppercase tracking-[.22em] text-[#a26f65]">Shared from Ephemora</p>}
        <h1 id="shared-heading" className="mt-3 text-4xl">{data?.title ?? 'Shared gallery'}</h1>
        {error ? <p role="alert" className="gallery-state mt-8">{error}</p>
          : !data ? <p role="status" className="gallery-state mt-8">Opening shared images…</p>
          : data.images.length === 0 ? <p className="gallery-state mt-8">This folder has no images right now.</p>
          : (
            <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
              {data.images.map((item) => (
                <figure key={item.id} className="overflow-hidden rounded-2xl border border-line bg-white">
                  <img src={`${endpoint}?${query}&image=${encodeURIComponent(item.id)}&size=thumb`} alt={item.title} loading="lazy" decoding="async" className="aspect-[4/3] w-full bg-canvas object-contain" />
                  <figcaption className="px-4 py-3 font-editorial text-xl">{item.title}</figcaption>
                </figure>
              ))}
            </div>
          )}
        {brand && <PoweredBy />}
      </div>
    </section>
  )
}
