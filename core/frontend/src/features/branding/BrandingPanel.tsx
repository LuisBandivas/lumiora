import { useCallback, useEffect, useState, type ChangeEvent, type FormEvent } from 'react'
import { can } from '../../platform/workspaces/permissions'
import type { Workspace } from '../../platform/workspaces/workspacesApi'
import { BrandBand, PoweredBy } from './BrandBand'
import { getBranding, logoUrl, removeLogo, saveBranding, uploadLogo, type BrandingSettings } from './brandingApi'
import { normalizeAccent, validateLogoFile, WELCOME_MAX } from './brandingLogic'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/input'

type Notice = { tone: 'ok' | 'error'; text: string }
const FALLBACK_PICKER_COLOUR = '#a26f65'

/** Logo, accent colour and welcome message for a business's client links, with a live preview of what clients see. */
export function BrandingPanel({ workspace }: { workspace: Workspace }) {
  const editable = can(workspace.role, 'branding.manage')
  const [saved, setSaved] = useState<BrandingSettings | null>(null)
  const [loadError, setLoadError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [accentText, setAccentText] = useState('')
  const [welcome, setWelcome] = useState('')
  const [logoSrc, setLogoSrc] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)

  const refreshLogo = useCallback(async (hasLogo: boolean) => {
    setLogoSrc(hasLogo ? await logoUrl(workspace.id).catch(() => null) : null)
  }, [workspace.id])

  useEffect(() => {
    if (!editable) return
    let active = true
    getBranding(workspace.id)
      .then(async (settings) => {
        if (!active) return
        setSaved(settings)
        setAccentText(settings.accent ?? '')
        setWelcome(settings.welcome ?? '')
        setLoadError('')
        const url = settings.hasLogo ? await logoUrl(workspace.id).catch(() => null) : null
        if (active) setLogoSrc(url)
      })
      .catch((reason: unknown) => { if (active) setLoadError(reason instanceof Error ? reason.message : 'Could not load branding.') })
    return () => { active = false }
  }, [editable, workspace.id, reloadTick])

  if (!editable) {
    return (
      <section aria-labelledby="branding-heading">
        <h2 id="branding-heading" className="text-xl">Client page branding</h2>
        <p className="mt-2 text-sm text-muted-foreground">Only owners and admins can change branding.</p>
      </section>
    )
  }
  if (loadError) {
    return (
      <section aria-labelledby="branding-heading" role="alert">
        <h2 id="branding-heading" className="text-xl">Client page branding</h2>
        <p className="mt-2 text-sm text-muted-foreground">{loadError}</p>
        <Button type="button" onClick={() => setReloadTick((tick) => tick + 1)} className="mt-3">Try again</Button>
      </section>
    )
  }
  if (!saved) return <p role="status" className="text-sm text-muted-foreground">Loading branding…</p>

  const accent = normalizeAccent(accentText)
  const accentInvalid = accent === 'invalid'
  const message = welcome.trim() || null
  const changed = !accentInvalid && (accent !== saved.accent || message !== saved.welcome)

  async function run(work: () => Promise<void>, success: string) {
    setBusy(true)
    setNotice(null)
    try {
      await work()
      setNotice({ tone: 'ok', text: success })
    } catch (error) {
      setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Something went wrong. Please try again.' })
    } finally {
      setBusy(false)
    }
  }

  const submit = (event: FormEvent) => {
    event.preventDefault()
    if (!changed || accentInvalid) return
    void run(async () => { await saveBranding(workspace.id, accent, message); setSaved({ ...saved!, accent, welcome: message }) }, 'Branding saved.')
  }

  const chooseLogo = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const problem = validateLogoFile(file)
    if (problem) { setNotice({ tone: 'error', text: problem }); return }
    void run(async () => { await uploadLogo(workspace.id, file); setSaved({ ...saved!, hasLogo: true }); await refreshLogo(true) }, 'Logo updated.')
  }

  const dropLogo = () => void run(async () => { await removeLogo(workspace.id); setSaved({ ...saved!, hasLogo: false }); setLogoSrc(null) }, 'Logo removed.')

  const previewAccent = accentInvalid ? null : accent
  return (
    <section aria-labelledby="branding-heading">
      <h2 id="branding-heading" className="text-xl">Client page branding</h2>
      <p className="mt-1 text-sm text-muted-foreground">Clients who open one of your links see your logo, name and colour. Ephemora is still credited on every page.</p>

      {notice && <p role={notice.tone === 'error' ? 'alert' : 'status'} className={`mt-3 rounded-xl border px-4 py-3 text-sm ${notice.tone === 'error' ? 'border-destructive/30 bg-destructive/10 text-destructive' : 'border-line bg-surface text-ink'}`}>{notice.text}</p>}

      <form onSubmit={submit} className="mt-4 space-y-4">
        <div>
          <span className="block text-sm font-medium">Accent colour</span>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <input type="color" aria-label="Pick a colour" value={previewAccent ?? FALLBACK_PICKER_COLOUR} onChange={(event) => setAccentText(event.target.value)} className="h-11 w-14 cursor-pointer rounded border border-line bg-surface p-1 sm:h-10" />
            <label className="text-sm">
              <span className="sr-only">Accent colour (hex)</span>
              <Input aria-label="Accent colour (hex)" value={accentText} onChange={(event) => setAccentText(event.target.value)} placeholder="#a26f65" maxLength={7} spellCheck={false} aria-invalid={accentInvalid} aria-describedby="accent-help" className="w-32 font-mono" />
            </label>
            <Button variant="secondary" size="sm" type="button" onClick={() => setAccentText('')} disabled={!accentText}>Use Ephemora colour</Button>
          </div>
          <p id="accent-help" className={`mt-1 text-sm ${accentInvalid ? 'text-destructive' : 'text-muted-foreground'}`}>
            {accentInvalid ? 'Use a six-digit hex colour such as #a26f65, or leave it empty.' : 'Colours the header band. Text on it switches between black and white so it stays readable.'}
          </p>
        </div>

        <label className="block text-sm font-medium">Welcome message
          <Textarea value={welcome} onChange={(event) => setWelcome(event.target.value)} maxLength={WELCOME_MAX} rows={3} placeholder="Optional, for example: Thanks for celebrating with us" className="mt-1 w-full" />
        </label>
        <p className="-mt-3 text-right text-xs text-muted-foreground">{`${welcome.length} / ${WELCOME_MAX}`}</p>

        <Button size="lg" type="submit" disabled={busy || !changed}>{busy ? 'Saving…' : 'Save branding'}</Button>
      </form>

      <div className="mt-6">
        <label htmlFor="logo-file" className="block text-sm font-medium">Logo</label>
        <p className="text-sm text-muted-foreground">PNG, JPEG or WebP, up to 1 MB. A new file replaces the old one.</p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <input id="logo-file" type="file" accept="image/png,image/jpeg,image/webp" disabled={busy} onChange={chooseLogo} className="text-sm" />
          {saved.hasLogo && <Button variant="destructive-outline" size="sm" type="button" onClick={dropLogo} disabled={busy}>Remove logo</Button>}
        </div>
      </div>

      <section aria-label="Preview of a client link" className="mt-6 rounded-2xl border border-line bg-canvas p-4">
        <p className="mb-3 text-xs font-semibold uppercase tracking-[.22em] text-muted-foreground">Preview</p>
        <BrandBand brand={{ name: workspace.name, accent: previewAccent, welcome: message, hasLogo: saved.hasLogo }} logoSrc={logoSrc} />
        <p className="mt-3 text-2xl">Your event name</p>
        <div className="mt-3 grid grid-cols-3 gap-2" aria-hidden="true">
          {[0, 1, 2].map((tile) => <div key={tile} className="aspect-[4/3] rounded-xl border border-line bg-surface" />)}
        </div>
        <PoweredBy />
      </section>
    </section>
  )
}
