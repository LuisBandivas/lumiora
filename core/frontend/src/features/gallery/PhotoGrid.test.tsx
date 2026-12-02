// @vitest-environment jsdom
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { PhotoGrid } from './PhotoGrid'
import type { GalleryCreation } from './galleryApi'

const photo = (id: string, title: string): GalleryCreation => ({
  id, title, template_id: 't', folder_id: null, png_path: `${id}.png`, thumbnail_path: `${id}-t.png`, png_bytes: 1, created_at: '2026-12-01T00:00:00Z',
})

describe('PhotoGrid', () => {
  it('shows one tile per photo, labelled so each can be opened', () => {
    render(<PhotoGrid items={[photo('a', 'First'), photo('b', 'Second')]} urlFor={() => 'blob:x'} onOpen={vi.fn()} />)
    expect(screen.getAllByRole('listitem')).toHaveLength(2)
    expect(screen.getByRole('button', { name: 'Open First' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Open Second' })).toBeInTheDocument()
  })

  it('opens the photo that was chosen, by mouse or keyboard', async () => {
    const onOpen = vi.fn()
    const user = userEvent.setup()
    render(<PhotoGrid items={[photo('a', 'First'), photo('b', 'Second')]} urlFor={() => undefined} onOpen={onOpen} />)
    await user.click(screen.getByRole('button', { name: 'Open First' }))
    screen.getByRole('button', { name: 'Open Second' }).focus()
    await user.keyboard('{Enter}')
    expect(onOpen).toHaveBeenNthCalledWith(1, expect.objectContaining({ id: 'a' }))
    expect(onOpen).toHaveBeenNthCalledWith(2, expect.objectContaining({ id: 'b' }))
  })

  it('shows a placeholder until a thumbnail address is known, and the image after', () => {
    const { rerender, container } = render(<PhotoGrid items={[photo('a', 'First')]} urlFor={() => undefined} onOpen={vi.fn()} />)
    expect(container.querySelector('img')).toBeNull()
    expect(container.querySelector('.gallery-skeleton')).not.toBeNull()
    rerender(<PhotoGrid items={[photo('a', 'First')]} urlFor={() => 'blob:ready'} onOpen={vi.fn()} />)
    expect(container.querySelector('img')).toHaveAttribute('src', 'blob:ready')
  })

  it('marks only the photos that are shared', () => {
    render(<PhotoGrid items={[photo('a', 'First'), photo('b', 'Second')]} urlFor={() => 'blob:x'} onOpen={vi.fn()} isShared={(item) => item.id === 'a'} />)
    expect(within(screen.getByRole('button', { name: 'Open First' })).getByLabelText('Shared')).toBeInTheDocument()
    expect(within(screen.getByRole('button', { name: 'Open Second' })).queryByLabelText('Shared')).not.toBeInTheDocument()
  })

  it('renders nothing but an empty list when there are no photos', () => {
    render(<PhotoGrid items={[]} urlFor={() => undefined} onOpen={vi.fn()} />)
    expect(screen.queryAllByRole('listitem')).toHaveLength(0)
  })
})
