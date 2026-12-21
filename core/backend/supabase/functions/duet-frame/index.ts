import { createClient } from 'npm:@supabase/supabase-js@2'

// The "receptionist" for duet frames. Two signed-in people fill one half each of a two-slot frame. The function checks the
// caller's session and the frame's rules, then reads and writes with the service role; nothing is opened to browser roles.
//   GET  ?token=<t>                         frame info for the caller (role: owner | partner | invitee)
//   GET  ?token=<t>&image=owner|partner|composite   a PNG, only to the people allowed to see it
//   GET  ?mine=1                            the caller's own frames
//   POST multipart action=create            owner: half (png), template_id, edits (json)  -> { token }
//   POST multipart action=complete          invitee: token, half (png), composite (png), thumbnail (png)
//                                           the finished frame is also copied into both people's galleries
//   POST multipart action=save              owner or partner: token, thumbnail (png); copies a completed frame into
//                                           the caller's gallery again (for example after it was full)
//   DELETE ?token=<t>                       owner cancels the frame and its files
const url = Deno.env.get('SUPABASE_URL')!
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const db = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })

const limits = { maxHalfBytes: 8388608, maxCompositeBytes: 26214400, maxThumbnailBytes: 2097152, maxEditsBytes: 2048, maxOpenFrames: 5, maxFrames: 50 }
// Frames are only made from templates built for two people, by id, with the title their gallery copies get. Keep in
// step with the `duet` templates in the app's catalog.
const duetTemplates: Record<string, string> = {
  'duet-frame': 'Duet frame',
  'duet-stack': 'Stacked duet',
  'duet-instant': 'Instant duet',
  'duet-postcard': 'Postcard duet',
  'duet-noir': 'Noir duet',
  'duet-golden': 'Golden hour duet',
}

const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, POST, DELETE, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Cache-Control': 'no-store' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } })
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]
const bucket = () => db.storage.from('duet-private')
const paths = (id: string) => ({ owner: `${id}/owner.png`, partner: `${id}/partner.png`, composite: `${id}/composite.png` })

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

const fail = (context: string, error: { code?: string; message?: string }) => {
  // The caller gets a generic message; the real cause goes to the function logs.
  console.error(`duet-frame: ${context} failed`, { code: error.code, message: error.message })
  return json({ error: 'Something went wrong. Please try again.' }, 500)
}

/** Edits are shared with the partner, so only the look is kept, each value a short string. */
function cleanEdits(raw: string) {
  if (raw.length > limits.maxEditsBytes) return null
  try {
    const parsed = JSON.parse(raw) as Record<string, unknown>
    const text = (value: unknown, max: number) => (typeof value === 'string' ? value.slice(0, max) : null)
    return {
      frameId: text(parsed.frameId, 40), filterId: text(parsed.filterId, 40), caption: text(parsed.caption, 30) ?? '', captionFontId: text(parsed.captionFontId, 40) ?? 'default',
      rotated: parsed.rotated === true, frameStyleId: text(parsed.frameStyleId, 40) ?? 'bare',
    }
  } catch { return null }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers })
  const user = await currentUser(request)
  // Duet frames are for signed-in people only, every call.
  if (!user) return json({ error: 'Sign in to use duet frames' }, 401)
  const params = new URL(request.url).searchParams
  if (request.method === 'GET') return await handleGet(user.id, params)
  if (request.method === 'POST') return await handlePost(user.id, request)
  if (request.method === 'DELETE') return await handleDelete(user.id, params)
  return json({ error: 'Method not allowed' }, 405)
})

type Frame = {
  id: string; token: string; owner_id: string; partner_id: string | null; template_id: string; edits: unknown; status: 'open' | 'completed'
  created_at: string; completed_at: string | null; owner_creation_id: string | null; partner_creation_id: string | null
}
const role = (frame: Frame, userId: string) => (frame.owner_id === userId ? 'owner' : frame.partner_id === userId ? 'partner' : 'invitee')
type CopyColumn = 'owner_creation_id' | 'partner_creation_id'

