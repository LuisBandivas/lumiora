import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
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
  return <div className="mt-5 rounded-2xl border border-[#d4bca7] bg-[#fff9ef] p-5" role="region" aria-label={`Share ${display}`}>
    <h4 className="font-editorial text-xl">Share {display}</h4>
    <p className="mt-2 text-sm leading-relaxed text-muted">Anyone with this link can view {display}. {label === 'folder' ? 'Photos added later will also be visible.' : ''} The link stays active until you stop sharing.</p>
    {qr && <img src={qr} alt={`QR code for the shared ${display}`} width="220" height="220" className="mx-auto mt-4" />}
    <div className="mt-4 flex flex-wrap gap-2"><button type="button" onClick={() => void navigator.clipboard.writeText(url).then(() => { setCopied(true); setCopyError(false) }).catch(() => setCopyError(true))} className="rounded-full bg-ink px-4 py-2 text-sm text-white">{copied ? 'Link copied' : 'Copy link'}</button><button type="button" onClick={onStop} className="rounded-full border border-line px-4 py-2 text-sm">Stop sharing</button></div>
    {copyError && <p role="alert" className="mt-2 text-xs text-red-700">Could not copy. Select the link below instead.</p>}
    <input readOnly aria-label="Share link" value={url} onFocus={(event) => event.currentTarget.select()} className="mt-3 w-full rounded-lg border border-line bg-white px-3 py-2 text-xs" />
  </div>
}
