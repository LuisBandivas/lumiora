import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { LuCheck, LuCopy } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { shareUrl } from '../domains/domainLogic'

/**
 * `display` is the wording shown to people; `label` still decides the folder-specific note. `customHost` is the
 * workspace's verified custom domain, when it has one: the link and QR code then use it.
 */
export function SharePanel({ token, label, onStop, display = label, customHost = null }: { token: string; label: string; onStop: () => void; display?: string; customHost?: string | null }) {
  const [qr, setQr] = useState('')
  const [copied, setCopied] = useState(false)
  const [copyError, setCopyError] = useState(false)
  const url = shareUrl(token, window.location.origin, customHost)
  useEffect(() => {
    let active = true
    void QRCode.toDataURL(url, { width: 220, margin: 2 }).then((value) => { if (active) setQr(value) })
    return () => { active = false }
  }, [url])
  return <div className="mt-5 rounded-xl border border-border bg-card p-5 shadow-card" role="region" aria-label={`Share ${display}`}>
    <h4 className="font-editorial text-xl">Share {display}</h4>
    <p className="mt-2 text-sm leading-relaxed text-muted-foreground">Anyone with this link can view {display}. {label === 'folder' ? 'Photos added later will also be visible.' : ''} The link stays active until you stop sharing.</p>
    {qr && <img src={qr} alt={`QR code for the shared ${display}`} width="220" height="220" className="mx-auto mt-4 rounded-lg ring-1 ring-border" />}
    <div className="mt-4 flex flex-wrap gap-2">
      <Button variant="ink" onClick={() => void navigator.clipboard.writeText(url).then(() => { setCopied(true); setCopyError(false) }).catch(() => setCopyError(true))}>
        {copied ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}{copied ? 'Link copied' : 'Copy link'}
      </Button>
      <Button variant="destructive-outline" onClick={onStop}>Stop sharing</Button>
    </div>
    {copyError && <p role="alert" className="mt-2 text-xs text-destructive">Could not copy. Select the link below instead.</p>}
    <Input readOnly aria-label="Share link" value={url} onFocus={(event) => event.currentTarget.select()} className="mt-3 font-mono text-xs sm:text-xs" />
  </div>
}
