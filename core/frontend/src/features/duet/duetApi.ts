import { supabase } from '../auth/supabaseClient'
import { defaultEdits, type EditSettings } from '../editor/useEditSettings'
import { makeThumbnail } from '../gallery/galleryApi'

// The browser side of the duet-frame function. Every call carries the person's session; the function refuses signed-out callers.

export type DuetRole = 'owner' | 'partner' | 'invitee'
export type DuetStatus = 'open' | 'completed'
export type DuetImage = 'owner' | 'partner' | 'composite'

/** The look a first person shares with their partner. Nothing else from their edits leaves the browser. */
export interface DuetLook { frameId: string | null; filterId: string | null; caption: string; captionFontId: string; rotated?: boolean; frameStyleId?: string }

export interface DuetInfo {
  token: string
  status: DuetStatus
  role: DuetRole
  template_id: string
  edits: Partial<DuetLook> | null
  created_at: string
  completed_at: string | null
  /** Whether the caller's copy of the finished frame is in their gallery. */
  in_gallery?: boolean
}
export interface DuetSummary { token: string; status: DuetStatus; role: 'owner' | 'partner'; created_at: string; completed_at: string | null }

/** A refusal from the function. `code` names the reason when there is one: taken, own, open_limit, total_limit, too_large, type, gallery_full, network. */
export class DuetError extends Error {
  readonly status: number
  readonly code: string | undefined
  constructor(message: string, status: number, code?: string) {
    super(message)
    this.name = 'DuetError'
    this.status = status
    this.code = code
  }
}

const endpoint = () => `${import.meta.env.VITE_SUPABASE_URL}/functions/v1/duet-frame`

async function authHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {}
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
  if (key) headers.apikey = key
  const session = supabase ? (await supabase.auth.getSession()).data.session : null
  if (session) headers.Authorization = `Bearer ${session.access_token}`
  return headers
}

async function send(query: string, init: RequestInit = {}): Promise<Response> {
  let response: Response
  try {
    response = await fetch(`${endpoint()}${query}`, { cache: 'no-store', ...init, headers: { ...(await authHeaders()), ...init.headers } })
  } catch {
    throw new DuetError('Could not reach Ephemora. Your photo is still here; check your connection and try again.', 0, 'network')
  }
  if (response.ok) return response
  let body: { error?: string; code?: string } = {}
  try { body = await response.json() } catch { /* not JSON: use the generic message */ }
  throw new DuetError(body.error ?? 'Something went wrong. Please try again.', response.status, body.code)
}

/** Picks out what is shared with the partner, so a frame never carries the first person's stickers or custom images. */
export const lookFromEdits = (edits: EditSettings): DuetLook => ({
  frameId: edits.frameId, filterId: edits.filterId, caption: edits.caption.slice(0, 30), captionFontId: edits.captionFontId,
  rotated: edits.rotated ?? false, frameStyleId: edits.frameStyleId ?? 'bare',
})

/** The look a frame arrives with, over the app's defaults. Unknown ids fall back to the template's own look. */
export const editsFromDuet = (info: Pick<DuetInfo, 'edits'>): EditSettings => ({
  ...defaultEdits,
  frameId: info.edits?.frameId ?? null,
  filterId: info.edits?.filterId ?? null,
  caption: (info.edits?.caption ?? '').slice(0, 30),
  captionFontId: info.edits?.captionFontId ?? 'default',
  rotated: info.edits?.rotated === true,
  frameStyleId: info.edits?.frameStyleId ?? 'bare',
})

export async function fetchDuet(token: string): Promise<DuetInfo> {
  return await (await send(`?token=${encodeURIComponent(token)}`)).json() as DuetInfo
}

export async function listMyDuets(): Promise<DuetSummary[]> {
  return ((await (await send('?mine=1')).json()) as { frames: DuetSummary[] }).frames
}

export async function fetchDuetImage(token: string, image: DuetImage): Promise<Blob> {
  return await (await send(`?token=${encodeURIComponent(token)}&image=${image}`)).blob()
}

/** Starts a frame with the first person's half. Returns the token that goes in the link. */
export async function createDuet(half: Blob, templateId: string, look: DuetLook): Promise<string> {
  const form = new FormData()
  form.set('action', 'create')
  form.set('template_id', templateId)
  form.set('edits', JSON.stringify(look))
  form.set('half', half, 'half.png')
  return ((await (await send('', { method: 'POST', body: form })).json()) as { token: string }).token
}

/**
 * Adds the second half and the finished frame, which the second person's browser has drawn. Ephemora also puts the
 * finished frame in both people's galleries; the frame's `in_gallery` then says whether the caller's copy was made.
 */
export async function completeDuet(token: string, half: Blob, composite: Blob): Promise<void> {
  const form = new FormData()
  form.set('action', 'complete')
  form.set('token', token)
  form.set('half', half, 'half.png')
  form.set('composite', composite, 'frame.png')
  form.set('thumbnail', await makeThumbnail(composite), 'thumb.png')
  await send('', { method: 'POST', body: form })
}

/** Puts a completed frame in the caller's gallery again, for example after their gallery was full when it was finished. */
export async function saveDuetToGallery(token: string, composite: Blob): Promise<void> {
  const form = new FormData()
  form.set('action', 'save')
  form.set('token', token)
  form.set('thumbnail', await makeThumbnail(composite), 'thumb.png')
  await send('', { method: 'POST', body: form })
}

export async function deleteDuet(token: string): Promise<void> {
  await send(`?token=${encodeURIComponent(token)}`, { method: 'DELETE' })
}

export const duetLink = (token: string, origin = window.location.origin) => `${origin}/duet/${token}`

export function duetErrorMessage(error: unknown): string {
  if (!(error instanceof DuetError)) return 'Something went wrong. Please try again.'
  if (error.status === 401) return 'Sign in to use duet frames.'
  return error.message
}
