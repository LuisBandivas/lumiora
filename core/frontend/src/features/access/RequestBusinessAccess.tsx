import { useState, type FormEvent } from 'react'
import { Button } from '@/components/ui/button'
import { Input, Textarea } from '@/components/ui/input'
import { LIMITS, submitBusinessAccessRequest, validateRequest, type BusinessAccess } from '../../platform/workspaces/businessAccessApi'

interface Props {
  access: BusinessAccess
  /** The signed-in account's email, offered as the contact. */
  email: string
  onSubmitted: () => void | Promise<void>
  onGallery: () => void
}

/** What a person without business access sees: the request form, or the state of the request they already sent. */
export function RequestBusinessAccess({ access, email, onSubmitted, onGallery }: Props) {
  const [businessName, setBusinessName] = useState('')
  const [contact, setContact] = useState(email)
  const [intendedUse, setIntendedUse] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  const pending = access.requestStatus === 'pending'

  async function submit(event: FormEvent) {
    event.preventDefault()
    const input = { businessName: businessName.trim(), contact: contact.trim(), intendedUse: intendedUse.trim() }
    const problem = validateRequest(input)
    if (problem) { setError(problem); return }
    setBusy(true)
    setError('')
    try {
      await submitBusinessAccessRequest(input)
      await onSubmitted()
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : 'Could not send your request. Please try again.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="mx-auto w-full max-w-xl">
      <p className="text-xs font-semibold uppercase tracking-[.22em] text-primary">Business</p>
      <h1 id="business-heading" className="mt-3 text-3xl sm:text-4xl">{pending ? 'Your request is being reviewed' : 'Request business access'}</h1>

      {pending ? (
        <div role="status" className="mt-3 text-muted-foreground">
          <p>We have your request. Business workspaces are opened by approval for now, and the result will show here when we have decided.</p>
          <p className="mt-3 text-sm">Your personal gallery works as usual while you wait.</p>
        </div>
      ) : (
        <>
          <p className="mt-3 text-muted-foreground">Business workspaces let you invite operators, run an event for each booking, collect its photos in a shared gallery and send clients a link. For now we open them to approved businesses. Tell us a little about yours.</p>
          {access.requestStatus === 'declined' && (
            <div role="status" className="mt-4 rounded-lg border border-border bg-muted p-3 text-sm">
              <p className="font-medium">Your last request was not approved.</p>
              {access.reason && <p className="mt-1 text-muted-foreground">{access.reason}</p>}
              <p className="mt-1 text-muted-foreground">You are welcome to send a new request with more detail.</p>
            </div>
          )}
          <form onSubmit={(event) => void submit(event)} className="mt-6 flex flex-col gap-4" noValidate>
            <label className="text-sm font-medium">Business name
              <Input value={businessName} onChange={(event) => setBusinessName(event.target.value)} maxLength={LIMITS.businessName} placeholder="For example, Golden Hour Booths" className="mt-1 w-full" />
            </label>
            <label className="text-sm font-medium">How can we reach you?
              <Input value={contact} onChange={(event) => setContact(event.target.value)} maxLength={LIMITS.contact} placeholder="Email address or phone number" className="mt-1 w-full" />
            </label>
            <div>
              <label htmlFor="access-use" className="text-sm font-medium">How will you use Ephemora?</label>
              <Textarea id="access-use" aria-describedby="access-use-count" value={intendedUse} onChange={(event) => setIntendedUse(event.target.value)} maxLength={LIMITS.intendedUse} rows={4} placeholder="For example, weddings and corporate events, with two operators" className="mt-1 w-full" />
              <span id="access-use-count" className="mt-1 block text-xs text-muted-foreground">{intendedUse.length} of {LIMITS.intendedUse} characters</span>
            </div>
            {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
            <div>
              <Button size="lg" type="submit" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</Button>
            </div>
          </form>
        </>
      )}
      <p className="mt-6 text-sm text-muted-foreground">Looking for your own photos? <Button variant="link" onClick={onGallery} className="h-auto">Go to My gallery</Button></p>
    </div>
  )
}
