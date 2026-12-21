import { useCallback, useEffect, useState } from 'react'
import { LuCheck, LuCloudUpload, LuHeart, LuImageDown, LuTrash2 } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useAuth } from '../../features/auth/authContext'
import { CompositionPreview } from '../../features/editor/CompositionPreview'
import { downloadBlob } from '../../features/export/downloadBlob'
import { ConfirmDialog } from '../../features/gallery/Dialogs'
import { findTemplate } from '../../features/templates/catalog'
import { shapeTemplate } from '../../features/templates/shape'
import { DuetError, deleteDuet, duetErrorMessage, editsFromDuet, fetchDuet, fetchDuetImage, listMyDuets, saveDuetToGallery, type DuetInfo, type DuetSummary } from '../../features/duet/duetApi'
import { DuetLinkPanel } from '../../features/duet/DuetLinkPanel'
import { forgetDuet, rememberDuet } from '../../features/duet/pendingDuet'

interface Props {
  /** The frame in the address, or null for the list of this person's frames. */
  token: string | null
  onLogin: () => void
  /** The second person chose to add their photo. `half` is the first person's photo. */
  onJoin: (info: DuetInfo, half: Blob) => void
  onOpen: (token: string) => void
  onStart: () => void
  onList: () => void
}

type Load<T> = { status: 'loading' } | { status: 'error'; message: string; code?: string } | { status: 'ready'; value: T }

const shell = 'mx-auto flex w-full max-w-3xl flex-1 flex-col gap-5 px-4 py-8 sm:px-6 sm:py-12'

/** Everything a duet frame link opens: sign-in, the invitation, a frame waiting for its partner, the finished frame, and the list. */
export function DuetPage({ token, onLogin, onJoin, onOpen, onStart, onList }: Props) {
  const { user } = useAuth()

  // A sign-in redirect (for example Google) loses the address; remember the frame so the app can bring the person back.
  useEffect(() => {
    if (token) rememberDuet(token)
    return () => forgetDuet()
  }, [token])

  if (!user) {
    return (
      <section aria-labelledby="duet-heading" className={shell}>
        <h1 id="duet-heading" className="text-[2rem] leading-[1.05] sm:text-[2.75rem]">{token ? 'A frame for two' : 'Duet frames'}</h1>
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2"><LuHeart aria-hidden="true" className="size-4 text-primary" />Sign in to continue</CardTitle>
            <CardDescription>Duet frames are made by two signed-in people, so each half stays with the person it belongs to.</CardDescription>
          </CardHeader>
          <Button size="lg" onClick={onLogin} className="w-full sm:w-auto">Sign in or create an account</Button>
        </Card>
      </section>
    )
  }
  return token ? <FramePage key={token} token={token} onJoin={onJoin} onList={onList} /> : <FrameList onOpen={onOpen} onStart={onStart} />
}

