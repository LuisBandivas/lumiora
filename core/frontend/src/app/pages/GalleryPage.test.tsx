// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { GalleryPage } from './GalleryPage'
import { useAuth } from '../../features/auth/authContext'
import { useWorkspaces } from '../../platform/workspaces/workspaceContext'
import { useGallery } from '../../features/gallery/useGallery'
import { downloadCreation, signedUrls, type GalleryCreation } from '../../features/gallery/galleryApi'
import { downloadBlob } from '../../features/export/downloadBlob'

vi.mock('../../features/auth/authContext', () => ({ useAuth: vi.fn() }))
vi.mock('../../platform/workspaces/workspaceContext', () => ({ useWorkspaces: vi.fn() }))
vi.mock('../../features/gallery/useGallery', () => ({ useGallery: vi.fn() }))
vi.mock('../../features/export/downloadBlob', () => ({ downloadBlob: vi.fn() }))
vi.mock('../../features/gallery/galleryApi', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../features/gallery/galleryApi')>()),
  downloadCreation: vi.fn(), deleteMyAccount: vi.fn(), signedUrls: vi.fn(),
}))
vi.mock('../../features/gallery/SharePanel', () => ({ SharePanel: ({ token, label }: { token: string; label: string }) => <div role="region" aria-label={`Share ${label}`}>link {token}</div> }))

const photo = (id: string, title: string, folder: string | null = null): GalleryCreation => ({
  id, title, template_id: 'blank-1', folder_id: folder, png_path: `${id}.png`, thumbnail_path: `${id}-t.png`, png_bytes: 1000, created_at: '2026-12-01T10:00:00Z',
})

function makeGallery(over: Record<string, unknown> = {}) {
  return {
    overview: { total: 2, unfiled: 1, folders: [{ id: 'f1', name: 'Trips', created_at: '2026-11-01T00:00:00Z', count: 1 }] },
    overviewReady: true, shares: [{ token: 's1', creation_id: 'a', folder_id: null }], scope: 'all', search: '',
    items: [photo('a', 'Beach day', 'f1'), photo('b', 'Birthday')], hasMore: false, loading: false, loadingMore: false, listError: '', busy: false, notice: '',
    urlFor: () => 'blob:thumb', setSearch: vi.fn(), setNotice: vi.fn(), loadMore: vi.fn(), retry: vi.fn(), selectScope: vi.fn(),
    sharedFor: vi.fn((creationId: string | null) => creationId === 'a' ? { token: 's1', creation_id: 'a', folder_id: null } : undefined),
    addFolder: vi.fn().mockResolvedValue({ id: 'f9', name: 'New', created_at: '', count: 0 }), renameFolder: vi.fn(), removeFolder: vi.fn(), moveImage: vi.fn(),
    removeImage: vi.fn().mockResolvedValue(true), share: vi.fn(), unshare: vi.fn(), run: vi.fn((work: () => Promise<unknown>) => work()),
    ...over,
  }
}

function setup(over: Record<string, unknown> = {}, signedIn = true) {
  const gallery = makeGallery(over)
  vi.mocked(useGallery).mockReturnValue(gallery as never)
  vi.mocked(useAuth).mockReturnValue({ user: signedIn ? ({ id: 'me', email: 'eva@x.test' } as never) : null, loading: false } as never)
  vi.mocked(useWorkspaces).mockReturnValue({ personal: { id: 'pw' }, loading: false } as never)
  const handlers = { onCreate: vi.fn(), onLogin: vi.fn() }
  render(<GalleryPage {...handlers} />)
  return { gallery, ...handlers }
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.stubGlobal('IntersectionObserver', class { observe() {} disconnect() {} unobserve() {} })
  vi.mocked(signedUrls).mockResolvedValue(new Map())
})

