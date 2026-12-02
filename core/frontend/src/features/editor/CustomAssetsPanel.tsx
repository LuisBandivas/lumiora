import { useEffect, useState, type ChangeEvent } from 'react'
import { useAuth } from '../auth/authContext'
import { assetUrl, listCustomAssets, uploadCustomAsset, type AssetKind, type CustomAsset } from './customAssets'
import { createImageSticker } from './overlays'
import type { EditSession } from './useEditSettings'

export function CustomAssetsPanel({ kind, edits, onSelect }: { kind: AssetKind; edits: EditSession; onSelect?: (id: string) => void }) {
  const { user } = useAuth()
  const [assets, setAssets] = useState<CustomAsset[]>([])
  const [message, setMessage] = useState('')
  const [busy, setBusy] = useState(false)
  useEffect(() => {
    if (!user) return
    let active = true
    void listCustomAssets().then((items) => { if (active) setAssets(items.filter((item) => item.kind === kind)) }).catch((error: unknown) => { if (active) setMessage(error instanceof Error ? error.message : 'Could not load your images.') })
    return () => { active = false }
  }, [user, kind])

  async function upload(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setBusy(true)
    setMessage('')
    try { await uploadCustomAsset(file, kind); setAssets((await listCustomAssets()).filter((item) => item.kind === kind)) }
    catch (error) { setMessage(error instanceof Error ? error.message : 'Upload failed.') }
    finally { setBusy(false); event.target.value = '' }
  }

  async function applyAsset(asset: CustomAsset) {
    setBusy(true)
    setMessage('')
    try {
      const url = await assetUrl(asset)
      if (kind === 'background') edits.update({ backgroundUrl: url })
      else {
        const item = createImageSticker(url, asset.name, edits.settings.overlays.length)
        edits.addOverlay(item)
        onSelect?.(item.id)
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not use this image.') }
    finally { setBusy(false) }
  }

  return <div className="rounded-xl border border-line bg-surface p-4"><h3 className="text-sm font-medium">Your {kind === 'background' ? 'backgrounds' : 'stickers'}</h3><p className="mt-1 text-xs text-muted">{kind === 'background' ? 'Use a PNG or WebP image behind your photos.' : 'Use a transparent PNG or WebP sticker.'} Maximum 5 MB.</p>{!user ? <p className="mt-3 text-xs text-muted">Sign in to upload and use your own images.</p> : <><label className="mt-3 inline-block cursor-pointer rounded-full border border-line px-4 py-2 text-sm">Upload {kind}<input type="file" accept="image/png,image/webp" onChange={(event) => void upload(event)} disabled={busy} className="sr-only" /></label><div className="mt-3 flex flex-wrap gap-2">{kind === 'background' && edits.settings.backgroundUrl && <button type="button" onClick={() => edits.update({ backgroundUrl: null })} className="rounded-full border border-line px-3 py-2 text-xs">Remove background</button>}{assets.map((asset) => <button key={asset.id} type="button" disabled={busy} onClick={() => void applyAsset(asset)} className="rounded-full border border-line px-3 py-2 text-xs disabled:opacity-50">{asset.name}</button>)}</div></>}{message && <p role="alert" className="mt-2 text-xs text-red-700">{message}</p>}</div>
}
