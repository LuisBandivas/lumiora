import { createClient } from 'npm:@supabase/supabase-js@2'

// The "receptionist" for event photos (ADR 0003). People who are not members of a business workspace add photos to its
// event gallery only through here. The function checks the person's session and the event's rules, then writes with the
// service role. No Storage or table policy is opened to participants.
const url = Deno.env.get('SUPABASE_URL')!
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

// Deployment-level limits. An empty value counts as "not set", so a blank line in .env cannot switch a limit off.
const number = (name: string, fallback: number) => {
  const raw = Deno.env.get(name)?.trim()
  const parsed = raw ? Number(raw) : NaN
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback
}
const limits = {
  maxPhotosPerAccount: number('CONTRIBUTION_MAX_PHOTOS_PER_ACCOUNT', 10),
  maxPhotoBytes: number('CONTRIBUTION_MAX_PHOTO_BYTES', 26214400),
  maxThumbnailBytes: number('CONTRIBUTION_MAX_THUMBNAIL_BYTES', 2097152),
  accountRateSeconds: number('CONTRIBUTION_ACCOUNT_RATE_SECONDS', 5),
  linkRatePerMinute: number('CONTRIBUTION_LINK_RATE_PER_MINUTE', 60),
  eventCapCeiling: number('CONTRIBUTION_EVENT_CAP_CEILING', 500),
}
// Photos are stored and served as PNG only; the app produces PNG.
const allowedTypes = ['image/png']

const headers = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type',
  'Cache-Control': 'no-store',
}
const json = (body: unknown, status = 200, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(body), { status, headers: { ...headers, ...extra, 'Content-Type': 'application/json' } })
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]

async function isPng(file: File) {
  const head = new Uint8Array(await file.slice(0, pngSignature.length).arrayBuffer())
  return pngSignature.every((byte, index) => head[index] === byte)
}

/** The signed-in person, or null. The anon/publishable key is not a person, so it counts as signed out. */
async function currentUser(request: Request) {
  const match = /^Bearer\s+(.+)$/i.exec(request.headers.get('Authorization') ?? '')
  if (!match) return null
  const { data, error } = await db.auth.getUser(match[1])
  return error || !data.user ? null : data.user
}

// What each refusal from the database means for the caller.
const refusals: Record<string, { status: number; message: string }> = {
  P0002: { status: 404, message: 'This link is not valid' },
  ED001: { status: 403, message: 'Photo sharing is switched off for this event' },
  ED002: { status: 403, message: 'This link has expired' },
  ED003: { status: 403, message: 'This event is closed' },
  ED004: { status: 403, message: 'You cannot add photos to this event' },
  ED005: { status: 409, message: 'You have added the most photos allowed for this event' },
  ED006: { status: 409, message: 'This event has reached its photo limit' },
  ED007: { status: 429, message: 'Please wait a few seconds before adding another photo' },
  ED008: { status: 429, message: 'Many photos are arriving at once. Please try again in a minute.' },
  // The business workspace's own photo limit (a platform setting) is reached; to a participant that is the event being full.
  '53400': { status: 409, message: 'This event has reached its photo limit' },
  ED010: { status: 403, message: 'The host has not allowed deleting photos for this event' },
}
function refusal(error: { code?: string; message?: string }, context: string) {
  const known = error.code ? refusals[error.code] : undefined
  if (known) {
    const retry = known.status === 429 ? { 'Retry-After': error.code === 'ED007' ? String(limits.accountRateSeconds) : '60' } : {}
    return json({ error: known.message, code: error.code }, known.status, retry)
  }
  // The caller gets a generic message; the real cause goes to the function logs.
  console.error(`event-contribution: ${context} failed`, { code: error.code, message: error.message })
  return json({ error: 'Something went wrong. Please try again.' }, 500)
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers })
  const params = new URL(request.url).searchParams

  if (request.method === 'GET') return await handleGet(request, params)
  if (request.method === 'POST') return await handlePost(request)
  if (request.method === 'DELETE') return await handleDelete(request, params)
  return json({ error: 'Method not allowed' }, 405)
})

