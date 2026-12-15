import { useEffect, useMemo, useState } from 'react'
import { LuCheck, LuClipboardCopy, LuCloudUpload, LuDownload, LuFilm, LuImageDown, LuImages, LuRotateCcw, LuShare2 } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { NativeSelect } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { JourneyActionBar, JourneyIntro } from '../layouts/JourneyLayout'
import type { PhotoSession } from '../../features/camera/usePhotoSession'
import { CompositionPreview } from '../../features/editor/CompositionPreview'
import { renderComposition } from '../../features/editor/renderComposition'
import { ChoiceGroup } from '../../components/ui/ChoiceGroup'
import { defaultExportOptions, describeExport, exportDimensions, exportFilename, optionsKey, sizeChoices, type ExportOptions, type ExportSize } from '../../features/export/exportOptions'
import type { EditSession } from '../../features/editor/useEditSettings'
import type { Template } from '../../features/templates/catalog'
import { downloadBlob } from '../../features/export/downloadBlob'
import { canCopyImage, canShareImage, copyImage, shareImage } from '../../features/export/shareImage'
import { renderCompositionVideo, VIDEO_WIDTH } from '../../features/export/renderCompositionVideo'
import { useAuth } from '../../features/auth/authContext'
import { MAX_SAVED_CREATIONS, saveCreation } from '../../features/gallery/galleryApi'
import { ConfirmDialog } from '../../features/gallery/Dialogs'
import { useSaveOptions } from '../../features/events/useSaveOptions'
import { ContributeCard } from '../../features/contributions/ContributeCard'
import { forgetContribution, pendingContribution } from '../../features/contributions/pendingContribution'

type Status = 'ready' | 'exporting' | 'downloaded' | 'error'

interface Props {
  template: Template
  photos: PhotoSession
  edits: EditSession
  onBack: () => void
  onStartOver: () => void
  onLogin: () => void
}

