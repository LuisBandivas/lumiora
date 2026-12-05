import { useState, type FormEvent } from 'react'
import { useAuth } from '../../features/auth/authContext'
import { SegmentedTabs } from '@/components/ui/segmented-tabs'
import { PromptDialog } from '../../features/gallery/Dialogs'
import { EventsPanel } from '../../features/events/EventsPanel'
import { LinksPanel } from '../../features/events/LinksPanel'
import { SettingsPanel } from '../../features/team/SettingsPanel'
import { TeamPanel } from '../../features/team/TeamPanel'
import { RequestBusinessAccess } from '../../features/access/RequestBusinessAccess'
import { useBusinessAccess } from '../../features/access/useBusinessAccess'
import { useWorkspaces } from '../../platform/workspaces/workspaceContext'
import { can, ROLE_LABELS } from '../../platform/workspaces/permissions'
import { createBusinessWorkspace, type Workspace } from '../../platform/workspaces/workspacesApi'
import { Button } from '@/components/ui/button'
import { Input, NativeSelect } from '@/components/ui/input'

type Tab = 'events' | 'links' | 'team' | 'settings'

/** Links are for the people who can create them (owners and admins); everyone else never sees an empty, unusable tab. */
function sectionsFor(role: Workspace['role']): { id: Tab; label: string }[] {
  return [
    { id: 'events', label: 'Events' },
    ...(can(role, 'galleries.manage') ? [{ id: 'links' as const, label: 'Links' }] : []),
    { id: 'team', label: 'Team' },
    { id: 'settings', label: 'Settings' },
  ]
}

