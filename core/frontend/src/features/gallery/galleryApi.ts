import { supabase } from '../auth/supabaseClient'
import { expectSignOut } from '../auth/sessionEvents'
import { createSignedUrlCache } from './signedUrlCache'

export const MAX_SAVED_CREATIONS = 25
export const MAX_SAVED_PNG_BYTES = 25 * 1024 * 1024
const BUCKET = 'gallery-private'

export interface GalleryFolder { id: string; name: string; created_at: string }
export interface GalleryShare { token: string; creation_id: string | null; folder_id: string | null }
/**
 * Where a finished image is saved. The default, personal, is My gallery. A personal save names the person's personal
 * workspace when it is known, so the files go under it; without it the older per-person path is used.
 */
export type SaveDestination = { kind: 'personal'; workspaceId?: string } | { kind: 'event'; workspaceId: string; folderId: string }

export interface GalleryCreation {
  id: string
  /** The uploader. Business photos belong to the workspace; this only records who saved them. */
  owner_id?: string
  title: string
  template_id: string
  folder_id: string | null
  png_path: string
  thumbnail_path: string
  png_bytes: number
  created_at: string
  /** Event photos only: a guest's photo, and whether the host has approved it yet. Absent on photos from the personal gallery. */
  contributed?: boolean
  review_status?: 'approved' | 'pending'
}

function client() {
  if (!supabase) throw new Error('Online gallery is not configured.')
  return supabase
}

async function ownerId() {
  const { data, error } = await client().auth.getUser()
  if (error || !data.user) throw new Error('Sign in to save to your gallery.')
  return data.user.id
}

function assertOk(error: { message: string } | null) {
  if (error) throw new Error(error.message)
}

export const GALLERY_PAGE_SIZE = 24
const URL_TTL_SECONDS = 3600

export interface GalleryFolderSummary extends GalleryFolder { count: number }
export interface GalleryOverview { total: number; unfiled: number; folders: GalleryFolderSummary[] }
/** 'all', 'unfiled' or a folder id. */
export type GalleryScope = string
export interface GalleryCursor { created_at: string; id: string }
export interface GalleryQuery { scope: GalleryScope; search: string; cursor?: GalleryCursor | null }
export interface GalleryPage { items: GalleryCreation[]; next: GalleryCursor | null }

export async function getOverview(): Promise<GalleryOverview> {
  const { data, error } = await client().rpc('gallery_overview')
  assertOk(error)
  const overview = data as GalleryOverview | null
  return { total: overview?.total ?? 0, unfiled: overview?.unfiled ?? 0, folders: overview?.folders ?? [] }
}

/** Keyset-paginated listing; fetches one extra row to know whether another page exists. */
export async function listCreations({ scope, search, cursor }: GalleryQuery, signal?: AbortSignal): Promise<GalleryPage> {
  let request = client().rpc('gallery_page', {
    p_folder_id: scope === 'all' || scope === 'unfiled' ? null : scope,
    p_unfiled: scope === 'unfiled',
    p_search: search.trim() || null,
    p_before_at: cursor?.created_at ?? null,
    p_before_id: cursor?.id ?? null,
    p_limit: GALLERY_PAGE_SIZE + 1,
  })
  if (signal) request = request.abortSignal(signal)
  const { data, error } = await request
  assertOk(error)
  const rows = (data ?? []) as GalleryCreation[]
  const items = rows.slice(0, GALLERY_PAGE_SIZE)
  const last = items[items.length - 1]
  return { items, next: rows.length > GALLERY_PAGE_SIZE && last ? { created_at: last.created_at, id: last.id } : null }
}

/** Share links, scoped to one workspace when its id is known so My gallery never counts a business workspace's links. */
export async function listShares(workspaceId?: string | null) {
  const query = client().from('gallery_shares').select('token,creation_id,folder_id')
  const { data, error } = await (workspaceId ? query.eq('workspace_id', workspaceId) : query)
  assertOk(error)
  return (data ?? []) as GalleryShare[]
}

export async function shareTarget(creationId: string | null, folderId: string | null) {
  const owner = await ownerId()
  const { data, error } = await client().from('gallery_shares').insert({ owner_id: owner, creation_id: creationId, folder_id: folderId }).select('token,creation_id,folder_id').single()
  assertOk(error)
  if (!data) throw new Error('Could not create a share link.')
  return data as GalleryShare
}

export async function stopSharing(token: string) {
  const { error } = await client().from('gallery_shares').delete().eq('token', token)
  assertOk(error)
}

/** The message an Edge Function sent in its JSON body, or the library's generic message when there is none. */
export async function functionErrorMessage(error: { message: string; context?: unknown }): Promise<string> {
  const context = error.context as { json?: () => Promise<{ error?: unknown }> } | undefined
  try {
    const body = await context?.json?.()
    if (typeof body?.error === 'string' && body.error) return body.error
  } catch { /* the body was not JSON; use the generic message */ }
  return error.message
}

