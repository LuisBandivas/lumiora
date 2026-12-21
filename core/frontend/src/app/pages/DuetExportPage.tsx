import { useState } from 'react'
import { LuCheck, LuHeart, LuRotateCcw, LuSend } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { JourneyActionBar, JourneyIntro } from '../layouts/JourneyLayout'
import type { PhotoSession } from '../../features/camera/usePhotoSession'
import { CompositionPreview } from '../../features/editor/CompositionPreview'
import { renderComposition } from '../../features/editor/renderComposition'
import type { EditSession } from '../../features/editor/useEditSettings'
import type { Template } from '../../features/templates/catalog'
import { useAuth } from '../../features/auth/authContext'
import { ConfirmDialog } from '../../features/gallery/Dialogs'
import { completeDuet, createDuet, duetErrorMessage, lookFromEdits } from '../../features/duet/duetApi'
import { DuetLinkPanel } from '../../features/duet/DuetLinkPanel'
import { halfToPng } from '../../features/duet/halfImage'

interface Props {
  template: Template
  photos: PhotoSession
  edits: EditSession
  /** Set when this person is filling the second half of someone else's frame. */
  joinToken: string | null
  onBack: () => void
  onLogin: () => void
  onStartOver: () => void
  /** The frame is finished; show it. */
  onCompleted: (token: string) => void
  onOpenFrames: () => void
}

/**
 * Export for a duet frame. The first person sends their half and gets a link to share; the second person adds theirs,
 * which finishes the frame. Nothing leaves the browser until one of those two buttons is pressed.
 */
export function DuetExportPage({ template, photos, edits, joinToken, onBack, onLogin, onStartOver, onCompleted, onOpenFrames }: Props) {
  const { user } = useAuth()
  const [status, setStatus] = useState<'ready' | 'working' | 'error'>('ready')
  const [message, setMessage] = useState('')
  const [sentToken, setSentToken] = useState<string | null>(null)
  const [confirmingReset, setConfirmingReset] = useState(false)
  // The first person's half is slot 0; a joining person fills slot 1.
  const mySlot = joinToken ? 1 : 0

  const run = async (work: () => Promise<void>) => {
    if (!user) { onLogin(); return }
    setStatus('working')
    setMessage('')
    try {
      await work()
      setStatus('ready')
    } catch (error) {
      setMessage(duetErrorMessage(error))
      setStatus('error')
    }
  }

  const send = () => run(async () => {
    const url = photos.slots[mySlot]
    if (!url) throw new Error('Add your photo first.')
    setSentToken(await createDuet(await halfToPng(url), template.id, lookFromEdits(edits.settings)))
  })

  const complete = () => run(async () => {
    const url = photos.slots[mySlot]
    if (!joinToken || !url) throw new Error('Add your photo first.')
    await completeDuet(joinToken, await halfToPng(url), await renderComposition(template, photos.slots, edits.settings))
    onCompleted(joinToken)
  })

  return (
    <section aria-labelledby="export-heading" className="journey-screen flex flex-1 flex-col">
      <JourneyIntro
        id="export-heading"
        step={5}
        title={joinToken ? 'Complete the frame' : 'Send your half'}
        description={joinToken ? 'Your photo finishes the frame, and the finished frame goes into both of your galleries.' : 'Send the link to your special someone. When they add their photo, the finished frame goes into both of your galleries.'}
      />

      <div className="mx-auto mt-6 grid w-full max-w-6xl flex-1 gap-5 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="journey-stage flex min-w-0 justify-center rounded-2xl px-4 py-8 sm:py-12 lg:sticky lg:top-[calc(var(--header-h)+1rem)]">
          <div className="flex w-full min-w-0 justify-center drop-shadow-[0_24px_40px_var(--elev-print)]">
            <CompositionPreview template={template} slots={photos.slots} edits={edits.settings} height="clamp(16rem, 52vh, 30rem)" />
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><LuHeart aria-hidden="true" className="size-4 text-primary" />{joinToken ? 'Add your half' : sentToken ? 'Your half is waiting' : 'Send to your special someone'}</CardTitle>
              <CardDescription>
                {joinToken
                  ? 'Your photo is sent to Ephemora to finish the frame. It is kept only for the two of you, and the finished frame is saved in both of your galleries.'
                  : 'Your photo is sent to Ephemora so your partner can see it while they add theirs. It is kept only for the two of you, and you can cancel the frame any time.'}
              </CardDescription>
            </CardHeader>
            <div className="flex flex-col gap-3">
              {sentToken ? (
                <>
                  <p role="status" className="flex items-center gap-2 text-sm font-medium text-foreground"><LuCheck aria-hidden="true" className="size-4 text-sage" />Your half is saved. Now send the link.</p>
                  <DuetLinkPanel token={sentToken} />
                </>
              ) : (
                <>
                  <Button size="lg" disabled={status === 'working'} onClick={() => void (joinToken ? complete() : send())} className="w-full">
                    <LuSend aria-hidden="true" />
                    {status === 'working' ? 'Sending…' : !user ? 'Sign in to continue' : joinToken ? 'Complete the frame' : 'Create invitation link'}
                  </Button>
                  <p role={status === 'error' ? 'alert' : 'status'} className={`min-h-5 text-sm ${status === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>
                    {status === 'error' ? message : ''}
                  </p>
                </>
              )}
              <Button variant="ghost" size="sm" onClick={onOpenFrames} className="self-start">See my duet frames</Button>
            </div>
          </Card>
        </div>
      </div>

      <JourneyActionBar onBack={sentToken ? undefined : onBack} backLabel="Back to Review">
        <Button variant="ghost" onClick={() => setConfirmingReset(true)} className="h-11">
          <LuRotateCcw aria-hidden="true" />
          Start over (clears photos)
        </Button>
      </JourneyActionBar>
      {confirmingReset && (
        <ConfirmDialog
          title="Start over?"
          description={sentToken
            ? 'This clears your photo from this browser. The link you made still works, and your half stays saved until you cancel the frame in My duet frames.'
            : 'This clears your photos and edits from this browser. Nothing has been sent yet.'}
          confirmLabel="Clear and start over"
          danger
          onClose={() => setConfirmingReset(false)}
          onConfirm={() => { setConfirmingReset(false); onStartOver() }}
        />
      )}
    </section>
  )
}