describe('My gallery', () => {
  it('invites a signed-out visitor to sign in or make something first', async () => {
    const user = userEvent.setup()
    const { onLogin, onCreate } = setup({}, false)
    await user.click(screen.getByRole('button', { name: 'Sign in' }))
    await user.click(screen.getByRole('button', { name: 'Make something first' }))
    expect(onLogin).toHaveBeenCalled()
    expect(onCreate).toHaveBeenCalled()
  })

  it('shows the totals and one tile per saved creation', () => {
    setup()
    expect(screen.getByText(/of 25 creations/).parentElement).toHaveTextContent('2 of 25 creations')
    expect(screen.getByText('shared').parentElement).toHaveTextContent('1 shared')
    expect(screen.getByRole('button', { name: 'Open Beach day' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open Birthday' })).toBeInTheDocument()
  })

  it('says how many saves are left when the gallery is nearly full, and what to do when it is full', () => {
    setup({ overview: { total: 22, unfiled: 22, folders: [] } })
    expect(screen.getByRole('status')).toHaveTextContent('3 saves left.')
  })

  it('tells the owner to delete something once the gallery is full', () => {
    setup({ overview: { total: 25, unfiled: 25, folders: [] } })
    expect(screen.getByRole('status')).toHaveTextContent('Your gallery is full. Delete a creation to save another.')
  })

  it('marks shared creations with a badge', () => {
    setup()
    const shared = screen.getByRole('button', { name: 'Open Beach day' })
    expect(within(shared).getByLabelText('Shared')).toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: 'Open Birthday' })).queryByLabelText('Shared')).not.toBeInTheDocument()
  })

  it('opens a creation in the viewer', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Open Birthday' }))
    expect(screen.getByRole('dialog', { name: 'Birthday details' })).toBeInTheDocument()
  })

  it('deletes a creation only after a confirmation', async () => {
    const user = userEvent.setup()
    const { gallery } = setup()
    await user.click(screen.getByRole('button', { name: 'Open Birthday' }))
    await user.click(screen.getByRole('button', { name: 'Delete image' }))
    expect(gallery.removeImage).not.toHaveBeenCalled()
    await user.click(within(screen.getByRole('dialog', { name: 'Delete this image?' })).getByRole('button', { name: 'Delete image' }))
    expect(gallery.removeImage).toHaveBeenCalledWith(expect.objectContaining({ id: 'b' }))
  })

  it('offers All, Unfiled and each folder, and switches the folder', async () => {
    const user = userEvent.setup()
    const { gallery } = setup()
    const nav = screen.getByRole('navigation', { name: 'Gallery folders' })
    for (const name of ['All', 'Unfiled', 'Trips']) expect(within(nav).getByRole('button', { name })).toBeInTheDocument()
    await user.click(within(nav).getByRole('button', { name: 'Trips' }))
    expect(gallery.selectScope).toHaveBeenCalledWith('f1')
  })

  it('creates a folder from the New folder dialog', async () => {
    const user = userEvent.setup()
    const { gallery } = setup()
    await user.click(screen.getByRole('button', { name: 'New folder' }))
    const dialog = screen.getByRole('dialog', { name: 'New folder' })
    await user.type(within(dialog).getByRole('textbox'), 'Summer')
    await user.click(within(dialog).getByRole('button', { name: 'Create' }))
    expect(gallery.addFolder).toHaveBeenCalledWith('Summer')
  })

  it('offers rename, share and delete for the folder being viewed', async () => {
    const user = userEvent.setup()
    const { gallery } = setup({ scope: 'f1' })
    for (const name of ['Rename folder', 'Share folder', 'Delete folder']) expect(screen.getByRole('button', { name })).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Share folder' }))
    await user.click(within(screen.getByRole('dialog', { name: 'Share this folder?' })).getByRole('button', { name: 'Create link' }))
    expect(gallery.share).toHaveBeenCalledWith(null, 'f1')
  })

  it('shows the link panel when the folder is already shared', () => {
    setup({ scope: 'f1', sharedFor: vi.fn((_creation: string | null, folder: string | null) => folder === 'f1' ? { token: 'ft', creation_id: null, folder_id: 'f1' } : undefined) })
    expect(screen.getByRole('region', { name: 'Share folder' })).toHaveTextContent('ft')
    expect(screen.getByRole('button', { name: 'Folder is shared' })).toBeDisabled()
  })

  it('explains an empty gallery and offers to make a creation', async () => {
    const { onCreate } = setup({ items: [], overview: { total: 0, unfiled: 0, folders: [] } })
    expect(screen.getByText('No saved moments here yet')).toBeInTheDocument()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Make a creation' }))
    expect(onCreate).toHaveBeenCalled()
  })

  it('explains an empty search differently', () => {
    setup({ items: [], search: 'zzz' })
    expect(screen.getByText('No matches')).toBeInTheDocument()
  })

  it('shows a load failure with a retry', async () => {
    const { gallery } = setup({ listError: 'Could not load your gallery.' })
    expect(screen.getByRole('alert')).toHaveTextContent('Could not load your gallery.')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Try again' }))
    expect(gallery.retry).toHaveBeenCalled()
  })

  it('loads more on request when there is another page', async () => {
    const { gallery } = setup({ hasMore: true })
    await userEvent.setup().click(screen.getByRole('button', { name: 'Load more' }))
    expect(gallery.loadMore).toHaveBeenCalled()
  })

  it('switches to the feed view with per-post actions', async () => {
    const user = userEvent.setup()
    const { gallery } = setup()
    vi.mocked(downloadCreation).mockResolvedValue(new Blob(['x']))
    await user.click(screen.getByRole('tab', { name: 'Feed view' }))
    expect(screen.getAllByRole('button', { name: 'Download' })).toHaveLength(2)
    await user.click(screen.getAllByRole('button', { name: 'Download' })[0])
    expect(gallery.run).toHaveBeenCalled()
    await vi.waitFor(() => expect(downloadBlob).toHaveBeenCalled())
  })

  it('makes deleting an account a typed confirmation', async () => {
    const user = userEvent.setup()
    setup()
    await user.click(screen.getByRole('button', { name: 'Settings' }))
    await user.click(screen.getByRole('button', { name: /Delete my account/ }))
    const dialog = screen.getByRole('dialog', { name: 'Delete your account' })
    const confirm = within(dialog).getByRole('button', { name: 'Delete account' })
    expect(confirm).toBeDisabled()
    await user.type(within(dialog).getByRole('textbox'), 'DELETE')
    expect(confirm).toBeEnabled()
  })
})
