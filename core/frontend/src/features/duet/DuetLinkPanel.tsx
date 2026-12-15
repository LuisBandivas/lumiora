import { useEffect, useState } from 'react'
import QRCode from 'qrcode'
import { LuCheck, LuCopy, LuShare2 } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { duetLink } from './duetApi'

/** The invitation for the second person: a link, a QR code, and the device's share sheet when it has one. */
export function DuetLinkPanel({ token }: { token: string }) {
  const [qr, setQr] = useState('')
  const [copied, setCopied] = useState(false)
  const [message, setMessage] = useState('')
  const url = duetLink(token)
  const canShare = typeof navigator.share === 'function'

  useEffect(() => {
    let active = true
    void QRCode.toDataURL(url, { width: 220, margin: 2 }).then((value) => { if (active) setQr(value) })
    return () => { active = false }
  }, [url])

  const copy = () => navigator.clipboard.writeText(url).then(
    () => { setCopied(true); setMessage('') },
    () => setMessage('Could not copy. Select the link below instead.'),
  )
  const share = () => navigator.share({ title: 'A duet frame for you', text: 'I filled my half of a frame. Add yours?', url }).catch((error: unknown) => {
    // Closing the share sheet is a choice, not a failure.
    if (!(error instanceof DOMException && error.name === 'AbortError')) setMessage('The share sheet could not open. Copy the link instead.')
  })

  return (
    <div className="flex flex-col gap-3" role="region" aria-label="Invitation link">
      <p className="text-sm text-muted-foreground">Only a signed-in person with this link can add the other half. The first person to complete it gets the frame, so send it to one person.</p>
      {qr && <img src={qr} alt="QR code for the duet frame link" width="220" height="220" className="mx-auto rounded-lg ring-1 ring-border" />}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onClick={() => void copy()}>
          {copied ? <LuCheck aria-hidden="true" /> : <LuCopy aria-hidden="true" />}{copied ? 'Link copied' : 'Copy link'}
        </Button>
        {canShare && <Button variant="secondary" onClick={() => void share()}><LuShare2 aria-hidden="true" />Share</Button>}
      </div>
      <p role="status" className="min-h-4 text-xs text-destructive">{message}</p>
      <Input readOnly aria-label="Duet frame link" value={url} onFocus={(event) => event.currentTarget.select()} className="font-mono text-xs sm:text-xs" />
    </div>
  )
}
