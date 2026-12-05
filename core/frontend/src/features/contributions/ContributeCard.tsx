import { useEffect, useState } from 'react'
import { LuCheck, LuUsers } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '../auth/authContext'
import { ContributionError, fetchContributionInfo, uploadContribution, type ContributionInfo } from './participantApi'
import { limitsLine, privacyNotice, saveErrorMessage, stateMessage } from './participantMessages'

interface Props {
  token: string
  templateId: string
  templateName: string
  /** Makes the PNG to save, the same one "Save to gallery" would store. */
  getPng: () => Promise<Blob>
  onLogin: () => void
  /** The person no longer wants to add to this event. */
  onLeave: () => void
}

type Load = { status: 'loading' } | { status: 'error'; message: string } | { status: 'ready'; info: ContributionInfo }

/**
 * Export screen card for someone who arrived through an event's guest link. Making and downloading the photo never
 * depends on it; only saving to the event needs an account, a network and an event that is still open.
 */
export function ContributeCard({ token, templateId, templateName, getPng, onLogin, onLeave }: Props) {
  const { user } = useAuth()
  const [load, setLoad] = useState<Load>({ status: 'loading' })
  const [tick, setTick] = useState(0)
  const [status, setStatus] = useState<'ready' | 'saving' | 'saved' | 'error'>('ready')
  const [message, setMessage] = useState('')
  const userId = user?.id ?? null

  useEffect(() => {
    const controller = new AbortController()
    fetchContributionInfo(token, controller.signal)
      .then((info) => setLoad({ status: 'ready', info }))
      .catch((reason: unknown) => {
        if (controller.signal.aborted) return
        setLoad({ status: 'error', message: reason instanceof ContributionError && reason.status === 404 ? 'This event link is no longer valid. Ask the host for a new one.' : 'Could not check this event. Your photo is safe; try again.' })
      })
    return () => controller.abort()
  }, [token, userId, tick])

  const save = async () => {
    if (!user) { onLogin(); return }
    setStatus('saving')
    setMessage('')
    try {
      const png = await getPng()
      await uploadContribution(token, png, `${templateName} photo`, templateId)
      setStatus('saved')
      setTick((value) => value + 1)
    } catch (error) {
      setMessage(saveErrorMessage(error))
      setStatus('error')
      // A refusal can mean the event changed (full, closed, blocked): look again so the card shows the true state.
      if (error instanceof ContributionError && error.code && error.code !== 'network') setTick((value) => value + 1)
    }
  }

  const info = load.status === 'ready' ? load.info : null
  const blockedMessage = info ? stateMessage(info.state) : null
  const canSave = info !== null && info.state === 'open' && status !== 'saving' && status !== 'saved'

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2"><LuUsers aria-hidden="true" className="size-4 text-primary" />{info ? `Add to ${info.event_name}` : 'Add to the event'}</CardTitle>
        <CardDescription>{info ? limitsLine(info) : 'Checking the event…'}</CardDescription>
      </CardHeader>
      <div className="flex flex-col gap-3">
        {load.status === 'loading' && <p role="status" className="text-sm text-muted-foreground">Checking the event…</p>}
        {load.status === 'error' && (
          <div role="alert" className="text-sm text-destructive">
            <p>{load.message}</p>
            <Button variant="secondary" size="sm" type="button" onClick={() => { setLoad({ status: 'loading' }); setTick((value) => value + 1) }} className="mt-2">Try again</Button>
          </div>
        )}
        {info && (
          <>
            {blockedMessage && status !== 'saved' && <p role="status" className="rounded-xl border border-line bg-surface px-3 py-2 text-sm">{blockedMessage}</p>}
            {info.state === 'open' && (
              <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
                {privacyNotice(info).map((line) => <li key={line}>{line}</li>)}
              </ul>
            )}
            {user && info.state === 'open' && <p className="text-sm text-muted-foreground">You have added {info.my_count} of {info.limits.max_photos_per_account}.</p>}
            <Button variant="secondary" size="lg" type="button" disabled={user ? !canSave : info.state !== 'open'} onClick={() => void save()} className="w-full">
              {status === 'saved' ? <LuCheck aria-hidden="true" /> : null}
              {status === 'saving' ? 'Saving…' : status === 'saved' ? `Added to ${info.event_name}` : user ? `Save to ${info.event_name}` : `Sign in to add to ${info.event_name}`}
            </Button>
            <p role={status === 'error' ? 'alert' : 'status'} className={`text-sm ${status === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>
              {status === 'error' ? message : status === 'saved' ? (info.approve_first ? 'Saved. The host will check it before it appears.' : 'Saved. The host can see it now.') : ''}
            </p>
          </>
        )}
        <Button variant="ghost" size="sm" type="button" onClick={onLeave} className="self-start">I am not adding to this event</Button>
      </div>
    </Card>
  )
}