export async function deleteMyAccount() {
  const { error } = await client().functions.invoke('delete-account', { method: 'POST' })
  if (error) throw new Error(await functionErrorMessage(error))
  expectSignOut() // The person asked for this, so the app should not say "your session ended".
  await client().auth.signOut({ scope: 'local' })
}

export async function makeThumbnail(png: Blob) {
  const image = await createImageBitmap(png)
  try {
    const width = Math.min(image.width, 360)
    const canvas = document.createElement('canvas')
    canvas.width = width
    canvas.height = Math.max(1, Math.round(image.height * width / image.width))
    const context = canvas.getContext('2d')
    if (!context) throw new Error('Could not create a gallery thumbnail.')
    context.drawImage(image, 0, 0, canvas.width, canvas.height)
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Could not create a gallery thumbnail.')), 'image/png'))
  } finally { image.close() }
}

/**
 * Storage paths for a new image. Files always live under a workspace id when one is known (an event's workspace, or the
 * person's personal workspace); the older per-person path is the fallback, and older files there keep working.
 */
export function savePaths(ownerId: string, imageId: string, destination: SaveDestination) {
  const prefix = destination.workspaceId ?? ownerId
  return { png: `${prefix}/${imageId}.png`, thumbnail: `${prefix}/${imageId}-thumb.png` }
}

export async function saveCreation(png: Blob, title: string, templateId: string, destination: SaveDestination = { kind: 'personal' }) {
  const owner = await ownerId()
  if (png.type !== 'image/png') throw new Error('Only PNG creations can be saved.')
  if (png.size > MAX_SAVED_PNG_BYTES) throw new Error('This PNG is larger than the 25 MB gallery limit. Download it instead.')
  // The personal limit counts personal images only; an event's limit is enforced by the database.
  if (destination.kind === 'personal' && (await getOverview()).total >= MAX_SAVED_CREATIONS) throw new Error('Your gallery has reached its 25-creation limit.')
  const id = crypto.randomUUID()
  const { png: pngPath, thumbnail: thumbnailPath } = savePaths(owner, id, destination)
  const thumbnail = await makeThumbnail(png)
  const storage = client().storage.from(BUCKET)
  const uploaded: string[] = []
  try {
    const { error: rowError } = await client().from('gallery_creations').insert({
      id, owner_id: owner, title: title.trim().slice(0, 80), template_id: templateId, png_path: pngPath, thumbnail_path: thumbnailPath, png_bytes: png.size,
      ...(destination.kind === 'event' ? { folder_id: destination.folderId } : {}),
    })
    assertOk(rowError)
    assertOk((await storage.upload(pngPath, png, { contentType: 'image/png', upsert: false })).error)
    uploaded.push(pngPath)
    assertOk((await storage.upload(thumbnailPath, thumbnail, { contentType: 'image/png', upsert: false })).error)
    uploaded.push(thumbnailPath)
    return id
  } catch (error) {
    if (uploaded.length) await storage.remove(uploaded)
    await client().from('gallery_creations').delete().eq('id', id)
    throw error
  }
}

export async function createFolder(name: string) {
  const owner = await ownerId()
  const { data, error } = await client().from('gallery_folders').insert({ owner_id: owner, name: name.trim() }).select('id,name,created_at').single()
  assertOk(error)
  if (!data) throw new Error('Could not create the folder.')
  return { ...(data as GalleryFolder), count: 0 } as GalleryFolderSummary
}

export async function renameFolder(id: string, name: string) {
  const { error } = await client().from('gallery_folders').update({ name: name.trim() }).eq('id', id)
  assertOk(error)
}

export async function deleteFolder(id: string) {
  const { error } = await client().from('gallery_folders').delete().eq('id', id)
  assertOk(error)
}

export async function moveCreation(id: string, folderId: string | null) {
  const { error } = await client().from('gallery_creations').update({ folder_id: folderId }).eq('id', id)
  assertOk(error)
}

export async function deleteCreation(item: GalleryCreation) {
  // Row first: a failure leaves the image intact instead of a listed item with missing files.
  const { error } = await client().from('gallery_creations').delete().eq('id', item.id)
  assertOk(error)
  urlCache.forget([item.png_path, item.thumbnail_path])
  await client().storage.from(BUCKET).remove([item.png_path, item.thumbnail_path])
}

export async function downloadCreation(item: GalleryCreation) {
  const { data, error } = await client().storage.from(BUCKET).download(item.png_path)
  assertOk(error)
  if (!data) throw new Error('The image could not be downloaded.')
  return data
}

const urlCache = createSignedUrlCache(async (paths) => {
  const { data, error } = await client().storage.from(BUCKET).createSignedUrls(paths, URL_TTL_SECONDS)
  assertOk(error)
  const signed = new Map<string, string>()
  for (const entry of data ?? []) if (entry.path && entry.signedUrl) signed.set(entry.path, entry.signedUrl)
  return signed
}, URL_TTL_SECONDS * 1000)

/** Signed URLs for many storage paths using one request; cached until close to expiry. */
export const signedUrls = (paths: string[]) => urlCache.resolve(paths)
export const cachedUrl = (path: string) => urlCache.peek(path)
