import { GenerationOverlay } from './components/GenerationOverlay.tsx'
import { useConceptProgress } from './state/directionsWorkerClient.ts'
import { useStudio } from './state/studio.ts'
import { useEffect } from 'react'
import { Outlet, useLocation, useNavigation } from 'react-router-dom'
import { SiteHeader } from './components/SiteHeader.tsx'
import { AuthDialog } from './components/AuthDialog.tsx'
import { VoiceCopilotWidget } from './components/copilot/VoiceCopilotWidget.tsx'
import { useCopilotUi } from './lib/copilot/persona.ts'
import { useAuth } from './state/auth.ts'
import { useDesigns } from './state/designs.ts'
import { startAutosave } from './state/projects.ts'

export function App() {
  const { pathname } = useLocation()
  const concept=useConceptProgress()
  const directions=useStudio(s=>s.directions)
  const brief=useStudio(s=>s.brief)
  const copilotOpen = useCopilotUi((s) => s.open)
  const showCopilotGutter = copilotOpen && pathname.startsWith('/workspace') && !pathname.startsWith('/workspace/existing')
  const hasPlan=concept.sourceBrief===brief&&concept.plans.some(Boolean)
  const conceptLoading=!concept.error&&(concept.active||pathname==='/workspace/directions'&&directions===null)&&!(pathname==='/workspace/directions'&&hasPlan)
  const isWorkspace = pathname.startsWith('/workspace')
  // while the next page's code loads, the current page stays and a slim bar shows the move
  const loading = useNavigation().state === 'loading'

  const initAuth = useAuth((s) => s.init)
  const authDialogOpen = useAuth((s) => s.dialogOpen)
  const userId = useAuth((s) => s.user?.id ?? null)
  const fetchDesigns = useDesigns((s) => s.fetch)
  const clearDesigns = useDesigns((s) => s.clearLocal)

  useEffect(() => {
    initAuth()
  }, [initAuth])

  // the open project saves itself after every major change
  useEffect(() => startAutosave(), [])

  // keep the saved-designs list in sync with who's signed in
  useEffect(() => {
    if (userId) fetchDesigns()
    else clearDesigns()
  }, [userId, fetchDesigns, clearDesigns])

  return (
    <div className="flex min-h-dvh w-full min-w-0 flex-col">
      <div aria-hidden className={`pointer-events-none fixed inset-x-0 top-0 z-[60] h-0.5 origin-left bg-accent transition-[transform,opacity] duration-300 ${loading ? 'scale-x-75 opacity-100 ease-out' : 'scale-x-100 opacity-0'}`} />
      {conceptLoading&&<GenerationOverlay label="Generating your concepts" value={concept.value}/>}
      <SiteHeader variant={isWorkspace ? 'workspace' : 'marketing'} />
      <main
        className={`w-full min-w-0 flex-1 transition-[padding] duration-200 ${
          showCopilotGutter ? 'lg:pr-[390px] pb-56 lg:pb-0' : ''
        }`}
      >
        <Outlet />
      </main>
      {authDialogOpen && <AuthDialog />}
      <VoiceCopilotWidget />
    </div>
  )
}
