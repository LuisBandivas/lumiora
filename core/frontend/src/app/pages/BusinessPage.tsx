import { useState, type FormEvent } from 'react'
import { useAuth } from '../../features/auth/authContext'
import { navigateTabs } from '../../components/ui/tabNavigation'
import { PromptDialog } from '../../features/gallery/Dialogs'
import { EventsPanel } from '../../features/events/EventsPanel'
import { LinksPanel } from '../../features/events/LinksPanel'
import { SettingsPanel } from '../../features/team/SettingsPanel'
import { TeamPanel } from '../../features/team/TeamPanel'
import { useWorkspaces } from '../../platform/workspaces/workspaceContext'
import { can, ROLE_LABELS } from '../../platform/workspaces/permissions'
import { createBusinessWorkspace, type Workspace } from '../../platform/workspaces/workspacesApi'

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
            <p className="mt-2 max-w-md text-muted">Sign in to create a business workspace and invite your team. Your personal creations stay separate and private.</p>
            <button type="button" onClick={onLogin} className="gallery-btn gallery-btn-primary gallery-btn-lg mt-5">Sign in</button>
          </div>
        ) : error ? (
          <div className="gallery-state gallery-state-compact" role="alert">
            <h1 id="business-heading" className="text-3xl">Workspaces could not load</h1>
            <p className="mt-2 text-sm text-muted">{error}</p>
            <button type="button" onClick={() => void refresh()} className="gallery-btn gallery-btn-primary mt-5">Try again</button>
          </div>
        ) : !current ? (
          <div className="mx-auto w-full max-w-xl">
            <p className="text-xs font-semibold uppercase tracking-[.22em] text-[#a26f65]">Business</p>
            <h1 id="business-heading" className="mt-3 text-3xl sm:text-4xl">Run photo booths with a team</h1>
            <p className="mt-3 text-muted">A business workspace lets you invite operators, create an event for each booking, collect its photos in a shared gallery, and send clients a link. It stays apart from your personal gallery.</p>
            <form onSubmit={submitFirst} className="mt-6 flex flex-wrap items-end gap-2">
              <label className="min-w-0 flex-1 text-sm font-medium">Business name
                <input value={firstName} onChange={(event) => setFirstName(event.target.value)} maxLength={80} placeholder="For example, Golden Hour Booths" className="gallery-input mt-1 w-full" />
              </label>
              <button type="submit" disabled={busy || !firstName.trim()} className="gallery-btn gallery-btn-primary gallery-btn-lg">{busy ? 'Creating…' : 'Create workspace'}</button>
            </form>
            {createError && <p role="alert" className="mt-3 text-sm text-red-800">{createError}</p>}
            <p className="mt-6 text-sm text-muted">Your personal gallery is not part of a business workspace. <button type="button" onClick={onGallery} className="font-medium text-ink underline underline-offset-4">Go to My gallery</button></p>
          </div>
        ) : (
          <div className="mx-auto w-full max-w-3xl">
            <p className="text-xs font-semibold uppercase tracking-[.22em] text-[#a26f65]">Business</p>
            <h1 id="business-heading" className="mt-2 text-3xl sm:text-4xl">{current.name}</h1>
            <p className="mt-1 text-sm text-muted">You are {/^[aeiou]/i.test(ROLE_LABELS[current.role]) ? 'an' : 'a'} {ROLE_LABELS[current.role].toLowerCase()} here. Your personal gallery stays private to you.</p>

            <div className="mt-5 flex flex-wrap items-end gap-2">
              {businesses.length > 1 && (
                <label className="text-sm font-medium">Workspace
                  <select value={current.id} onChange={(event) => { setCurrent(event.target.value); setTab('events') }} className="gallery-input mt-1 block">
                    {businesses.map((workspace) => <option key={workspace.id} value={workspace.id}>{workspace.name}</option>)}
                  </select>
                </label>
              )}
              <button type="button" onClick={() => setCreating(true)} className="gallery-btn">New business workspace</button>
            </div>

            {(() => {
              const sections = sectionsFor(current.role)
              // After switching to a workspace where the chosen section is not available, fall back to Events.
              const active: Tab = sections.some((section) => section.id === tab) ? tab : 'events'
              return (
                <>
                  <div role="tablist" aria-label="Workspace sections" onKeyDown={navigateTabs} className="mt-6 flex flex-wrap gap-2 border-b border-line pb-3">
                    {sections.map((entry) => (
                      <button key={entry.id} type="button" role="tab" id={`business-tab-${entry.id}`} aria-selected={active === entry.id} aria-controls="business-panel" tabIndex={active === entry.id ? 0 : -1} onClick={() => setTab(entry.id)}
                        className={`min-h-11 rounded-full border px-4 py-2 text-sm font-medium transition-colors sm:min-h-0 ${active === entry.id ? 'border-accent bg-accent text-accent-ink' : 'border-line bg-surface text-muted hover:border-champagne hover:text-ink'}`}>
                        {entry.label}
                      </button>
                    ))}
                  </div>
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
