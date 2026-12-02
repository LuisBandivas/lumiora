import { useState } from 'react'
import { motion } from 'motion/react'
import type { PhotoSession } from '../../features/camera/usePhotoSession'
import { CompositionPreview } from '../../features/editor/CompositionPreview'
import { EXPORT_WIDTH, FilterUnsupportedError, exportHeight, renderComposition } from '../../features/editor/renderComposition'
import type { EditSession } from '../../features/editor/useEditSettings'
import type { Template } from '../../features/templates/catalog'
import { downloadBlob } from '../../features/export/downloadBlob'
import { renderCompositionVideo, VIDEO_WIDTH } from '../../features/export/renderCompositionVideo'
import { useAuth } from '../../features/auth/authContext'
import { MAX_SAVED_CREATIONS, saveCreation } from '../../features/gallery/galleryApi'
import { ConfirmDialog } from '../../features/gallery/Dialogs'
import { useSaveOptions } from '../../features/events/useSaveOptions'

type Status = 'ready' | 'exporting' | 'downloaded' | 'error'

interface Props {
  template: Template
  photos: PhotoSession
  edits: EditSession
  onBack: () => void
  onStartOver: () => void
  onLogin: () => void
}

// Format, size and filename are provisional (docs/FEATURES.md): PNG, 1200 px wide.
export function ExportPage({ template, photos, edits, onBack, onStartOver, onLogin }: Props) {
  const { user } = useAuth()
  const [status, setStatus] = useState<Status>('ready')
  const [message, setMessage] = useState('')
  const [videoStatus, setVideoStatus] = useState<Status>('ready')
  const [videoMessage, setVideoMessage] = useState('')
  const [videoFilename, setVideoFilename] = useState('')
  const [saveStatus, setSaveStatus] = useState<'ready' | 'saving' | 'saved' | 'error'>('ready')
  const [saveMessage, setSaveMessage] = useState('')
  const [confirmingReset, setConfirmingReset] = useState(false)
  const [destinationId, setDestinationId] = useState('personal')
  const options = useSaveOptions()
  // The default is always My gallery; a chosen event that disappears (archived, access removed) falls back to it.
  const chosen = options.find((option) => option.id === destinationId) ?? options[0]
  const filename = `ephemora-${template.id}.png`

  const saveOnline = async () => {
    if (!user) { onLogin(); return }
    setSaveStatus('saving')
    setSaveMessage('')
    try {
      const blob = await renderComposition(template, photos.slots, edits.settings)
      await saveCreation(blob, `${template.name} creation`, template.id, chosen.destination)
      setSaveStatus('saved')
    } catch (error) {
      setSaveMessage(error instanceof Error ? error.message : 'Could not save this creation. Please try again.')
      setSaveStatus('error')
    }
  }

  const download = async () => {
    setStatus('exporting')
    try {
      const blob = await renderComposition(template, photos.slots, edits.settings)
      downloadBlob(blob, filename)
      setStatus('downloaded')
    } catch (error) {
      setMessage(
        error instanceof FilterUnsupportedError
          ? `${error.message} Choose the Original filter in Customize, or try another browser.`
          : 'The image could not be created. Try again.',
      )
      setStatus('error')
    }
  }

  const downloadVideo = async () => {
    setVideoStatus('exporting')
    try {
      const blob = await renderCompositionVideo(template, photos.slots, photos.clips, photos.cameras, edits.settings, photos.timer)
      const extension = blob.type.startsWith('video/mp4') ? 'mp4' : 'webm'
      const name = `ephemora-${template.id}.${extension}`
      downloadBlob(blob, name)
      setVideoFilename(name)
      setVideoStatus('downloaded')
    } catch (error) {
      setVideoMessage(error instanceof FilterUnsupportedError
        ? `${error.message} Choose the Original filter in Customize, or try another browser.`
        : 'The video could not be created. Try again.')
      setVideoStatus('error')
    }
  }

  const label = {
    ready: 'Download PNG',
    exporting: 'Preparing…',
    downloaded: 'Download again',
    error: 'Try again',
  }[status]

  return (
    <section aria-labelledby="export-heading" className="journey-screen flex flex-1 flex-col">
      <div className="journey-intro mx-auto w-full max-w-5xl px-4 pt-8 text-center sm:pt-12">
        <p className="journey-eyebrow">♡ &nbsp; Keep this moment close</p>
        <h1 id="export-heading" className="text-3xl sm:text-4xl">
          Export
        </h1>
        <p className="mt-2 text-muted">
          PNG · {EXPORT_WIDTH} × {exportHeight(template)} px · created in your browser.
        </p>
        {photos.hasMotion && <p className="mt-1 text-sm text-muted">Video · up to {VIDEO_WIDTH} px wide · MP4 where your browser can make it, otherwise WebM.</p>}
      </div>

      <div className="mt-8 flex flex-1 justify-center px-4">
        <CompositionPreview
          template={template}
          slots={photos.slots}
          edits={edits.settings}
          height="clamp(16rem, 50vh, 28rem)"
        />
      </div>

      <div className="sticky bottom-0 mt-8 border-t border-line bg-canvas/90 px-4 py-4 backdrop-blur sm:static sm:border-0 sm:bg-transparent">
        <div className="mx-auto flex max-w-sm flex-col gap-2">
          <p
            role={status === 'error' ? 'alert' : 'status'}
            className={`min-h-5 text-center text-sm ${status === 'error' ? 'text-red-700' : 'text-muted'}`}
          >
            {status === 'error' && message}
            {status === 'exporting' && 'Creating your image…'}
            {status === 'downloaded' && `Downloaded ${filename}.`}
          </p>
          <motion.button
            type="button"
            disabled={status === 'exporting'}
            onClick={download}
            whileTap={{ scale: 0.97 }}
            className="rounded-full bg-accent px-6 py-3 font-medium text-accent-ink hover:opacity-90 disabled:opacity-40"
          >
            {label}
          </motion.button>
          {photos.hasMotion && (
            <>
              <p role={videoStatus === 'error' ? 'alert' : 'status'} className={`min-h-5 text-center text-sm ${videoStatus === 'error' ? 'text-red-700' : 'text-muted'}`}>
                {videoStatus === 'error' && videoMessage}
                {videoStatus === 'exporting' && 'Creating your video…'}
                {videoStatus === 'downloaded' && `Downloaded ${videoFilename}.`}
              </p>
              <motion.button
                type="button"
                disabled={videoStatus === 'exporting'}
                onClick={downloadVideo}
                whileTap={{ scale: 0.97 }}
                className="rounded-full border border-line bg-surface px-6 py-3 font-medium hover:border-ink disabled:opacity-40"
              >
                {videoStatus === 'exporting' ? 'Preparing video…' : videoStatus === 'error' ? 'Retry video' : videoStatus === 'downloaded' ? 'Download video again' : 'Download video'}
              </motion.button>
            </>
          )}
          <div className="mt-3 rounded-2xl border border-line bg-surface px-4 py-4 text-center">
            <p className="font-editorial text-xl">Keep it in your gallery</p>
            <p className="mt-1 text-sm leading-relaxed text-muted">
              {chosen.destination.kind === 'event'
                ? 'Optional online save · goes into the event gallery, where your team can see it · 25 MB each.'
                : `Optional online save · private by default · up to ${MAX_SAVED_CREATIONS} creations and 25 MB each.`}
            </p>
            {user && options.length > 1 && (
              <label className="mt-3 block text-left text-sm font-medium">Save to
                <select value={chosen.id} disabled={saveStatus === 'saving'} onChange={(event) => { setDestinationId(event.target.value); setSaveStatus('ready'); setSaveMessage('') }} className="gallery-input mt-1 block w-full text-sm">
                  {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                </select>
              </label>
            )}
            <button type="button" disabled={saveStatus === 'saving' || saveStatus === 'saved'} onClick={() => void saveOnline()} className="mt-3 w-full rounded-full border border-line bg-canvas px-5 py-3 text-sm font-medium disabled:opacity-50">{saveStatus === 'saving' ? 'Saving…' : saveStatus === 'saved' ? `Saved to ${chosen.destination.kind === 'event' ? 'the event' : 'gallery'}` : user ? (chosen.destination.kind === 'event' ? 'Save to event' : 'Save to gallery') : 'Sign in to save'}</button>
            <p role={saveStatus === 'error' ? 'alert' : 'status'} className="mt-2 text-sm text-muted">{saveStatus === 'error' ? saveMessage : saveStatus === 'saved' ? `Your image is now in ${chosen.label}.` : ''}</p>
          </div>
          <button type="button" onClick={onBack} className="rounded-full px-6 py-2 text-sm font-medium text-muted hover:text-ink">
            Back to Review
          </button>
          <button
            type="button"
            onClick={() => setConfirmingReset(true)}
            className="rounded-full px-6 py-2 text-sm font-medium text-muted hover:text-ink"
          >
            Start over (clears photos)
          </button>
        </div>
      </div>
      {confirmingReset && (
        <ConfirmDialog
          title="Start over?"
          description="This clears your photos and edits from this browser. Anything you haven't downloaded or saved to your gallery will be lost."
          confirmLabel="Clear and start over"
          danger
          onClose={() => setConfirmingReset(false)}
          onConfirm={() => { setConfirmingReset(false); onStartOver() }}
        />
      )}
    </section>
  )
}