// Format, size and filename were ratified 2026-12-03 (docs/FEATURES.md): PNG, 1200 px wide, ephemora-<template-id>.png.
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
  // Set when the person arrived through an event's guest link; adds a "Save to the event" card below Download.
  const [contributeToken, setContributeToken] = useState(() => pendingContribution())
  // The default is always My gallery; a chosen event that disappears (archived, access removed) falls back to it.
  const chosen = options.find((option) => option.id === destinationId) ?? options[0]
  // What the downloaded, shared or copied PNG looks like. Saving to the gallery always uses the standard size.
  const [exportOptions, setExportOptions] = useState<ExportOptions>(defaultExportOptions)
  const optionsId = optionsKey(exportOptions)
  const dimensions = exportDimensions(template.aspect, exportOptions)
  const filename = exportFilename(template.id, exportOptions)

  // Share and Copy need the image ready at the moment of the click: browsers (Safari especially) refuse to open the
  // share sheet if the tap has to wait for rendering first. The image is made here, on this device, and made again
  // when the options change; an image made for other options is never offered.
  const [prepared, setPrepared] = useState<{ id: string; blob: Blob } | null>(null)
  const png = prepared?.id === optionsId ? prepared.blob : null
  const [shareMessage, setShareMessage] = useState('')
  useEffect(() => {
    let current = true
    renderComposition(template, photos.slots, edits.settings, exportOptions).then((blob) => { if (current) setPrepared({ id: optionsId, blob }) }, () => undefined)
    return () => { current = false }
  }, [template, photos.slots, edits.settings, exportOptions, optionsId])
  const pngFile = useMemo(() => (png ? new File([png], filename, { type: 'image/png' }) : null), [png, filename])
  const canShare = pngFile !== null && canShareImage(pngFile)
  const canCopy = canCopyImage()

  const share = async () => {
    if (!pngFile) return
    setShareMessage('')
    const outcome = await shareImage(pngFile, `${template.name} from Ephemora`)
    if (outcome === 'failed') setShareMessage('The share sheet could not open. Download the PNG instead.')
  }

  const copy = async () => {
    if (!png) return
    setShareMessage('')
    const outcome = await copyImage(png)
    setShareMessage(outcome === 'done' ? 'Image copied. Paste it into a message or document.' : 'Your browser would not copy the image. Download the PNG instead.')
  }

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
      const blob = await renderComposition(template, photos.slots, edits.settings, exportOptions)
      downloadBlob(blob, filename)
      setStatus('downloaded')
    } catch {
      setMessage('The image could not be created. Try again.')
      setStatus('error')
    }
  }

  const downloadVideo = async () => {
    setVideoStatus('exporting')
    try {
      const blob = await renderCompositionVideo(template, photos.slots, photos.clips, photos.cameras, edits.settings, photos.videoSeconds)
      const extension = blob.type.startsWith('video/mp4') ? 'mp4' : 'webm'
      const name = `ephemora-${template.id}.${extension}`
      downloadBlob(blob, name)
      setVideoFilename(name)
      setVideoStatus('downloaded')
    } catch {
      setVideoMessage('The video could not be created. Try again.')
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
      <JourneyIntro id="export-heading" step={5} title="Export" description="Keep this moment close. Everything is created in your browser." />

      <div className="mx-auto mt-6 grid w-full max-w-6xl flex-1 gap-5 px-4 sm:px-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(0,1fr)] lg:items-start lg:gap-6">
        <div className="journey-stage flex min-w-0 justify-center rounded-2xl px-4 py-8 sm:py-12 lg:sticky lg:top-[calc(var(--header-h)+1rem)]">
          <div className="flex w-full min-w-0 justify-center drop-shadow-[0_24px_40px_var(--elev-print)]">
            <CompositionPreview
              template={template}
              slots={photos.slots}
              edits={edits.settings}
              height="clamp(16rem, 52vh, 30rem)"
            />
          </div>
        </div>

        <div className="flex min-w-0 flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><LuDownload aria-hidden="true" className="size-4 text-primary" />Download</CardTitle>
              <CardDescription>
                {describeExport(dimensions, exportOptions)} · created in your browser.
                {dimensions.capped && <><br />Reduced a little so your device can draw it.</>}
                {photos.hasMotion && <><br />Video · up to {VIDEO_WIDTH} px wide · MP4 where your browser can make it, otherwise WebM.</>}
              </CardDescription>
            </CardHeader>
            <div className="mb-4 flex flex-col gap-3">
              <ChoiceGroup
                legend="Image size"
                name="export-size"
                value={exportOptions.size}
                choices={sizeChoices}
                onChange={(id) => setExportOptions((current) => ({ ...current, size: id as ExportSize }))}
              />
              <label className="flex cursor-pointer items-start gap-2.5 text-sm">
                <input
                  type="checkbox"
                  checked={exportOptions.transparent}
                  onChange={(event) => setExportOptions((current) => ({ ...current, transparent: event.target.checked }))}
                  className="mt-0.5 size-4 shrink-0 cursor-pointer accent-primary"
                />
                <span>
                  <span className="font-medium text-foreground">Transparent background</span>
                  <span className="block text-muted-foreground">Leaves out the frame colour and any custom background, so the photos can sit on anything. Applies to Download, Share and Copy.</span>
                </span>
              </label>
            </div>
            <div className="flex flex-col gap-2">
              <Button size="lg" disabled={status === 'exporting'} onClick={download} className="w-full">
                {status === 'downloaded' ? <LuCheck aria-hidden="true" /> : <LuImageDown aria-hidden="true" />}
                {label}
              </Button>
              <p
                role={status === 'error' ? 'alert' : 'status'}
                className={`min-h-5 text-center text-sm ${status === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}
              >
                {status === 'error' && message}
                {status === 'exporting' && 'Creating your image…'}
                {status === 'downloaded' && `Downloaded ${filename}.`}
              </p>
              {(canShare || canCopy) && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {canShare && (
                    <Button variant="secondary" onClick={() => void share()}>
                      <LuShare2 aria-hidden="true" />Share
                    </Button>
                  )}
                  {canCopy && (
                    <Button variant="secondary" disabled={!png} onClick={() => void copy()} className={canShare ? '' : 'sm:col-span-2'}>
                      <LuClipboardCopy aria-hidden="true" />Copy image
                    </Button>
                  )}
                </div>
              )}
              <p role="status" className="min-h-5 text-center text-sm text-muted-foreground">{shareMessage}</p>
              {photos.hasMotion && (
                <>
                  <Button variant="secondary" size="lg" disabled={videoStatus === 'exporting'} onClick={downloadVideo} className="w-full">
                    <LuFilm aria-hidden="true" />
                    {videoStatus === 'exporting' ? 'Preparing video…' : videoStatus === 'error' ? 'Retry video' : videoStatus === 'downloaded' ? 'Download video again' : 'Download video'}
                  </Button>
                  <p role={videoStatus === 'error' ? 'alert' : 'status'} className={`min-h-5 text-center text-sm ${videoStatus === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>
                    {videoStatus === 'error' && videoMessage}
                    {videoStatus === 'exporting' && 'Creating your video…'}
                    {videoStatus === 'downloaded' && `Downloaded ${videoFilename}.`}
                  </p>
                </>
              )}
            </div>
          </Card>

          {contributeToken && (
            <ContributeCard
              token={contributeToken}
              templateId={template.id}
              templateName={template.name}
              getPng={() => renderComposition(template, photos.slots, edits.settings)}
              onLogin={onLogin}
              onLeave={() => { forgetContribution(); setContributeToken(null) }}
            />
          )}

          <Card className="bg-card/70">
            <CardHeader>
              <CardTitle className="flex items-center gap-2"><LuImages aria-hidden="true" className="size-4 text-primary" />Keep it in your gallery</CardTitle>
              <CardDescription>
                {chosen.destination.kind === 'event'
                  ? 'Optional online save · goes into the event gallery, where your team can see it · 25 MB each.'
                  : `Optional online save · private by default · up to ${MAX_SAVED_CREATIONS} creations and 25 MB each.`}
              </CardDescription>
            </CardHeader>
            <div className="flex flex-col gap-3">
              {user && options.length > 1 && (
                <Label className="flex flex-col items-stretch gap-2">Save to
                  <NativeSelect value={chosen.id} disabled={saveStatus === 'saving'} onChange={(event) => { setDestinationId(event.target.value); setSaveStatus('ready'); setSaveMessage('') }}>
                    {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
                  </NativeSelect>
                </Label>
              )}
              <Button variant="secondary" size="lg" disabled={saveStatus === 'saving' || saveStatus === 'saved'} onClick={() => void saveOnline()} className="w-full">
                {saveStatus === 'saved' ? <LuCheck aria-hidden="true" /> : <LuCloudUpload aria-hidden="true" />}
                {saveStatus === 'saving' ? 'Saving…' : saveStatus === 'saved' ? `Saved to ${chosen.destination.kind === 'event' ? 'the event' : 'gallery'}` : user ? (chosen.destination.kind === 'event' ? 'Save to event' : 'Save to gallery') : 'Sign in to save'}
              </Button>
              <p role={saveStatus === 'error' ? 'alert' : 'status'} className={`text-sm ${saveStatus === 'error' ? 'text-destructive' : 'text-muted-foreground'}`}>{saveStatus === 'error' ? saveMessage : saveStatus === 'saved' ? `Your image is now in ${chosen.label}.` : ''}</p>
            </div>
          </Card>
        </div>
      </div>

      <JourneyActionBar onBack={onBack} backLabel="Back to Review">
        <Button variant="ghost" onClick={() => setConfirmingReset(true)} className="h-11">
          <LuRotateCcw aria-hidden="true" />
          Start over (clears photos)
        </Button>
      </JourneyActionBar>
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