async function handleGet(request: Request, params: URLSearchParams) {
  const token = params.get('token')
  if (!token || !uuid.test(token)) return json({ error: 'Invalid link' }, 400)
  const user = await currentUser(request)

  const imageId = params.get('image')
  if (imageId) {
    if (!user) return json({ error: 'Sign in required' }, 401)
    if (!uuid.test(imageId)) return json({ error: 'Invalid image' }, 400)
    const { data: mine, error } = await db.rpc('contribution_my_photos', { p_token: token, p_user_id: user.id })
    if (error) return refusal(error, 'own photo listing')
    const item = (mine ?? []).find((entry: { id: string }) => entry.id === imageId)
    if (!item) return json({ error: 'Image is not available' }, 404)
    const { data, error: fileError } = await db.storage.from('gallery-private').download(params.get('size') === 'thumb' ? item.thumbnail_path : item.png_path)
    if (fileError || !data) return json({ error: 'Image unavailable' }, 404)
    return new Response(data, { headers: { ...headers, 'Content-Type': 'image/png', 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff' } })
  }

  const { data: info, error } = await db.rpc('contribution_info', { p_token: token, p_user_id: user?.id ?? null })
  if (error) return refusal(error, 'info')
  if (!info) return json({ error: 'This link is not valid' }, 404)

  // The database knows the event's own rules; the deployment limits are applied here so there is one place to read them.
  let state = info.state as string
  if (state === 'open' && user && info.my_count >= limits.maxPhotosPerAccount) state = 'account_limit'
  if ((state === 'open' || state === 'account_limit') && info.contributed_total >= Math.min(info.event_cap, limits.eventCapCeiling)) state = 'full'

  let photos: unknown[] = []
  if (user) {
    const { data: mine } = await db.rpc('contribution_my_photos', { p_token: token, p_user_id: user.id })
    photos = (mine ?? []).map(({ id, title, created_at, review_status }: Record<string, unknown>) => ({ id, title, created_at, review_status }))
  }
  return json({
    event_name: info.event_name,
    state,
    expires_at: info.expires_at,
    event_cap: Math.min(info.event_cap, limits.eventCapCeiling),
    contributed_total: info.contributed_total,
    my_count: info.my_count,
    visibility: info.visibility,
    participants_can_delete: info.participants_can_delete,
    approve_first: info.approve_first,
    view_token: info.view_token,
    signed_in: Boolean(user),
    mine: photos,
    limits: {
      max_photos_per_account: limits.maxPhotosPerAccount,
      max_photo_bytes: limits.maxPhotoBytes,
      allowed_types: allowedTypes,
      account_rate_seconds: limits.accountRateSeconds,
    },
  })
}

async function handlePost(request: Request) {
  const user = await currentUser(request)
  if (!user) return json({ error: 'Sign in to add photos' }, 401)

  // Refuse an oversized body before reading it. A missing length is refused too, so the limit cannot be skipped.
  const declared = Number(request.headers.get('Content-Length'))
  const ceiling = limits.maxPhotoBytes + limits.maxThumbnailBytes + 65536
  if (!Number.isFinite(declared) || declared <= 0) return json({ error: 'Length required' }, 411)
  if (declared > ceiling) return json({ error: 'That photo is too large', code: 'too_large' }, 413)

  let form: FormData
  try { form = await request.formData() } catch { return json({ error: 'Could not read the upload' }, 400) }
  const token = String(form.get('token') ?? '')
  const png = form.get('png')
  const thumbnail = form.get('thumbnail')
  if (!uuid.test(token)) return json({ error: 'Invalid link' }, 400)
  if (!(png instanceof File) || !(thumbnail instanceof File)) return json({ error: 'A photo and its preview are required' }, 400)
  if (png.size === 0 || png.size > limits.maxPhotoBytes) return json({ error: 'That photo is too large', code: 'too_large' }, 413)
  if (thumbnail.size === 0 || thumbnail.size > limits.maxThumbnailBytes) return json({ error: 'The preview is too large', code: 'too_large' }, 413)
  if (!(await isPng(png)) || !(await isPng(thumbnail))) return json({ error: 'Only PNG photos are accepted', code: 'type' }, 415)

  const { data: rows, error } = await db.rpc('add_contribution', {
    p_token: token,
    p_user_id: user.id,
    p_title: String(form.get('title') ?? ''),
    p_template_id: String(form.get('template_id') ?? ''),
    p_png_bytes: png.size,
    p_max_per_account: limits.maxPhotosPerAccount,
    p_cap_ceiling: limits.eventCapCeiling,
    p_account_rate_seconds: limits.accountRateSeconds,
    p_link_rate_per_minute: limits.linkRatePerMinute,
  })
  if (error) return refusal(error, 'add')
  const created = Array.isArray(rows) ? rows[0] : rows
  if (!created) return json({ error: 'Something went wrong. Please try again.' }, 500)

  // The row exists now; if either file cannot be stored, take the row and any stored file back so nothing is left half-done.
  const storage = db.storage.from('gallery-private')
  const [fullResult, thumbResult] = await Promise.all([
    storage.upload(created.png_path, png, { contentType: 'image/png', upsert: false }),
    storage.upload(created.thumbnail_path, thumbnail, { contentType: 'image/png', upsert: false }),
  ])
  if (fullResult.error || thumbResult.error) {
    console.error('event-contribution: storing files failed', { full: fullResult.error?.message, thumb: thumbResult.error?.message })
    await storage.remove([created.png_path, created.thumbnail_path])
    await db.rpc('abort_contribution', { p_creation_id: created.creation_id, p_user_id: user.id })
    return json({ error: 'Could not save the photo. Please try again.' }, 500)
  }
  return json({ id: created.creation_id, review_status: created.review_status }, 201)
}

async function handleDelete(request: Request, params: URLSearchParams) {
  const user = await currentUser(request)
  if (!user) return json({ error: 'Sign in required' }, 401)
  const token = params.get('token')
  const imageId = params.get('image')
  if (!token || !uuid.test(token) || !imageId || !uuid.test(imageId)) return json({ error: 'Invalid request' }, 400)
  const { data: rows, error } = await db.rpc('delete_own_contribution', { p_token: token, p_user_id: user.id, p_creation_id: imageId })
  if (error) return refusal(error, 'delete')
  const removed = Array.isArray(rows) ? rows[0] : rows
  if (removed) await db.storage.from('gallery-private').remove([removed.png_path, removed.thumbnail_path])
  return json({ deleted: true })
}