function FrameList({ onOpen, onStart }: { onOpen: (token: string) => void; onStart: () => void }) {
  const [load, setLoad] = useState<Load<DuetSummary[]>>({ status: 'loading' })
  useEffect(() => {
    let current = true
    listMyDuets().then((value) => { if (current) setLoad({ status: 'ready', value }) }, (error: unknown) => { if (current) setLoad({ status: 'error', message: duetErrorMessage(error) }) })
    return () => { current = false }
  }, [])
  return (
    <section aria-labelledby="duet-heading" className={shell}>
      <h1 id="duet-heading" className="text-[2rem] leading-[1.05] sm:text-[2.75rem]">My duet frames</h1>
      {load.status === 'loading' && <p role="status" className="text-sm text-muted-foreground">Loading your frames…</p>}
      {load.status === 'error' && <p role="alert" className="text-sm text-destructive">{load.message}</p>}
      {load.status === 'ready' && load.value.length === 0 && <p className="text-sm text-muted-foreground">You have no duet frames yet.</p>}
      {load.status === 'ready' && load.value.length > 0 && (
        <ul className="flex flex-col gap-2">
          {load.value.map((frame) => (
            <li key={frame.token}>
              <button type="button" onClick={() => onOpen(frame.token)} className="flex w-full cursor-pointer items-center justify-between gap-3 rounded-xl border border-border bg-card px-4 py-3 text-left shadow-card transition-colors hover:border-input">
                <span className="font-medium text-foreground">{new Date(frame.created_at).toLocaleDateString()} · {frame.role === 'owner' ? 'You started it' : 'Sent to you'}</span>
                <span className="text-sm text-muted-foreground">{frame.status === 'completed' ? 'Complete' : 'Waiting for a partner'}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <Button size="lg" onClick={onStart} className="w-full sm:w-auto"><LuHeart aria-hidden="true" />Start a duet frame</Button>
    </section>
  )
}

function FramePage({ token, onJoin, onList }: { token: string; onJoin: (info: DuetInfo, half: Blob) => void; onList: () => void }) {
  const [load, setLoad] = useState<Load<{ info: DuetInfo; half: Blob | null; composite: Blob | null; urls: { half: string | null; composite: string | null } }>>({ status: 'loading' })
  const [tick, setTick] = useState(0)
  const [busy, setBusy] = useState<'saving' | 'saved' | 'deleting' | null>(null)
  const [notice, setNotice] = useState('')
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  useEffect(() => {
    let current = true
    const made: string[] = []
    ;(async () => {
      const info = await fetchDuet(token)
      // The first person's half (open frames) or the finished frame (completed ones): the only images this screen needs.
      const half = info.status === 'open' ? await fetchDuetImage(token, 'owner') : null
      const composite = info.status === 'completed' ? await fetchDuetImage(token, 'composite') : null
      if (!current) return
      const urlFor = (blob: Blob | null) => { if (!blob) return null; const url = URL.createObjectURL(blob); made.push(url); return url }
      setLoad({ status: 'ready', value: { info, half, composite, urls: { half: urlFor(half), composite: urlFor(composite) } } })
    })().catch((error: unknown) => {
      if (current) setLoad({ status: 'error', message: duetErrorMessage(error), code: error instanceof DuetError ? error.code : undefined })
    })
    return () => { current = false; made.forEach((url) => URL.revokeObjectURL(url)) }
  }, [token, tick])

  const value = load.status === 'ready' ? load.value : null
  const urls = value?.urls ?? { half: null, composite: null }
  const template = value ? findTemplate(value.info.template_id) : undefined
  const remove = useCallback(async () => {
    setBusy('deleting')
    try { await deleteDuet(token); onList() } catch (error) { setNotice(duetErrorMessage(error)); setBusy(null) }
  }, [token, onList])

  if (load.status === 'loading') return <section aria-labelledby="duet-heading" className={shell}><h1 id="duet-heading" className="sr-only">Duet frame</h1><p role="status" className="text-sm text-muted-foreground">Opening the frame…</p></section>
  if (load.status === 'error') {
    return (
      <section aria-labelledby="duet-heading" className={shell}>
        <h1 id="duet-heading" className="text-[2rem] leading-[1.05] sm:text-[2.75rem]">{load.code === 'taken' ? 'Already completed' : 'Frame unavailable'}</h1>
        <p role="alert" className="text-sm text-muted-foreground">{load.code === 'taken' ? 'Someone has already added their half to this frame.' : load.message}</p>
        <div className="flex gap-2">
          <Button variant="secondary" onClick={() => { setLoad({ status: 'loading' }); setTick((n) => n + 1) }}>Try again</Button>
          <Button variant="ghost" onClick={onList}>My duet frames</Button>
        </div>
      </section>
    )
  }

  const { info, composite } = load.value
  if (!template) {
    return <section aria-labelledby="duet-heading" className={shell}><h1 id="duet-heading" className="text-[2rem]">Frame unavailable</h1><p role="alert" className="text-sm text-muted-foreground">This frame uses a layout this version of Ephemora does not have.</p></section>
  }

  const deleteDialog = confirmingDelete && (
    <ConfirmDialog
      title={info.status === 'completed' ? 'Remove this frame?' : 'Cancel this frame?'}
      description={info.status === 'completed' ? 'This removes the frame and both photos from it for both of you. The copies in your galleries, and any you downloaded, are not affected.' : 'The link stops working and your half is removed from Ephemora.'}
      confirmLabel={info.status === 'completed' ? 'Remove frame' : 'Cancel frame'}
      danger
      onClose={() => setConfirmingDelete(false)}
      onConfirm={() => { setConfirmingDelete(false); void remove() }}
    />
  )
  const deleteButton = (
    <Button variant="ghost" size="sm" disabled={busy === 'deleting'} onClick={() => setConfirmingDelete(true)} className="self-start">
      <LuTrash2 aria-hidden="true" />{info.status === 'completed' ? 'Remove this frame' : 'Cancel this frame'}
    </Button>
  )

  if (info.status === 'completed') {
    // Ephemora puts the finished frame in both galleries when it is completed. The button is only needed when this
    // person's copy is missing: their gallery was full then, or they have since deleted it from the gallery.
    const inGallery = info.in_gallery === true || busy === 'saved'
    const save = async () => {
      if (!composite) return
      setBusy('saving'); setNotice('')
      try { await saveDuetToGallery(token, composite); setBusy('saved') } catch (error) { setNotice(duetErrorMessage(error)); setBusy(null) }
    }
    return (
      <section aria-labelledby="duet-heading" className={shell}>
        <h1 id="duet-heading" className="text-[2rem] leading-[1.05] sm:text-[2.75rem]">Your frame is complete</h1>
        {urls.composite && <img src={urls.composite} alt="The finished duet frame with both photos" className="mx-auto max-h-[60vh] w-auto rounded-sm shadow-lift ring-1 ring-black/5" />}
        <div className="flex flex-wrap gap-2">
          <Button size="lg" disabled={!composite} onClick={() => composite && downloadBlob(composite, `ephemora-${template.id}.png`)}><LuImageDown aria-hidden="true" />Download PNG</Button>
          <Button variant="secondary" size="lg" disabled={!composite || busy === 'saving' || inGallery} onClick={() => void save()}>
            {inGallery ? <LuCheck aria-hidden="true" /> : <LuCloudUpload aria-hidden="true" />}{busy === 'saving' ? 'Saving…' : inGallery ? 'In your gallery' : 'Save to gallery'}
          </Button>
        </div>
        {inGallery && <p className="text-sm text-muted-foreground">The finished frame is saved in both of your galleries.</p>}
        <p role="status" className="min-h-5 text-sm text-destructive">{notice}</p>
        {deleteButton}
        {deleteDialog}
      </section>
    )
  }

  if (info.role === 'owner') {
    return (
      <section aria-labelledby="duet-heading" className={shell}>
        <h1 id="duet-heading" className="text-[2rem] leading-[1.05] sm:text-[2.75rem]">Waiting for your partner</h1>
        <div className="flex justify-center"><CompositionPreview template={shapeTemplate(template, editsFromDuet(info))} slots={[urls.half, null]} edits={editsFromDuet(info)} height="clamp(14rem, 40vh, 24rem)" /></div>
        <Card><CardHeader><CardTitle>Send the link</CardTitle></CardHeader><DuetLinkPanel token={info.token} /></Card>
        <p role="status" className="min-h-5 text-sm text-destructive">{notice}</p>
        {deleteButton}
        {deleteDialog}
      </section>
    )
  }

  // Someone else's open frame: the person holding the link can finish it.
  return (
    <section aria-labelledby="duet-heading" className={shell}>
      <h1 id="duet-heading" className="text-[2rem] leading-[1.05] sm:text-[2.75rem]">A frame for you</h1>
      <p className="text-muted-foreground">Someone filled their half. Add yours to finish the frame; you will both be able to keep it.</p>
      <div className="flex justify-center"><CompositionPreview template={shapeTemplate(template, editsFromDuet(info))} slots={[urls.half, null]} edits={editsFromDuet(info)} height="clamp(14rem, 40vh, 24rem)" /></div>
      <Button size="lg" disabled={!load.value.half} onClick={() => load.value.half && onJoin(info, load.value.half)} className="w-full sm:w-auto"><LuHeart aria-hidden="true" />Add my photo</Button>
    </section>
  )
}