async function handleGet(userId: string, params: URLSearchParams) {
  if (params.get('mine') === '1') {
    const { data, error } = await db.from('duet_frames').select('token,status,template_id,owner_id,created_at,completed_at')
      .or(`owner_id.eq.${userId},partner_id.eq.${userId}`).order('created_at', { ascending: false }).limit(limits.maxFrames)
    if (error) return fail('listing', error)
    return json({ frames: (data ?? []).map((row) => ({ token: row.token, status: row.status, role: row.owner_id === userId ? 'owner' : 'partner', created_at: row.created_at, completed_at: row.completed_at })) })
  }
  const token = params.get('token')
  if (!token || !uuid.test(token)) return json({ error: 'Invalid link' }, 400)
  const { data: frame, error } = await db.from('duet_frames').select('*').eq('token', token).maybeSingle<Frame>()
  if (error) return fail('lookup', error)
  if (!frame) return json({ error: 'This frame is no longer available' }, 404)
  const who = role(frame, userId)

  const image = params.get('image')
  if (image) {
    if (image !== 'owner' && image !== 'partner' && image !== 'composite') return json({ error: 'Invalid image' }, 400)
    // An invitee may see the first person's half (it is what they are completing) while the frame is open. Nothing else.
    const allowed = who !== 'invitee' ? image !== 'partner' || frame.status === 'completed' : frame.status === 'open' && image === 'owner'
    if (!allowed) return json({ error: 'Image is not available' }, 404)
    const { data, error: fileError } = await bucket().download(paths(frame.id)[image])
    if (fileError || !data) return json({ error: 'Image unavailable' }, 404)
    return new Response(data, { headers: { ...headers, 'Content-Type': 'image/png', 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff' } })
  }
  // A completed frame belongs to its two people; anyone else holding the link finds it taken.
  if (frame.status === 'completed' && who === 'invitee') return json({ error: 'This frame has already been completed' , code: 'taken' }, 409)
  const inGallery = who === 'owner' ? frame.owner_creation_id !== null : who === 'partner' ? frame.partner_creation_id !== null : false
  return json({ token: frame.token, status: frame.status, role: who, template_id: frame.template_id, edits: frame.edits, created_at: frame.created_at, completed_at: frame.completed_at, in_gallery: inGallery })
}

async function handlePost(userId: string, request: Request) {
  const declared = Number(request.headers.get('Content-Length'))
  if (!Number.isFinite(declared) || declared <= 0) return json({ error: 'Length required' }, 411)
  if (declared > limits.maxHalfBytes + limits.maxCompositeBytes + limits.maxThumbnailBytes + 65536) return json({ error: 'That photo is too large', code: 'too_large' }, 413)
  let form: FormData
  try { form = await request.formData() } catch { return json({ error: 'Could not read the upload' }, 400) }
  const action = String(form.get('action') ?? '')
  if (action === 'save') return await save(userId, form)
  const half = form.get('half')
  if (!(half instanceof File) || half.size === 0 || half.size > limits.maxHalfBytes) return json({ error: 'That photo is too large', code: 'too_large' }, 413)
  if (!(await isPng(half))) return json({ error: 'Only PNG photos are accepted', code: 'type' }, 415)
  return action === 'create' ? await create(userId, form, half) : action === 'complete' ? await complete(userId, form, half) : json({ error: 'Unknown action' }, 400)
}

/** The gallery preview the browser drew, when it sent a valid one. */
async function thumbnailFrom(form: FormData) {
  const thumbnail = form.get('thumbnail')
  if (!(thumbnail instanceof File) || thumbnail.size === 0 || thumbnail.size > limits.maxThumbnailBytes) return null
  return (await isPng(thumbnail)) ? thumbnail : null
}

/**
 * Copies a finished frame into one person's personal gallery, under their personal workspace as the app saves it, and
 * records the copy on the frame. 'full' when their gallery has no room; the frame itself is unaffected either way.
 */
async function copyToGallery(frame: Frame, userId: string, column: CopyColumn, composite: Blob, thumbnail: Blob): Promise<'saved' | 'full' | 'failed'> {
  const { data: workspace, error: workspaceError } = await db.from('workspaces').select('id').eq('created_by', userId).eq('kind', 'personal').maybeSingle()
  if (workspaceError || !workspace) {
    console.error('duet-frame: gallery copy failed: no personal workspace', { message: workspaceError?.message })
    return 'failed'
  }
  const id = crypto.randomUUID()
  const files = { png: `${workspace.id}/${id}.png`, thumbnail: `${workspace.id}/${id}-thumb.png` }
  const { error: rowError } = await db.from('gallery_creations').insert({
    id, owner_id: userId, title: duetTemplates[frame.template_id] ?? 'Duet frame', template_id: frame.template_id,
    png_path: files.png, thumbnail_path: files.thumbnail, png_bytes: composite.size,
  })
  if (rowError) {
    if (rowError.message?.includes('limit')) return 'full'
    console.error('duet-frame: gallery copy failed', { code: rowError.code, message: rowError.message })
    return 'failed'
  }
  const storage = db.storage.from('gallery-private')
  const takeBack = async () => {
    await storage.remove([files.png, files.thumbnail])
    await db.from('gallery_creations').delete().eq('id', id)
  }
  const [pngResult, thumbResult] = await Promise.all([
    storage.upload(files.png, composite, { contentType: 'image/png', upsert: false }),
    storage.upload(files.thumbnail, thumbnail, { contentType: 'image/png', upsert: false }),
  ])
  if (pngResult.error || thumbResult.error) {
    console.error('duet-frame: storing gallery copy failed', { png: pngResult.error?.message, thumb: thumbResult.error?.message })
    await takeBack()
    return 'failed'
  }
  // Only one copy per person: if another request linked one meanwhile, this one is not needed.
  const { data: linked, error: linkError } = await db.from('duet_frames').update({ [column]: id }).eq('id', frame.id).is(column, null).select('id')
  if (linkError || !linked?.length) {
    if (linkError) console.error('duet-frame: linking gallery copy failed', { code: linkError.code, message: linkError.message })
    await takeBack()
    return linkError ? 'failed' : 'saved'
  }
  return 'saved'
}

const galleryRefusal = (result: 'full' | 'failed') => result === 'full'
  ? json({ error: 'Your gallery is full (25 creations). Remove one, then save this frame again.', code: 'gallery_full' }, 409)
  : json({ error: 'Could not save this frame to your gallery. Please try again.' }, 500)

async function save(userId: string, form: FormData) {
  const token = String(form.get('token') ?? '')
  if (!uuid.test(token)) return json({ error: 'Invalid link' }, 400)
  const thumbnail = await thumbnailFrom(form)
  if (!thumbnail) return json({ error: 'A preview of the frame is required', code: 'type' }, 400)
  const { data: frame, error } = await db.from('duet_frames').select('*').eq('token', token).maybeSingle<Frame>()
  if (error) return fail('lookup', error)
  const who = frame ? role(frame, userId) : 'invitee'
  if (!frame || who === 'invitee') return json({ error: 'This frame is no longer available' }, 404)
  if (frame.status !== 'completed') return json({ error: 'This frame is not complete yet' }, 409)
  const column: CopyColumn = who === 'owner' ? 'owner_creation_id' : 'partner_creation_id'
  if (frame[column]) return json({ in_gallery: true })
  const { data: composite, error: fileError } = await bucket().download(paths(frame.id).composite)
  if (fileError || !composite) return json({ error: 'Image unavailable' }, 404)
  const result = await copyToGallery(frame, userId, column, composite, thumbnail)
  return result === 'saved' ? json({ in_gallery: true }, 201) : galleryRefusal(result)
}

async function create(userId: string, form: FormData, half: File) {
  const templateId = String(form.get('template_id') ?? '')
  if (!Object.hasOwn(duetTemplates, templateId)) return json({ error: 'That frame cannot be shared as a duet' }, 400)
  const edits = cleanEdits(String(form.get('edits') ?? '{}'))
  if (!edits) return json({ error: 'The frame look could not be read' }, 400)
  const { count: openCount, error: countError } = await db.from('duet_frames').select('id', { count: 'exact', head: true }).eq('owner_id', userId).eq('status', 'open')
  if (countError) return fail('open count', countError)
  if ((openCount ?? 0) >= limits.maxOpenFrames) return json({ error: `You have ${limits.maxOpenFrames} frames waiting for a partner. Cancel one or wait for it to be completed.`, code: 'open_limit' }, 409)
  const { count: totalCount, error: totalError } = await db.from('duet_frames').select('id', { count: 'exact', head: true }).eq('owner_id', userId)
  if (totalError) return fail('total count', totalError)
  if ((totalCount ?? 0) >= limits.maxFrames) return json({ error: 'You have reached the most duet frames allowed. Remove an old one first.', code: 'total_limit' }, 409)

  const { data: frame, error } = await db.from('duet_frames').insert({ owner_id: userId, template_id: templateId, edits }).select('id,token').single()
  if (error || !frame) return fail('create', error ?? {})
  const { error: uploadError } = await bucket().upload(paths(frame.id).owner, half, { contentType: 'image/png', upsert: false })
  if (uploadError) {
    await db.from('duet_frames').delete().eq('id', frame.id)
    return fail('storing half', uploadError)
  }
  return json({ token: frame.token }, 201)
}

async function complete(userId: string, form: FormData, half: File) {
  const token = String(form.get('token') ?? '')
  const composite = form.get('composite')
  if (!uuid.test(token)) return json({ error: 'Invalid link' }, 400)
  if (!(composite instanceof File) || composite.size === 0 || composite.size > limits.maxCompositeBytes) return json({ error: 'The finished frame is too large', code: 'too_large' }, 413)
  if (!(await isPng(composite))) return json({ error: 'Only PNG photos are accepted', code: 'type' }, 415)
  const { data: frame, error } = await db.from('duet_frames').select('*').eq('token', token).maybeSingle<Frame>()
  if (error) return fail('lookup', error)
  if (!frame) return json({ error: 'This frame is no longer available' }, 404)
  if (frame.owner_id === userId) return json({ error: 'This is your own frame. Send the link to your special someone so they can add their photo.', code: 'own' }, 403)
  if (frame.status !== 'open') return json({ error: 'This frame has already been completed', code: 'taken' }, 409)

  const where = paths(frame.id)
  const storage = bucket()
  const [halfResult, compositeResult] = await Promise.all([
    storage.upload(where.partner, half, { contentType: 'image/png', upsert: true }),
    storage.upload(where.composite, composite, { contentType: 'image/png', upsert: true }),
  ])
  if (halfResult.error || compositeResult.error) {
    await storage.remove([where.partner, where.composite])
    return fail('storing files', halfResult.error ?? compositeResult.error ?? {})
  }
  // The claim is one conditional update, so two people opening the same link cannot both complete it.
  const { data: claimed, error: claimError } = await db.from('duet_frames')
    .update({ status: 'completed', partner_id: userId, completed_at: new Date().toISOString() })
    .eq('id', frame.id).eq('status', 'open').is('partner_id', null).select('id')
  if (claimError || !claimed?.length) {
    // Lost the race, or the frame was cancelled meanwhile. Files uploaded for someone else's frame must not linger.
    const { data: current } = await db.from('duet_frames').select('partner_id').eq('id', frame.id).maybeSingle()
    if (!current || current.partner_id !== userId) await storage.remove([where.partner, where.composite])
    return claimError ? fail('claim', claimError) : json({ error: 'This frame has already been completed', code: 'taken' }, 409)
  }
  // The finished frame goes into both galleries. The frame is complete whatever happens here; a person whose copy could
  // not be made (a full gallery, say) can save it again from the frame. An older app sends no preview, so no copies.
  const thumbnail = await thumbnailFrom(form)
  if (!thumbnail) return json({ completed: true, in_gallery: false })
  const [, mine] = await Promise.all([
    copyToGallery(frame, frame.owner_id, 'owner_creation_id', composite, thumbnail),
    copyToGallery(frame, userId, 'partner_creation_id', composite, thumbnail),
  ])
  return json({ completed: true, in_gallery: mine === 'saved' })
}

async function handleDelete(userId: string, params: URLSearchParams) {
  const token = params.get('token')
  if (!token || !uuid.test(token)) return json({ error: 'Invalid link' }, 400)
  const { data: frame, error } = await db.from('duet_frames').select('id,owner_id,partner_id').eq('token', token).maybeSingle()
  if (error) return fail('lookup', error)
  if (!frame || (frame.owner_id !== userId && frame.partner_id !== userId)) return json({ error: 'This frame is no longer available' }, 404)
  // Either person can remove a finished frame, which removes it for both; only the owner can cancel an open one (a partner never has one).
  const { error: deleteError } = await db.from('duet_frames').delete().eq('id', frame.id)
  if (deleteError) return fail('delete', deleteError)
  const where = paths(frame.id)
  await bucket().remove([where.owner, where.partner, where.composite])
  return json({ deleted: true })
}