export function BusinessPage({ onLogin, onGallery }: { onLogin: () => void; onGallery: () => void }) {
  const { user, loading: authLoading } = useAuth()
  const { businesses, current, loading, error, setCurrent, refresh } = useWorkspaces()
  const { access, error: accessError, loading: accessLoading, refresh: refreshAccess } = useBusinessAccess(user?.id ?? null)
  const [tab, setTab] = useState<Tab>('events')
  const [creating, setCreating] = useState(false)
  const [busy, setBusy] = useState(false)
  const [createError, setCreateError] = useState('')
  const [firstName, setFirstName] = useState('')

  async function create(name: string) {
    setBusy(true)
    setCreateError('')
    try {
      const id = await createBusinessWorkspace(name)
      setCurrent(id)
      await refresh()
      setTab('events')
      setCreating(false)
      setFirstName('')
    } catch (reason) {
      setCreateError(reason instanceof Error ? reason.message : 'Could not create the workspace.')
    } finally {
      setBusy(false)
    }
  }

  const submitFirst = (event: FormEvent) => {
    event.preventDefault()
    if (firstName.trim()) void create(firstName.trim())
  }

  return (
    <section className="gallery-page flex w-full flex-1 flex-col px-3 py-6 sm:px-6 sm:py-10 lg:px-10" aria-labelledby="business-heading">
      {authLoading || (user && loading && businesses.length === 0) ? <div className="gallery-state" role="status">Loading your workspaces…</div>
        : !user ? (
          <div className="gallery-state gallery-state-compact">
            <h1 id="business-heading" className="text-3xl">Ephemora for photo booth businesses</h1>
            <p className="mt-2 max-w-md text-muted-foreground">Sign in to create a business workspace and invite your team. Your personal creations stay separate and private.</p>
            <Button size="lg" type="button" onClick={onLogin} className="mt-5">Sign in</Button>
          </div>
        ) : error ? (
          <div className="gallery-state gallery-state-compact" role="alert">
            <h1 id="business-heading" className="text-3xl">Workspaces could not load</h1>
            <p className="mt-2 text-sm text-muted-foreground">{error}</p>
            <Button type="button" onClick={() => void refresh()} className="mt-5">Try again</Button>
          </div>
        ) : !current && accessLoading ? (
          <div className="gallery-state" role="status">Checking your business access…</div>
        ) : !current && accessError ? (
          <div className="gallery-state gallery-state-compact" role="alert">
            <h1 id="business-heading" className="text-3xl">Business access could not load</h1>
            <p className="mt-2 text-sm text-muted-foreground">{accessError}</p>
            <Button type="button" onClick={() => void refreshAccess()} className="mt-5">Try again</Button>
          </div>
        ) : !current && access && !access.approved ? (
          <RequestBusinessAccess access={access} email={user.email ?? ''} onSubmitted={refreshAccess} onGallery={onGallery} />
        ) : !current ? (
          <div className="mx-auto w-full max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-[.22em] text-primary">Business</p>
            <h1 id="business-heading" className="mt-3 text-3xl sm:text-4xl">Run photo booths with a team</h1>
            <p className="mt-3 text-muted-foreground">A business workspace lets you invite operators, create an event for each booking, collect its photos in a shared gallery, and send clients a link. It stays apart from your personal gallery.</p>
            <form onSubmit={submitFirst} className="mt-6 flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1 text-sm font-medium">Business name
                <Input value={firstName} onChange={(event) => setFirstName(event.target.value)} maxLength={80} placeholder="For example, Golden Hour Booths" className="mt-1 w-full" />
              </label>
              <Button size="lg" type="submit" disabled={busy || !firstName.trim()}>{busy ? 'Creating…' : 'Create workspace'}</Button>
            </form>
            {createError && <p role="alert" className="mt-3 text-sm text-destructive">{createError}</p>}
            <p className="mt-6 text-sm text-muted-foreground">Your personal gallery is not part of a business workspace. <Button variant="link" onClick={onGallery} className="h-auto">Go to My gallery</Button></p>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-[.22em] text-primary">Business</p>
            <h1 id="business-heading" className="mt-2 text-3xl sm:text-4xl">{current.name}</h1>
            <p className="mt-1 text-sm text-muted-foreground">You are {/^[aeiou]/i.test(ROLE_LABELS[current.role]) ? 'an' : 'a'} {ROLE_LABELS[current.role].toLowerCase()} here. Your personal gallery stays private to you.</p>

            <div className="mt-5 flex flex-wrap items-end gap-2">
              {businesses.length > 1 && (
                <label className="text-sm font-medium">Workspace
                  <NativeSelect value={current.id} onChange={(event) => { setCurrent(event.target.value); setTab('events') }} className="mt-1 block">
                    {businesses.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
                  </NativeSelect>
                </label>
              )}
              {access?.approved && <Button variant="secondary" type="button" onClick={() => setCreating(true)}>New business workspace</Button>}
            </div>

            {(() => {
              const sections = sectionsFor(current.role)
              // After switching to a workspace where the chosen section is not available, fall back to Events.
              const active: Tab = sections.some((section) => section.id === tab) ? tab : 'events'
              return (
                <>
                  <SegmentedTabs label="Workspace sections" idPrefix="business-tab" panelId="business-panel" value={active} onChange={setTab}
                    tabs={sections.map((entry) => ({ id: entry.id, label: entry.label }))} className="mt-6" />
                  <div role="tabpanel" id="business-panel" aria-labelledby={`business-tab-${active}`} className="mt-6">
                    {active === 'events' ? <EventsPanel key={current.id} workspace={current} userId={user.id} />
                      : active === 'links' ? <LinksPanel key={current.id} workspace={current} />
                      : active === 'team' ? <TeamPanel key={current.id} workspace={current} userId={user.id} onChanged={refresh} />
                      : <SettingsPanel key={current.id} workspace={current} userId={user.id} onChanged={refresh} />}
                  </div>
                </>
              )
            })()}
          </div>
        )}
      {creating && (
        <PromptDialog title="New business workspace" description={createError || 'Name your business. You become its owner and can invite a team.'} confirmLabel={busy ? 'Creating…' : 'Create'} onClose={() => { setCreating(false); setCreateError('') }} onSubmit={(value) => void create(value)} />
      )}
    </section>
  )
}
