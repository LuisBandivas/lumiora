import { describe, expect, it } from 'vitest'
import { functionErrorMessage, savePaths } from './galleryApi'

describe('savePaths', () => {
  it('keeps personal files under the person id, as before', () => {
    expect(savePaths('user-1', 'img', { kind: 'personal' })).toEqual({ png: 'user-1/img.png', thumbnail: 'user-1/img-thumb.png' })
  })

  it('puts event files under the workspace id', () => {
    expect(savePaths('user-1', 'img', { kind: 'event', workspaceId: 'ws-1', folderId: 'f-1' })).toEqual({ png: 'ws-1/img.png', thumbnail: 'ws-1/img-thumb.png' })
  })
})

describe('functionErrorMessage', () => {
  it('prefers the message the function wrote in its response body', async () => {
    const error = { message: 'Edge Function returned a non-2xx status code', context: { json: async () => ({ error: 'Transfer or delete your business workspaces before deleting your account.' }) } }
    expect(await functionErrorMessage(error)).toBe('Transfer or delete your business workspaces before deleting your account.')
  })

  it('falls back to the generic message when there is no readable body', async () => {
    expect(await functionErrorMessage({ message: 'generic' })).toBe('generic')
    expect(await functionErrorMessage({ message: 'generic', context: { json: async () => { throw new Error('not json') } } })).toBe('generic')
    expect(await functionErrorMessage({ message: 'generic', context: { json: async () => ({ error: 42 }) } })).toBe('generic')
  })
})
