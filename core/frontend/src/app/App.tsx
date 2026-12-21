import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { steps, stepIndex } from './journey'
import { isOutsideJourney, stepFromPath, type AppStep } from './routes'
import { BusinessPage } from './pages/BusinessPage'
import { InvitePage } from './pages/InvitePage'
import { ContributePage } from './pages/ContributePage'
import { DuetPage } from './pages/DuetPage'
import { DuetExportPage } from './pages/DuetExportPage'
import { editsFromDuet, type DuetInfo } from '../features/duet/duetApi'
import { forgetJoin, joiningDuet, pendingDuet, rememberJoin, tokenFromDuetPath } from '../features/duet/pendingDuet'
import { pendingContribution, tokenFromContributePath } from '../features/contributions/pendingContribution'
import { useAuth } from '../features/auth/authContext'
import { pendingInvite } from '../features/team/pendingInvite'
import { AppFooter } from './layouts/AppFooter'
import { AppHeader } from './layouts/AppHeader'
import { BottomNav } from './layouts/BottomNav'
import { StepIndicator } from './layouts/StepIndicator'
import { CapturePage } from './pages/CapturePage'
import { CustomizePage } from './pages/CustomizePage'
import { ChooseLookPage } from './pages/ChooseLookPage'
import { ReviewPage } from './pages/ReviewPage'
import { ExportPage } from './pages/ExportPage'
import { LandingPage } from './pages/LandingPage'
import { GalleryPage } from './pages/GalleryPage'
import { SharedGalleryPage } from './pages/SharedGalleryPage'
import { LegalPage } from './pages/LegalPage'
import { usePhotoSession } from '../features/camera/usePhotoSession'
import { defaultEdits, useEditSettings } from '../features/editor/useEditSettings'
import { hasPhotos } from '../features/session/sessionSnapshot'
import { useSessionPersistence } from '../features/session/useSessionPersistence'
import { SessionBanner } from './layouts/SessionBanner'
import { namesATemplate, useTemplateSelection } from '../features/templates/useTemplateSelection'
import { shapeTemplate } from '../features/templates/shape'
import { LoginScreen } from '../features/auth/LoginScreen'
import { preserveExport, restoreExport, RETURN_MARKER } from '../features/gallery/pendingExport'
import { findTemplate } from '../features/templates/catalog'

// In a duet frame the first person fills slot 0 and leaves slot 1 for their partner; the partner finds slot 0 filled.
const STARTER_LOCKED = [1]
const JOINER_LOCKED = [0]

