import { createClient } from 'npm:@supabase/supabase-js@2'

const url = Deno.env.get('SUPABASE_URL')!
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const db = createClient(url, key)
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Cache-Control': 'no-store' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } })
// Hosts that are Ephemora's own: local development, Vercel deployments (custom domains may not use these), and any extras.
const extraAppHosts = (Deno.env.get('APP_HOSTS') ?? '').split(',').map((entry) => entry.trim().toLowerCase()).filter(Boolean)
const isAppHost = (host: string) => host === 'localhost' || host === '127.0.0.1' || host.endsWith('.vercel.app') || extraAppHosts.includes(host)
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers })
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405)
  const params = new URL(request.url).searchParams
  const token = params.get('token')
  if (!token || !uuid.test(token)) return json({ error: 'Invalid link' }, 400)

  const { data: share, error } = await db.from('gallery_shares').select('workspace_id,creation_id,folder_id').eq('token', token).maybeSingle()
  if (error) {
    // The caller only gets a generic message; the real cause goes to the function logs (Dashboard, Edge Functions, Logs).
    console.error('shared-gallery: share lookup failed', { code: error.code, message: error.message, details: error.details, hint: error.hint })
    return json({ error: 'Could not open this link' }, 500)
  }
  if (!share) return json({ error: 'This link is no longer available' }, 404)

  // A page served from a custom domain sends its host. That host must be a verified domain of this link's own workspace,
  // so one business's domain never shows another business's gallery. Ephemora's own hosts (and a direct call with no
  // host) work for any valid token, as before. The token remains the only capability; the host never widens access.
  const host = params.get('host')?.trim().toLowerCase()
  if (host && !isAppHost(host)) {
    const { data: domain } = await db.from('workspace_domains').select('workspace_id').eq('host', host).eq('status', 'verified').maybeSingle()
    if (!domain || domain.workspace_id !== share.workspace_id) return json({ error: 'This link is no longer available' }, 404)
  }

  // Branding exists only for business workspaces; a personal share keeps the Ephemora look.
  const { data: workspace } = await db.from('workspaces').select('name,kind').eq('id', share.workspace_id).maybeSingle()
  const isBusiness = workspace?.kind === 'business'
  const { data: settings } = isBusiness ? await db.from('workspace_settings').select('accent,welcome,logo_path').eq('workspace_id', share.workspace_id).maybeSingle() : { data: null }

  if (params.get('asset') === 'logo') {
    const logoTypes = ['image/png', 'image/jpeg', 'image/webp']
    if (!isBusiness || !settings?.logo_path) return json({ error: 'No logo' }, 404)
    const { data: logo, error: logoError } = await db.storage.from('workspace-branding').download(settings.logo_path)
    if (logoError || !logo || !logoTypes.includes(logo.type)) return json({ error: 'No logo' }, 404)
    return new Response(logo, { headers: { ...headers, 'Content-Type': logo.type, 'Content-Disposition': 'inline', 'X-Content-Type-Options': 'nosniff' } })
  }

  // Scoped by workspace, not uploader: a business gallery holds photos from several people.
  let query = db.from('gallery_creations').select('id,title,created_at,png_path,thumbnail_path,folder_id').eq('workspace_id', share.workspace_id).eq('review_status', 'approved')
  query =share.creation_id ? query.eq('id', share.creation_id) : query.eq('folder_id', share.folder_id)
  const { data: items, error: itemsError } = await query.order('created_at', { ascending: false })
  if (itemsError) {
    console.error('shared-gallery: image listing failed', { code: itemsError.code, message: itemsError.message })
    return json({ error: 'Could not load shared images' }, 500)
  }
  const imageId = params.get('image')
  if (imageId) {
    const item = items?.find((entry) => entry.id === imageId)
    if (!item) return json({ error: 'Image is not in this share' }, 404)
    const path = params.get('size') === 'thumb' ? item.thumbnail_path : item.png_path
    const { data, error: fileError } = await db.storage.from('gallery-private').download(path)
    if (fileError || !data) return json({ error: 'Image unavailable' }, 404)
    return new Response(data, { headers: { ...headers, 'Content-Type': 'image/png', 'Content-Disposition': 'inline' } })
  }
  let title = 'Shared image'
  let eventId: string | null = null
  if (share.folder_id) {
    const { data: folder } = await db.from('gallery_folders').select('name,event_id').eq('id', share.folder_id).eq('workspace_id', share.workspace_id).maybeSingle()
    if (!folder) return json({ error: 'This link is no longer available' }, 404)
    title = folder.name
    eventId = folder.event_id
  } else if (items?.[0]?.folder_id) {
    const { data: folder } = await db.from('gallery_folders').select('event_id').eq('id', items[0].folder_id).eq('workspace_id', share.workspace_id).maybeSingle()
    eventId = folder?.event_id ?? null
  }
  // Event message first, then the workspace default.
  let eventMessage: string | null = null
  if (isBusiness && eventId) {
    const { data: event } = await db.from('events').select('welcome_message').eq('id', eventId).eq('workspace_id', share.workspace_id).maybeSingle()
    eventMessage = event?.welcome_message ?? null
  }
  const brand = isBusiness ? { name: workspace.name, accent: settings?.accent ?? null, welcome: eventMessage ?? settings?.welcome ?? null, hasLogo: Boolean(settings?.logo_path) } : null
  return json({ title, kind: share.folder_id ? 'folder' : 'image', brand, images: (items ?? []).map(({ id, title, created_at }) => ({ id, title, created_at })) })
})
