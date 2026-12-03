import { useEffect, useState, type ChangeEvent } from 'react'
import { LuImageUp } from 'react-icons/lu'
import { Button, buttonVariants } from '@/components/ui/button'
import { cn } from '@/lib/utils'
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

  return (
    <div className="rounded-xl border border-dashed border-input bg-muted/50 p-4">
      <div className="flex items-start gap-3">
        <span aria-hidden="true" className="grid size-9 shrink-0 place-items-center rounded-lg bg-card text-primary shadow-card"><LuImageUp className="size-4" /></span>
        <div className="min-w-0">
          <h3 className="text-sm font-semibold">Your {kind === 'background' ? 'backgrounds' : 'stickers'}</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-muted-foreground">{kind === 'background' ? 'Use a PNG or WebP image behind your photos.' : 'Use a transparent PNG or WebP sticker.'} Maximum 5 MB.</p>
          {!user && <p className="mt-2 text-xs font-medium text-foreground">Sign in to upload and use your own images.</p>}
        </div>
      </div>
      {user && (
        <>
          <label className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'mt-3 focus-within:ring-[3px] focus-within:ring-ring/35', busy && 'pointer-events-none opacity-50')}>
            Upload {kind}
            <input type="file" accept="image/png,image/webp" onChange={(event) => void upload(event)} disabled={busy} className="sr-only" />
          </label>
          <div className="mt-3 flex flex-wrap gap-2">
            {kind === 'background' && edits.settings.backgroundUrl && <Button variant="ghost" size="sm" onClick={() => edits.update({ backgroundUrl: null })}>Remove background</Button>}
            {assets.map((asset) => <Button key={asset.id} variant="outline" size="sm" disabled={busy} onClick={() => void applyAsset(asset)}>{asset.name}</Button>)}
          </div>
        </>
      )}
      {message && <p role="alert" className="mt-2 text-xs text-destructive">{message}</p>}
    </div>
  )
}
