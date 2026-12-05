import { supabase } from '../auth/supabaseClient'
import { makeThumbnail } from '../gallery/galleryApi'

// The guest side of the event-contribution function (ADR 0003). Everything a guest does goes through it; the browser
// never touches the event's tables or files directly.

export type ContributionState = 'open' | 'disabled' | 'expired' | 'archived' | 'blocked' | 'full' | 'account_limit'
export type ContributionVisibility = 'team' | 'own' | 'link'

export interface OwnPhoto { id: string; title: string; created_at: string; review_status: 'approved' | 'pending' }
export interface ContributionInfo {
  event_name: string
  state: ContributionState
  expires_at: string
  event_cap: number
  contributed_total: number
  my_count: number
  visibility: ContributionVisibility
  participants_can_delete: boolean
  approve_first: boolean
  view_token: string | null
  signed_in: boolean
  mine: OwnPhoto[]
  limits: { max_photos_per_account: number; max_photo_bytes: number; allowed_types: string[]; account_rate_seconds: number }
}

/** A refusal from the function. `code` is the specific reason (ED001 to ED010, too_large, type) when there is one. */
export class ContributionError extends Error {
  readonly status: number
  readonly code: string | undefined
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'ContributionError'
    this.status = status
    this.code = code
  }
}

const endpoint = () => `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/event-contribution`

async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {}
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (key) headers.apikey = key
  const session = supabase ? (await supabase.auth.getSession()).data.session : null
  if (session) headers.Authorization = `Bearer ${session.access_token}`
  return headers
}

async function failure(response: Response): Promise<ContributionError> {
  let body: { error?: string; code?: string } = {}
  try { body = await response.json() } catch { /* not JSON: use the generic message */ }
  return new ContributionError(body.error ?? 'Something went wrong. Please try again.', response.status, body.code)
}

/** Sends a request and turns a network failure into one plain error, so the photo on screen is never lost. */
async function send(url: string, init: RequestInit): Promise<Response> {
  try {
    return await fetch(url, { cache: 'no-store', ...init })
  } catch {
    throw new ContributionError('Could not reach Ephemora. Your photo is still here; check your connection and try again.', 0, 'network')
  }
}

export async function fetchContributionInfo(token: string, signal?: AbortSignal): Promise<ContributionInfo> {
  const response = await send(`${endpoint()}?token=${encodeURIComponent(token)}`, { headers: await authHeaders(), signal })
  if (!response.ok) throw await failure(response)
  return await response.json() as ContributionInfo
}

/** Adds one PNG to the event. The preview image is made here, on the device, from the photo itself. */
export async function uploadContribution(token: string, png: Blob, title: string, templateId: string): Promise<{ id: string; review_status: 'approved' | 'pending' }> {
  const thumbnail = await makeThumbnail(png)
  const form = new FormData()
  form.set('token', token)
  form.set('title', title.trim().slice(0, 80))
  form.set('template_id', templateId)
  form.set('png', png, 'photo.png')
  form.set('thumbnail', thumbnail, 'thumb.png')
  const response = await send(endpoint(), { method: 'POST', headers: await authHeaders(), body: form })
  if (!response.ok) throw await failure(response)
  return await response.json() as { id: string; review_status: 'approved' | 'pending' }
}

export async function deleteContribution(token: string, photoId: string): Promise<void> {
  const response = await send(`${endpoint()}?token=${encodeURIComponent(token)}&image=${encodeURIComponent(photoId)}`, { method: 'DELETE', headers: await authHeaders() })
  if (!response.ok) throw await failure(response)
}

/** One of the person's own photos as a blob (the request carries their session, so it cannot be a plain image address). */
export async function fetchOwnPhoto(token: string, photoId: string): Promise<Blob> {
  const response = await send(`${endpoint()}?token=${encodeURIComponent(token)}&image=${encodeURIComponent(photoId)}&size=thumb`, { headers: await authHeaders() })
  if (!response.ok) throw await failure(response)
  return await response.blob()
}
