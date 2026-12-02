import { useCallback, useEffect, useRef, useState } from 'react'
import { FiPlus, FiFolderPlus, FiTrash2, FiDownload, FiEdit2, FiFolder, FiGrid, FiLink, FiMaximize2, FiImage, FiSearch, FiShare2, FiList, FiSettings, FiX, FiInbox } from 'react-icons/fi'
import { useAuth } from '../../features/auth/authContext'
import { useWorkspaces } from '../../platform/workspaces/workspaceContext'
import { downloadBlob } from '../../features/export/downloadBlob'
import { deleteMyAccount, downloadCreation, type GalleryCreation } from '../../features/gallery/galleryApi'
import { CreationViewer } from '../../features/gallery/CreationViewer'
import { ConfirmDialog, Modal, PromptDialog } from '../../features/gallery/Dialogs'
import { SharePanel } from '../../features/gallery/SharePanel'
import { useGallery } from '../../features/gallery/useGallery'

type DialogState =
  | { kind: 'new-folder' }
  | { kind: 'rename-folder'; id: string; name: string }
  | { kind: 'delete-folder'; id: string }
  | { kind: 'share-folder'; id: string }
  | { kind: 'delete-image'; item: GalleryCreation }
  | { kind: 'settings' }
  | { kind: 'delete-account' }

const formatDate = (value: string) => new Date(value).toLocaleDateString(undefined, { year: 'numeric', month: 'short', day: 'numeric' })

function IconButton({ label, onClick, disabled, active, danger, children }: { label: string; onClick: () => void; disabled?: boolean; active?: boolean; danger?: boolean; children: React.ReactNode }) {
  return <button type="button" aria-label={label} title={label} aria-pressed={active} disabled={disabled} onClick={onClick} className={`gallery-icon-btn ${active ? 'is-active' : ''} ${danger ? 'is-danger' : ''}`}>{children}</button>
}

