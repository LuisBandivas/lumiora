// @vitest-environment jsdom
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { CreationViewer } from './CreationViewer'
import type { GalleryCreation, GalleryFolderSummary } from './galleryApi'
import { signedUrls } from './galleryApi'

vi.mock('./galleryApi', async (importOriginal) => ({ ...(await importOriginal<typeof import('./galleryApi')>()), signedUrls: vi.fn() }))
// The real panel draws a QR code on a canvas, which jsdom does not have.
vi.mock('./SharePanel', () => ({ SharePanel: ({ token, onStop }: { token: string; onStop: () => void }) => <div role="region" aria-label="Share image"><span>link {token}</span><button type="button" onClick={onStop}>Stop sharing</button></div> }))

const item: GalleryCreation = { id: 'c1', title: 'Beach day', template_id: 'blank-1', folder_id: 'f1', png_path: 'c1.png', thumbnail_path: 'c1-t.png', png_bytes: 2_621_440, created_at: '2026-12-01T10:00:00Z' }
const folders: GalleryFolderSummary[] = [{ id: 'f1', name: 'Trips', created_at: '2026-11-01T00:00:00Z', count: 3 }, { id: 'f2', name: 'Family', created_at: '2026-11-02T00:00:00Z', count: 1 }]

function setup(over: Partial<Parameters<typeof CreationViewer>[0]> = {}) {
  const handlers = { onClose: vi.fn(), onStep: vi.fn(), onDownload: vi.fn(), onMove: vi.fn(), onDelete: vi.fn(), onShare: vi.fn(), onStopSharing: vi.fn() }
  render(<CreationViewer item={item} position={1} total={3} folders={folders} busy={false} {...handlers} {...over} />)
  return handlers
}

beforeEach(() => {
  vi.resetAllMocks()
  vi.mocked(signedUrls).mockResolvedValue(new Map([['c1.png', 'blob:full']]))
})

describe('CreationViewer (My gallery)', () => {
  it('shows the title, position, saved date and size', () => {
    setup()
    expect(screen.getByRole('heading', { name: 'Beach day' })).toBeInTheDocument()
    expect(screen.getByText('2 of 3')).toBeInTheDocument()
    expect(screen.getByText('2.5 MB')).toBeInTheDocument()
    expect(screen.getByText(/2026/)).toBeInTheDocument()
  })

  it('loads the full image and shows it in place of the thumbnail', async () => {
    setup({ thumbUrl: 'blob:thumb' })
    expect(await screen.findByRole('img', { name: 'Beach day' })).toHaveAttribute('src', 'blob:full')
  })

  it('runs Download, Share and Delete', async () => {
    const user = userEvent.setup()
    const h = setup()
    await user.click(screen.getByRole('button', { name: /Download/ }))
    await user.click(screen.getByRole('button', { name: /Share/ }))
    await user.click(screen.getByRole('button', { name: 'Delete image' }))
    expect(h.onDownload).toHaveBeenCalled()
    expect(h.onShare).toHaveBeenCalled()
    expect(h.onDelete).toHaveBeenCalled()
  })

  it('shows a shared photo as Shared, with its link panel, and lets you stop sharing', async () => {
    const h = setup({ share: { token: 'tok-9', creation_id: 'c1', folder_id: null } })
    expect(screen.getByRole('button', { name: /Shared/ })).toBeDisabled()
    expect(screen.getByRole('region', { name: 'Share image' })).toHaveTextContent('tok-9')
    await userEvent.setup().click(screen.getByRole('button', { name: 'Stop sharing' }))
    expect(h.onStopSharing).toHaveBeenCalledWith('tok-9')
  })

  it('disables the actions while something is in progress', () => {
    setup({ busy: true })
    expect(screen.getByRole('button', { name: /Download/ })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Delete image' })).toBeDisabled()
    expect(screen.getByLabelText('Folder')).toBeDisabled()
  })

  it('moves the photo to another folder or to Unfiled', async () => {
    const user = userEvent.setup()
    const h = setup()
    const select = screen.getByLabelText('Folder')
    expect(select).toHaveValue('f1')
    await user.selectOptions(select, 'f2')
    expect(h.onMove).toHaveBeenLastCalledWith('f2')
    await user.selectOptions(select, '')
    expect(h.onMove).toHaveBeenLastCalledWith(null)
  })

  it('steps with the buttons and disables them at either end', async () => {
    const user = userEvent.setup()
    const h = setup()
    await user.click(screen.getByRole('button', { name: 'Next image' }))
    await user.click(screen.getByRole('button', { name: 'Previous image' }))
    expect(h.onStep).toHaveBeenNthCalledWith(1, 1)
    expect(h.onStep).toHaveBeenNthCalledWith(2, -1)
  })

  it('disables Previous on the first photo and Next on the last', () => {
    setup({ position: 0, total: 1 })
    expect(screen.getByRole('button', { name: 'Previous image' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Next image' })).toBeDisabled()
  })

  it('steps with the arrow keys, but not while a form field has focus', async () => {
    const user = userEvent.setup()
    const h = setup()
    await user.keyboard('{ArrowRight}{ArrowLeft}')
    expect(h.onStep).toHaveBeenCalledTimes(2)
    screen.getByLabelText('Folder').focus()
    await user.keyboard('{ArrowRight}')
    expect(h.onStep).toHaveBeenCalledTimes(2)
  })

  it('closes with the Close button and with Escape', async () => {
    const h = setup()
    await userEvent.setup().click(screen.getByRole('button', { name: 'Close' }))
    fireEvent(screen.getByRole('dialog'), new Event('cancel', { cancelable: true }))
    expect(h.onClose).toHaveBeenCalledTimes(2)
  })
})
