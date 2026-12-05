import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { LuCheck, LuCopy } from 'react-icons/lu'
import { ConfirmDialog } from '../gallery/Dialogs'
import { contributeUrl } from './contributionLogic'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

interface Props {
  token: string
  enabled: boolean
  busy: boolean
  onRotate: () => void
}

/** The guest link and its QR code. It is separate from the client link: this one adds photos, that one shows them. */
export function ContributeLinkPanel({ token, enabled, busy, onRotate }: Props) {
  const [qr, setQr] = useState('')
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  const [confirming, setConfirming] = useState(false)
  const url = contributeUrl(token, window.location.origin)

  useEffect(() => {
    let active = true
    void QRCode.toDataURL(url, { width: 220, margin: 2 }).then((value) => { if (active) setQr(value) })
    return () => { active = false }
  }, [url])

  return (
    <div className="mt-5 rounded-xl border border-border bg-card p-5 shadow-card" role="region" aria-label="Guest link">
      <h4 className="font-editorial text-xl">Guest link</h4>
      <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
        Guests open this link, make a photo in Ephemora and save it to this event. They sign in with an email code first.
        {enabled ? '' : ' Guest photos are switched off, so the link does not accept photos right now.'}
      </p>
      {qr && <img src={qr} alt="QR code for the guest link" width="220" height="220" className="mx-auto mt-4 rounded-lg ring-1 ring-border" />}
      <div className="mt-4 flex flex-wrap gap-2">
        <Button variant="ink" type="button" onClick={() => void navigator.clipboard.writeText(url).then(() => { setCopied(true); setCopyError(false) }).catch(() => setCopyError(true))}>
          {copied ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}{copied ? 'Link copied' : 'Copy link'}
        </Button>
        <Button variant="destructive-outline" type="button" disabled={busy} onClick={() => setConfirming(true)}>Make a new link…</Button>
      </div>
      {copyError && <p role="alert" className="mt-2 text-xs text-destructive">Could not copy. Select the link below instead.</p>}
      <Input readOnly aria-label="Guest link address" value={url} onFocus={(event) => event.currentTarget.select()} className="mt-3 font-mono text-xs sm:text-xs" />
      {confirming && (
        <ConfirmDialog title="Make a new guest link?" description="The current link and its QR code stop working at once. Anyone who still has them will need the new link. Photos already added stay in the event."
          confirmLabel="Make a new link" danger onClose={() => setConfirming(false)} onConfirm={() => { setConfirming(false); onRotate() }} />
      )}
    </div>
  )
}
