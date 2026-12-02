import { useEffect, useState } from 'react'

interface SharedImage { id: string; title: string; created_at: string }
interface SharedData { title: string; kind: 'folder' | 'image'; images: SharedImage[] }

export function SharedGalleryPage({ token }: { token: string }) {
  const [data, setData] = useState<SharedData | null>(null)
  const [error, setError] = useState('')
  const endpoint = `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/shared-gallery`
  useEffect(() => {
    const controller = new AbortController()
    fetch(`${endpoint}?token=${encodeURIComponent(token)}`, { signal: controller.signal, cache: 'no-store' })
      .then(async (response) => {
        const result = await response.json()
        if (!response.ok) throw new Error(result.error ?? 'This share is unavailable.')
        setData(result as SharedData)
      })
      .catch((reason: unknown) => { if (!controller.signal.aborted) setError(reason instanceof Error ? reason.message : 'This share is unavailable.') })
    return () => controller.abort()
  }, [endpoint, token])
  return <section className="gallery-page flex-1 px-4 py-12" aria-labelledby="shared-heading"><div className="mx-auto max-w-5xl"><p className="text-xs font-semibold uppercase tracking-[.22em] text-[#a26f65]">Shared from Ephemora</p><h1 id="shared-heading" className="mt-3 text-4xl">{data?.title ?? 'Shared gallery'}</h1>{error ? <p role="alert" className="gallery-state mt-8">{error}</p> : !data ? <p role="status" className="gallery-state mt-8">Opening shared images…</p> : data.images.length === 0 ? <p className="gallery-state mt-8">This folder has no images right now.</p> : <div className="mt-8 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">{data.images.map((item) => <figure key={item.id} className="overflow-hidden rounded-2xl border border-line bg-white"><img src={`${endpoint}?token=${encodeURIComponent(token)}&image=${encodeURIComponent(item.id)}&size=thumb`} alt={item.title} loading="lazy" decoding="async" className="aspect-[4/3] w-full bg-canvas object-contain" /><figcaption className="px-4 py-3 font-editorial text-xl">{item.title}</figcaption></figure>)}</div>}</div></section>
}
