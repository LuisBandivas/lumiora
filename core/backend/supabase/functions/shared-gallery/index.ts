import { createClient } from 'npm:@supabase/supabase-js@2'

const url = Deno.env.get('SUPABASE_URL')!
const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
const db = createClient(url, key)
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'GET, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Cache-Control': 'no-store' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } })
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers })
  if (request.method !== 'GET') return json({ error: 'Method not allowed' }, 405)
  const params = new URL(request.url).searchParams
  const token = params.get('token')
  if (!token || !uuid.test(token)) return json({ error: 'Invalid link' }, 400)

  const { data: share, error } = await db.from('gallery_shares').select('workspace_id,creation_id,folder_id').eq('token', token).maybeSingle()
  if (error) return json({ error: 'Could not open this link' }, 500)
  if (!share) return json({ error: 'This link is no longer available' }, 404)

  // Scoped by workspace, not uploader: a business gallery holds photos from several people.
  let query = db.from('gallery_creations').select('id,title,created_at,png_path,thumbnail_path').eq('workspace_id', share.workspace_id)
  query = share.creation_id ? query.eq('id', share.creation_id) : query.eq('folder_id', share.folder_id)
  const { data: items, error: itemsError } = await query.order('created_at', { ascending: false })
  if (itemsError) return json({ error: 'Could not load shared images' }, 500)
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
  if (share.folder_id) {
    const { data: folder } = await db.from('gallery_folders').select('name').eq('id', share.folder_id).eq('workspace_id', share.workspace_id).maybeSingle()
    if (!folder) return json({ error: 'This link is no longer available' }, 404)
    title = folder.name
  }
  return json({ title, kind: share.folder_id ? 'folder' : 'image', images: (items ?? []).map(({ id, title, created_at }) => ({ id, title, created_at })) })
})