function App() {
  const [authMode, setAuthMode] = useState<'login' | 'signup' | null>(() => {
    const path = window.location.pathname
    if (path !== '/login' && path !== '/signup') return null
    window.history.replaceState(null, '', `/${window.location.search}`)
    return path === '/signup' ? 'signup' : 'login'
  })
  const [routedStep, setStep] = useState<AppStep>(() => stepFromPath(window.location.pathname))
  const { user } = useAuth()
  // After a sign-in redirect (for example Google) the address is lost, so a remembered invitation takes over the
  // home screen. The invitation page forgets the token when the person leaves it, so this never traps navigation.
  const resumedInvite = user && routedStep === 'home' ? pendingInvite() : null
  // Same for a duet frame link: the frame is remembered by DuetPage while it is open.
  const resumedDuet = user && routedStep === 'home' && !resumedInvite ? pendingDuet() : null
  const step: AppStep = resumedInvite ? 'invite' : resumedDuet ? 'duet' : routedStep
  const selection = useTemplateSelection()
  // Set while this person fills the second half of someone else's duet frame; the first half is then locked.
  const [joinToken, setJoinToken] = useState<string | null>(() => joiningDuet())
  const photos = usePhotoSession(selection.template, selection.template.duet ? (joinToken ? JOINER_LOCKED : STARTER_LOCKED) : undefined)
  const edits = useEditSettings()
  // The template as drawn: turned and framed as chosen on Choose look. Photos stay keyed by the template's own id.
  const { rotated, frameStyleId } = edits.settings
  const shaped = useMemo(() => shapeTemplate(selection.template, { rotated, frameStyleId }), [selection.template, rotated, frameStyleId])
  const previousStep = useRef<AppStep>('home')

  // The in-progress session is kept on this device so a refresh does not lose the photos (see features/session).
  // When the person is coming back from sign-in, that return flow restores the session itself.
  const persistence = useSessionPersistence({
    photos: photos.state,
    edits: edits.settings,
    templateId: selection.template.id,
    skipRestore: sessionStorage.getItem(RETURN_MARKER) === '1',
    onRestore: (restored) => {
      const template = findTemplate(restored.templateId)
      if (!template) return
      // A link that names a template wins; the restored photos then follow it when the person continues (carryOver).
      const open = namesATemplate(window.location.search) ? selection.template : template
      if (open.id !== selection.template.id) selection.restoreTemplate(open)
      photos.hydrate(restored.photos, open.id)
      edits.restore(restored.edits)
    },
  })

  /** Empties the session everywhere: the screen, the edits and the copy kept on this device. */
  const startOver = () => {
    photos.clearAll()
    edits.restore(defaultEdits)
    void persistence.clear()
    persistence.dismissRestored()
  }

  useEffect(() => {
    if (resumedInvite) window.history.replaceState(null, '', `/invite/${resumedInvite}`)
  }, [resumedInvite])
  useEffect(() => {
    if (resumedDuet) window.history.replaceState(null, '', `/duet/${resumedDuet}`)
  }, [resumedDuet])

  const openDuetList = () => {
    window.history.pushState(null, '', '/duet')
    setStep('duet')
  }

  /** The second person chose to add their photo: their journey starts with the first half in place and locked. */
  const joinDuet = (info: DuetInfo, half: Blob) => {
    const template = findTemplate(info.template_id)
    if (!template?.duet) return
    startOver()
    window.history.pushState(null, '', `/create?category=${template.category}&template=${template.id}`)
    selection.restoreTemplate(template)
    photos.restore(template.id, { photos: [URL.createObjectURL(half), null], clips: [null, null], cameras: [null, null], timer: photos.timer })
    edits.restore(editsFromDuet(info))
    rememberJoin(info.token)
    setJoinToken(info.token)
    setStep('source')
  }

  /** Leaves the duet journey without finishing it, and clears what it held. */
  const leaveDuetJourney = () => {
    forgetJoin()
    setJoinToken(null)
    startOver()
  }

  useEffect(() => {
    if (sessionStorage.getItem(RETURN_MARKER) !== '1') return
    void restoreExport().then((draft) => {
      const template = findTemplate(draft?.templateId ?? null)
      if (!draft || !template) return
      window.history.replaceState(null, '', `/create?category=${template.category}&template=${template.id}`)
      selection.restoreTemplate(template)
      photos.restore(template.id, draft)
      edits.restore(draft.edits)
      setStep('export')
    }).catch((error: unknown) => console.error('Could not restore the export after sign-in.', error))
    // Restore is a one-time startup operation; hook return objects change on render.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    const onPop = () => {
      const path = window.location.pathname
      if (path === '/login' || path === '/signup') {
        setAuthMode(path === '/signup' ? 'signup' : 'login')
        window.history.replaceState(null, '', `/${window.location.search}`)
        setStep('home')
      } else {
        setAuthMode(null)
        setStep(stepFromPath(path))
      }
    }
    window.addEventListener('popstate', onPop)
    return () => window.removeEventListener('popstate', onPop)
  }, [])

  // Runs when the incoming screen mounts, after the outgoing transition has finished.
  const focusStep = useCallback((node: HTMLDivElement | null) => {
    if (!node) return
    if (previousStep.current === step) return
    previousStep.current = step
    const heading = node.querySelector('h1')
    if (heading) {
      heading.tabIndex = -1
      heading.focus({ preventScroll: true })
    }
    window.scrollTo(0, 0)
  }, [step])

  const openLegal = (document: 'terms' | 'privacy') => {
    window.history.pushState(null, '', `/${document}`)
    setStep(document)
  }

  const index = isOutsideJourney(step) ? 0 : stepIndex(step)
  const go =(delta: number) => setStep(steps[index + delta].id)

  return (
    <MotionConfig reducedMotion="user">
      {/* pb leaves room for the fixed bottom bar on phones (--bottom-nav-h is 0 from md up). */}
      <div className="flex min-h-screen flex-col pb-[var(--bottom-nav-h)]">
        <AppHeader
          isHome={step === 'home'}
          onLogin={() => setAuthMode('login')}
          onGallery={() => {
            window.history.pushState(null, '', '/gallery')
            setStep('gallery')
          }}
          onBusiness={() => {
            window.history.pushState(null, '', '/business')
            setStep('business')
          }}
          onTemplates={() => {
            window.history.pushState(null, '', '/create')
            selection.selectCategory('photostrips')
            setStep('select')
          }}
          onHome={() => {
            window.history.pushState(null, '', '/')
            setStep('home')
          }}
        />
        <SessionBanner
          restoredAt={persistence.restoredAt}
          problem={persistence.problem}
          inJourney={!isOutsideJourney(step)}
          onContinue={() => {
            window.history.pushState(null, '', `/create?category=${selection.template.category}&template=${selection.template.id}`)
            persistence.dismissRestored()
            setStep('source')
          }}
          onStartOver={startOver}
          onDismiss={persistence.dismissRestored}
        />
        {!isOutsideJourney(step) && <StepIndicator current={step} onNavigate={setStep} />}
        {/* overflow-x-clip, not hidden: hidden makes main a scroll container and breaks sticky bars. */}
        <main id="main-content" tabIndex={-1} className="flex flex-1 flex-col overflow-x-clip">
          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={step}
              ref={focusStep}
              className="flex flex-1 flex-col"
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -12 }}
              transition={{ duration: 0.2, ease: 'easeOut' }}
            >
              {step === 'share' ? <SharedGalleryPage token={window.location.pathname.slice('/share/'.length)} /> : step === 'terms' || step === 'privacy' ? (
                <LegalPage
                  document={step}
                  onOpen={openLegal}
                  onHome={() => {
                    window.history.pushState(null, '', '/')
                    setStep('home')
                  }}
                />
              ) : step === 'contribute' ? (
                <ContributePage
                  token={tokenFromContributePath(window.location.pathname)}
                  onLogin={() => setAuthMode('login')}
                  onStart={() => {
                    window.history.pushState(null, '', '/create')
                    selection.selectCategory('photostrips')
                    setStep('select')
                  }}
                />
              ) : step === 'duet' ? (
                <DuetPage
                  token={resumedDuet ?? tokenFromDuetPath(window.location.pathname)}
                  onLogin={() => setAuthMode('login')}
                  onJoin={joinDuet}
                  onOpen={(token) => {
                    window.history.pushState(null, '', `/duet/${token}`)
                    setStep('duet')
                  }}
                  onList={openDuetList}
                  onStart={() => {
                    // Opens the Duet tab on its first frame; the person can pick any of the duet frames there.
                    window.history.pushState(null, '', '/create?category=duet&template=duet-frame')
                    selection.selectCategory('duet')
                    setStep('select')
                  }}
                />
              ) : step === 'invite' ? (
                <InvitePage
                  token={resumedInvite ?? window.location.pathname.slice('/invite/'.length)}
                  onLogin={() => setAuthMode('login')}
                  onSignup={() => setAuthMode('signup')}
                  onAccepted={() => {
                    window.history.pushState(null, '', '/business')
                    setStep('business')
                  }}
                />
              ) : step === 'business' ? (
                <BusinessPage
                  onLogin={() => setAuthMode('login')}
                  onGallery={() => {
                    window.history.pushState(null, '', '/gallery')
                    setStep('gallery')
                  }}
                />
              ) : step === 'gallery' ? (
                <GalleryPage
                  onLogin={() => setAuthMode('login')}
                  onCreate={() => {
                    window.history.pushState(null, '', '/create')
                    setStep('select')
                  }}
                />
              ) : step === 'home' ? (
                <LandingPage
                  onTemplates={() => {
                    window.history.pushState(null, '', '/create')
                    selection.selectCategory('photostrips')
                    setStep('select')
                  }}
                  onBlank={() => {
                    window.history.pushState(null, '', '/create')
                    selection.selectCategory('create')
                    setStep('select')
                  }}
                />
              ) : step === 'select' ? (
                <ChooseLookPage
                  selection={selection}
                  edits={edits}
                  signedIn={Boolean(user)}
                  onContinue={() => {
                    // Duet frames are for signed-in people only. Signing in keeps the person on this screen.
                    if (selection.template.duet && !user) { setAuthMode('login'); return }
                    photos.carryOver()
                    go(1)
                  }}
                />
              ) : step === 'source' ? (
                <CapturePage
                  template={shaped}
                  session={photos}
                  onBack={() => go(-1)}
                  onContinue={() => go(1)}
                />
              ) : step === 'customize' ? (
                <CustomizePage
                  template={shaped}
                  photos={photos}
                  edits={edits}
                  onBack={() => go(-1)}
                  onContinue={() => go(1)}
                />
              ) : step === 'review' ? (
                <ReviewPage
                  template={shaped}
                  photos={photos}
                  edits={edits}
                  onEdit={() => go(-1)}
                  onContinue={() => go(1)}
                />
              ) : selection.template.duet ? (
                <DuetExportPage
                  template={shaped}
                  photos={photos}
                  edits={edits}
                  joinToken={joinToken}
                  onBack={() => go(-1)}
                  onLogin={() => setAuthMode('login')}
                  onStartOver={() => {
                    leaveDuetJourney()
                    setStep('select')
                  }}
                  onCompleted={(token) => {
                    leaveDuetJourney()
                    window.history.pushState(null, '', `/duet/${token}`)
                    setStep('duet')
                  }}
                  onOpenFrames={openDuetList}
                />
              ) : (
                <ExportPage
                  template={shaped}
                  photos={photos}
                  edits={edits}
                  onBack={() => go(-1)}
                  onLogin={() => setAuthMode('login')}
                  onStartOver={() => {
                    startOver()
                    setStep('select')
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
        <AppFooter hasSavedPhotos={hasPhotos(photos.state)} onClearSaved={startOver} onLegal={openLegal} />
        <BottomNav
          step={step}
          onHome={() => {
            window.history.pushState(null, '', '/')
            setStep('home')
          }}
          onTemplates={() => {
            // Already creating: the tab just shows where you are, and must not send you back to choosing a look.
            if (!isOutsideJourney(step)) return
            window.history.pushState(null, '', '/create')
            selection.selectCategory('photostrips')
            setStep('select')
          }}
          onGallery={() => {
            window.history.pushState(null, '', '/gallery')
            setStep('gallery')
          }}
          onBusiness={() => {
            window.history.pushState(null, '', '/business')
            setStep('business')
          }}
          onLogin={() => setAuthMode('login')}
        />
        {authMode && (
          <LoginScreen
            mode={authMode}
            onClose={() => setAuthMode(null)}
            onSwitchMode={setAuthMode}
            // People who came for an event's photos are offered an emailed code; everyone else signs in as before.
            offerEmailCode={step === 'contribute' || pendingContribution() !== null}
            beforeRedirect={step === 'export' ? () => preserveExport(selection.template, photos, edits) : undefined}
          />
        )}
      </div>
    </MotionConfig>
  )
}

export default App
