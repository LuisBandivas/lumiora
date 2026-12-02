// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { EventFormDialog } from './EventFormDialog'

const base = { title: 'Edit event', confirmLabel: 'Save changes', busy: false, error: '', onClose: vi.fn() }

describe('EventFormDialog', () => {
  it('does not offer a welcome message when creating an event, and sends none', async () => {
    const onSubmit = vi.fn()
    const user = userEvent.setup()
    render(<EventFormDialog {...base} title="New event" confirmLabel="Create event" onSubmit={onSubmit} />)
    expect(screen.queryByLabelText('Welcome message for this event')).not.toBeInTheDocument()
    await user.type(screen.getByLabelText('Event name'), 'Gala')
    await user.click(screen.getByRole('button', { name: 'Create event' }))
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Gala', date: null, clientName: null })
  })

  it('shows the current welcome message when editing and sends changes trimmed', async () => {
    const onSubmit = vi.fn()
    const user = userEvent.setup()
    render(<EventFormDialog {...base} initial={{ name: 'Wedding', date: null, clientName: null, welcomeMessage: 'Congratulations' }} onSubmit={onSubmit} />)
    const message = screen.getByLabelText('Welcome message for this event')
    expect(message).toHaveValue('Congratulations')
    await user.clear(message)
    await user.type(message, '  Welcome Sam and Alex  ')
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Wedding', date: null, clientName: null, welcomeMessage: 'Welcome Sam and Alex' })
  })

  it('sends null when the message is emptied so the workspace message applies again', async () => {
    const onSubmit = vi.fn()
    const user = userEvent.setup()
    render(<EventFormDialog {...base} initial={{ name: 'Wedding', date: null, clientName: null, welcomeMessage: 'Congratulations' }} onSubmit={onSubmit} />)
    await user.clear(screen.getByLabelText('Welcome message for this event'))
    await user.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(onSubmit).toHaveBeenCalledWith({ name: 'Wedding', date: null, clientName: null, welcomeMessage: null })
  })

  it('explains that the message replaces the workspace message on this event\'s client link', () => {
    render(<EventFormDialog {...base} initial={{ name: 'Wedding', date: null, clientName: null, welcomeMessage: null }} onSubmit={vi.fn()} />)
    expect(screen.getByText(/replaces the workspace welcome message/i)).toBeInTheDocument()
  })
})
