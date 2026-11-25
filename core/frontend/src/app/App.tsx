import { useCallback, useEffect, useRef, useState } from 'react'
import { AnimatePresence, MotionConfig, motion } from 'motion/react'
import { steps, stepIndex, type JourneyStep } from './journey'
import { AppFooter } from './layouts/AppFooter'
import { AppHeader } from './layouts/AppHeader'
import { StepIndicator } from './layouts/StepIndicator'
import { CapturePage } from './pages/CapturePage'
import { CustomizePage } from './pages/CustomizePage'
import { ChooseLookPage } from './pages/ChooseLookPage'
import { ReviewPage } from './pages/ReviewPage'
import { ExportPage } from './pages/ExportPage'
import { LandingPage } from './pages/LandingPage'
import { usePhotoSession } from '../features/camera/usePhotoSession'
import { useEditSettings } from '../features/editor/useEditSettings'
import { useTemplateSelection } from '../features/templates/useTemplateSelection'
import { LoginScreen } from '../features/auth/LoginScreen'

function App() {
  const [authMode, setAuthMode] = useState<'login' | 'signup' | null>(() => {
    const path = window.location.pathname
    if (path !== '/login' && path !== '/signup') return null
    window.history.replaceState(null, '', `/${window.location.search}`)
    return path === '/signup' ? 'signup' : 'login'
  })
  const [step, setStep] = useState<JourneyStep | 'home'>(() => window.location.pathname === '/create' ? 'select' : 'home')
  const selection = useTemplateSelection()
  const photos = usePhotoSession(selection.template)
  const edits = useEditSettings()
  const previousStep = useRef<JourneyStep | 'home'>('home')

  useEffect(() => {
    const onPop = () => {
      const path = window.location.pathname
      if (path === '/login' || path === '/signup') {
        setAuthMode(path === '/signup' ? 'signup' : 'login')
        window.history.replaceState(null, '', `/${window.location.search}`)
        setStep('home')
      } else {
        setAuthMode(null)
        setStep(path === '/create' ? 'select' : 'home')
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

  const index = step === 'home' ? 0 : stepIndex(step)
  const go =(delta: number) => setStep(steps[index + delta].id)

  return (
    <MotionConfig reducedMotion="user">
      <div className="flex min-h-screen flex-col">
        <AppHeader
          isHome={step === 'home'}
          onLogin={() => setAuthMode('login')}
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
        {step !== 'home' && <StepIndicator current={step} onNavigate={setStep} />}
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
              {step === 'home' ? (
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
                <ChooseLookPage selection={selection} onContinue={() => go(1)} />
              ) : step === 'source' ? (
                <CapturePage
                  template={selection.template}
                  session={photos}
                  onBack={() => go(-1)}
                  onContinue={() => go(1)}
                />
              ) : step === 'customize' ? (
                <CustomizePage
                  template={selection.template}
                  photos={photos}
                  edits={edits}
                  onBack={() => go(-1)}
                  onContinue={() => go(1)}
                />
              ) : step === 'review' ? (
                <ReviewPage
                  template={selection.template}
                  photos={photos}
                  edits={edits}
                  onEdit={() => go(-1)}
                  onContinue={() => go(1)}
                />
              ) : (
                <ExportPage
                  template={selection.template}
                  photos={photos}
                  edits={edits}
                  onBack={() => go(-1)}
                  onStartOver={() => {
                    photos.clearAll()
                    edits.reset()
                    setStep('select')
                  }}
                />
              )}
            </motion.div>
          </AnimatePresence>
        </main>
        <AppFooter />
        {authMode && (
          <LoginScreen
            mode={authMode}
            onClose={() => setAuthMode(null)}
            onSwitchMode={setAuthMode}
          />
        )}
      </div>
    </MotionConfig>
  )
}

export default App