export function GalleryPage({ onCreate, onLogin }: { onCreate: () => void; onLogin: () => void }) {
  const { user, loading: authLoading } = useAuth()
  const { personal, loading: workspacesLoading } = useWorkspaces()
  // Waits briefly for the workspace list so the share count is scoped to My gallery; if the list fails the gallery still loads.
  const gallery = useGallery(!!user && !workspacesLoading, personal?.id ?? null)
  const { overview, items, scope, hasMore, loadMore } = gallery
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [dialog, setDialog] = useState<DialogState | null>(null)
  const [view, setView] = useState<'grid' | 'feed'>('grid')
  const [searchOpen, setSearchOpen] = useState(false)
  const sentinel = useRef<HTMLDivElement>(null)

  const selectedIndex = items.findIndex((item) => item.id === selectedId)
  const selected = selectedIndex >= 0 ? items[selectedIndex] : undefined
  const currentFolder = overview.folders.find((entry) => entry.id === scope)
  const heading = scope === 'all' ? 'All creations' : scope === 'unfiled' ? 'Unfiled' : currentFolder?.name ?? 'Folder'
  const folderShare = currentFolder ? gallery.sharedFor(null, currentFolder.id) : undefined
  const searching = gallery.search.trim().length > 0
  const initial = (user?.email ?? 'E').slice(0, 1).toUpperCase()

  useEffect(() => {
    const node = sentinel.current
    if (!node || !hasMore) return
    const observer = new IntersectionObserver((entries) => { if (entries.some((entry) => entry.isIntersecting)) void loadMore() }, { rootMargin: '800px 0px' })
    observer.observe(node)
    return () => observer.disconnect()
  }, [hasMore, loadMore, items.length])

  const step = useCallback((direction: -1 | 1) => {
    const target = items[selectedIndex + direction]
    if (target) setSelectedId(target.id)
    else if (direction === 1) void loadMore()
  }, [items, selectedIndex, loadMore])

  async function confirm(state: DialogState, value?: string) {
    setDialog(null)
    if (state.kind === 'new-folder' && value) {
      const folder = await gallery.addFolder(value)
      if (folder) gallery.selectScope(folder.id)
    } else if (state.kind === 'rename-folder' && value) await gallery.renameFolder(state.id, value)
    else if (state.kind === 'delete-folder') await gallery.removeFolder(state.id)
    else if (state.kind === 'share-folder') await gallery.share(null, state.id)
    else if (state.kind === 'delete-image') {
      const index = items.findIndex((item) => item.id === state.item.id)
      const neighbour = items[index + 1] ?? items[index - 1]
      if (await gallery.removeImage(state.item)) setSelectedId((current) => current === state.item.id ? neighbour?.id ?? null : current)
    } else if (state.kind === 'delete-account') {
      await gallery.run(async () => { await deleteMyAccount(); window.location.assign('/') })
    }
  }

  const download = (item: GalleryCreation) => void gallery.run(async () => downloadBlob(await downloadCreation(item), `ephemora-${item.template_id}.png`))
  const toggleShare = (item: GalleryCreation) => {
    const existing = gallery.sharedFor(item.id, null)
    void (existing ? gallery.unshare(existing.token) : gallery.share(item.id, null))
  }
  const pick = (id: string) => { gallery.selectScope(id); setSelectedId(null) }

  const highlights = [
    { id: 'all', name: 'All', icon: <FiImage /> },
    { id: 'unfiled', name: 'Unfiled', icon: <FiInbox /> },
    ...overview.folders.map((entry) => ({ id: entry.id, name: entry.name, icon: <FiFolder /> })),
  ]

  return (
    <section className="gallery-page flex w-full flex-1 flex-col px-3 py-6 sm:px-6 sm:py-10 lg:px-10" aria-labelledby="gallery-heading">
      {authLoading ? <div className="gallery-state" role="status">Checking your account…</div>
        : !user ? <div className="gallery-state gallery-state-compact"><h1 id="gallery-heading" className="text-3xl">Your private gallery</h1><p className="mt-2 max-w-md text-muted">Creations you choose to save appear here, private until you share them. Photos you take stay on your device until then.</p><div className="mt-5 flex flex-wrap justify-center gap-2"><button type="button" onClick={onLogin} className="gallery-btn gallery-btn-primary gallery-btn-lg">Sign in</button><button type="button" onClick={onCreate} className="gallery-btn gallery-btn-lg">Make something first</button></div></div>
        : <>
          <header className="gallery-profile">
            <div className="gallery-avatar" aria-hidden="true"><span>{initial}</span></div>
            <div className="min-w-0 flex-1">
              <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                <h1 id="gallery-heading" className="text-2xl sm:text-3xl">My gallery</h1>
                <button type="button" onClick={onCreate} className="gallery-btn gallery-btn-primary"><FiPlus aria-hidden="true" /> Create</button>
                <IconButton label="Settings" onClick={() => setDialog({ kind: 'settings' })}><FiSettings /></IconButton>
              </div>
              <ul className="gallery-stats">
                <li><strong>{overview.total}</strong> creations</li>
                <li><strong>{overview.folders.length}</strong> folders</li>
                <li><strong>{gallery.shares.length}</strong> shared</li>
              </ul>
              <p className="mt-2 text-sm text-muted">A private home for the moments you choose to keep.</p>
            </div>
          </header>

          {gallery.notice && <p role="alert" className="mt-5 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-800">{gallery.notice}</p>}

          <nav aria-label="Gallery folders" className="gallery-highlights">
            {highlights.map((entry) => (
              <button key={entry.id} type="button" aria-current={scope === entry.id ? 'page' : undefined} onClick={() => pick(entry.id)} className="gallery-highlight">
                <span className="gallery-highlight-ring">
                  <span className="gallery-highlight-icon">{entry.icon}</span>
                </span>
                <span className="gallery-highlight-label">{entry.name}</span>
              </button>
            ))}
            <button type="button" disabled={gallery.busy} onClick={() => setDialog({ kind: 'new-folder' })} className="gallery-highlight" aria-label="New folder">
              <span className="gallery-highlight-ring is-new">
                <span className="gallery-highlight-icon">
                  <FiFolderPlus />
                  </span>
                </span>
              <span className="gallery-highlight-label">New</span>
            </button>
          </nav>

          <div className="gallery-toolbar">
            <div className="flex min-w-0 items-center gap-1">
              <div role="tablist" aria-label="Layout" className="flex">
                <button type="button" role="tab" aria-selected={view === 'grid'} aria-label="Grid view" title="Grid view" onClick={() => setView('grid')} className="gallery-tab"><FiGrid /></button>
                <button type="button" role="tab" aria-selected={view === 'feed'} aria-label="Feed view" title="Feed view" onClick={() => setView('feed')} className="gallery-tab"><FiList /></button>
              </div>
              <h2 className="ml-3 truncate text-lg">{heading}</h2>
            </div>
            <div className="flex items-center gap-1.5">
              <div className={`gallery-search ${searchOpen || searching ? 'is-open' : ''}`}>
                <FiSearch aria-hidden="true" className="shrink-0 text-lg" />
                <input type="search" value={gallery.search} onChange={(event) => gallery.setSearch(event.target.value)} onFocus={() => setSearchOpen(true)} onBlur={() => setSearchOpen(false)} placeholder="Search" aria-label="Search creations by title" />
                {searching && <button type="button" aria-label="Clear search" onMouseDown={(event) => event.preventDefault()} onClick={() => gallery.setSearch('')} className="shrink-0"><FiX /></button>}
              </div>
              {currentFolder && <>
                <IconButton label="Rename folder" disabled={gallery.busy} onClick={() => setDialog({ kind: 'rename-folder', id: currentFolder.id, name: currentFolder.name })}><FiEdit2 /></IconButton>
                <IconButton label={folderShare ? 'Folder is shared' : 'Share folder'} active={!!folderShare} disabled={gallery.busy || !!folderShare} onClick={() => setDialog({ kind: 'share-folder', id: currentFolder.id })}><FiLink /></IconButton>
                <IconButton label="Delete folder" danger disabled={gallery.busy} onClick={() => setDialog({ kind: 'delete-folder', id: currentFolder.id })}><FiTrash2 /></IconButton>
              </>}
            </div>
          </div>

          {folderShare && <div className="mx-auto max-w-xl"><SharePanel token={folderShare.token} label="folder" onStop={() => void gallery.unshare(folderShare.token)} /></div>}

          <div className="mt-3 flex flex-1 flex-col" aria-busy={gallery.loading}>
            {gallery.listError ? <div className="gallery-state" role="alert"><h3 className="text-2xl">Gallery could not load</h3><p className="mt-2 text-sm text-muted">{gallery.listError}</p><button type="button" onClick={gallery.retry} className="gallery-btn gallery-btn-primary mt-5">Try again</button></div>
              : gallery.loading ? <div className={view === 'grid' ? 'gallery-grid' : 'gallery-feed'} role="status" aria-label="Loading your gallery">{Array.from({ length: view === 'grid' ? 12 : 2 }, (_, index) => <div key={index} className={view === 'grid' ? 'gallery-tile gallery-skeleton' : 'gallery-post gallery-skeleton'} aria-hidden="true" />)}</div>
              : items.length === 0 ? <div className="gallery-state"><FiImage aria-hidden="true" className="text-4xl text-muted" /><h3 className="mt-3 text-2xl">{searching ? 'No matches' : 'No saved moments here yet'}</h3><p className="mt-2 text-sm text-muted">{searching ? 'Try a different title.' : 'Save a creation from Export to find it here.'}</p>{!searching && <button type="button" onClick={onCreate} className="gallery-btn gallery-btn-primary gallery-btn-lg mt-5">Make a creation</button>}</div>
              : view === 'grid' ? <ul className="gallery-grid">
                {items.map((item) => {
                  const url = gallery.urlFor(item.thumbnail_path)
                  const shared = !!gallery.sharedFor(item.id, null)
                  return <li key={item.id}>
                    <button type="button" onClick={() => setSelectedId(item.id)} className="gallery-tile" aria-label={`Open ${item.title}`}>
                      {url ? <img src={url} alt="" loading="lazy" decoding="async" /> : <span className="gallery-skeleton absolute inset-0" />}
                      {shared && <span className="gallery-badge" aria-label="Shared"><FiLink aria-hidden="true" /></span>}
                      <span className="gallery-tile-overlay"><span className="truncate">{item.title}</span></span>
                    </button>
                  </li>
                })}
              </ul>
              : <ul className="gallery-feed">
                {items.map((item) => {
                  const url = gallery.urlFor(item.thumbnail_path)
                  const shared = !!gallery.sharedFor(item.id, null)
                  return <li key={item.id} className="gallery-post">
                    <div className="gallery-post-head">
                      <span className="gallery-avatar gallery-avatar-sm" aria-hidden="true"><span>{initial}</span></span>
                      <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{item.title}</p><p className="text-xs text-muted">{formatDate(item.created_at)}</p></div>
                    </div>
                    <button type="button" onClick={() => setSelectedId(item.id)} className="gallery-post-media" aria-label={`Open ${item.title}`}>
                      {url ? <img src={url} alt={item.title} loading="lazy" decoding="async" /> : <span className="gallery-skeleton absolute inset-0" />}
                    </button>
                    <div className="gallery-post-actions">
                      <IconButton label="Download" disabled={gallery.busy} onClick={() => download(item)}><FiDownload /></IconButton>
                      <IconButton label={shared ? 'Stop sharing' : 'Share'} active={shared} disabled={gallery.busy} onClick={() => toggleShare(item)}><FiShare2 /></IconButton>
                      <IconButton label="Open details" onClick={() => setSelectedId(item.id)}><FiMaximize2 /></IconButton>
                      <span className="flex-1" />
                      <IconButton label="Delete" danger disabled={gallery.busy} onClick={() => setDialog({ kind: 'delete-image', item })}><FiTrash2 /></IconButton>
                    </div>
                  </li>
                })}
              </ul>}
            <div ref={sentinel} className="h-px" aria-hidden="true" />
            {hasMore && <div className="mt-6 flex justify-center"><button type="button" disabled={gallery.loadingMore} onClick={() => void loadMore()} className="gallery-btn">{gallery.loadingMore ? 'Loading…' : 'Load more'}</button></div>}
          </div>
        </>}

      {selected && <CreationViewer
        item={selected}
        position={selectedIndex}
        total={hasMore ? Math.max(overview.total, items.length) : items.length}
        folders={overview.folders}
        thumbUrl={gallery.urlFor(selected.thumbnail_path)}
        share={gallery.sharedFor(selected.id, null)}
        busy={gallery.busy}
        onClose={() => setSelectedId(null)}
        onStep={step}
        onDownload={() => download(selected)}
        onMove={(folderId) => void gallery.moveImage(selected, folderId)}
        onDelete={() => setDialog({ kind: 'delete-image', item: selected })}
        onShare={() => void gallery.share(selected.id, null)}
        onStopSharing={(token) => void gallery.unshare(token)}
      />}


      {dialog?.kind === 'settings' && <Modal label="Settings" onClose={() => setDialog(null)} className="gallery-dialog-narrow">
        <div className="p-6">
          <div className="flex items-center justify-between"><h2 className="text-2xl">Settings</h2><IconButton label="Close" onClick={() => setDialog(null)}><FiX /></IconButton></div>
          <div className="mt-5 rounded-lg border border-line p-4">
            <h3 className="text-sm font-semibold">Account and data</h3>
            <p className="mt-1 text-sm text-muted">Deleting your account permanently removes your saved images, folders, and share links.</p>
            <button type="button" disabled={gallery.busy} onClick={() => setDialog({ kind: 'delete-account' })} className="gallery-btn gallery-btn-danger-quiet mt-3"><FiTrash2 aria-hidden="true" /> Delete my account</button>
          </div>
        </div>
      </Modal>}      {dialog?.kind === 'new-folder' && <PromptDialog title="New folder" description="Group related creations together." confirmLabel="Create" onSubmit={(value) => void confirm(dialog, value)} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'rename-folder' && <PromptDialog title="Rename folder" initial={dialog.name} confirmLabel="Save" onSubmit={(value) => void confirm(dialog, value)} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'delete-folder' && <ConfirmDialog title="Delete this folder?" description="Its images will not be deleted. They become unfiled, and any folder share link stops working." confirmLabel="Delete folder" danger onConfirm={() => void confirm(dialog)} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'share-folder' && <ConfirmDialog title="Share this folder?" description="Anyone with the link can view this folder, including images you add later. You can stop sharing at any time." confirmLabel="Create link" onConfirm={() => void confirm(dialog)} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'delete-image' && <ConfirmDialog title="Delete this image?" description="This permanently removes the image and its share link." confirmLabel="Delete image" danger onConfirm={() => void confirm(dialog)} onClose={() => setDialog(null)} />}
      {dialog?.kind === 'delete-account' && <PromptDialog title="Delete your account" description="This permanently removes your account and all saved creations. Type DELETE to confirm." expected="DELETE" confirmLabel="Delete account" onSubmit={() => void confirm(dialog)} onClose={() => setDialog(null)} />}
    </section>
  )
}
