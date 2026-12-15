import { createClient } from 'npm:@supabase/supabase-js@2'

const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Cache-Control': 'no-store' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } })

async function clearBucket(bucket: string, ownerId: string) {
  const storage = db.storage.from(bucket)
  while (true) {
    const { data, error } = await storage.list(ownerId, { limit: 1000 })
    if (error) throw error
    if (!data?.length) return
    const paths = data.map((item) => `${ownerId}/${item.name}`)
    const { error: removeError } = await storage.remove(paths)
    if (removeError) throw removeError
  }
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers })
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const token = request.headers.get('Authorization')?.replace(/^Bearer /i, '')
  if (!token) return json({ error: 'Sign in required' }, 401)
  const { data, error } = await db.auth.getUser(token)
  if (error || !data.user) return json({ error: 'Sign in required' }, 401)
  // Owners must hand over or delete their business workspaces first. Check before clearing any files,
  // so a refused deletion leaves the account exactly as it was.
  const { data: owned, error: ownedError } = await db.from('workspace_members')
    .select('workspace_id, workspaces!inner(kind)').eq('user_id', data.user.id).eq('role', 'owner').eq('workspaces.kind', 'business')
  if (ownedError) return json({ error: 'Account deletion could not start. Please try again.' }, 500)
  if (owned?.length) return json({ error: 'Transfer or delete your business workspaces before deleting your account.' }, 409)
  // Personal files live under the person's id (older photos) or their personal workspace id (newer photos).
  // Look the workspace up now: the database removes it as part of deleting the account.
  const { data: personal, error: personalError } = await db.from('workspaces').select('id').eq('created_by', data.user.id).eq('kind', 'personal').maybeSingle()
  if (personalError) return json({ error: 'Account deletion could not start. Please try again.' }, 500)
  try {
    // Duet frames the person started or completed are removed with their files, for both people.
    const { data: duets, error: duetError } = await db.from('duet_frames').select('id').or(`owner_id.eq.${data.user.id},partner_id.eq.${data.user.id}`)
    if (duetError) throw duetError
    if (duets?.length) {
      await db.storage.from('duet-private').remove(duets.flatMap((frame) => ['owner', 'partner', 'composite'].map((name) => `${frame.id}/${name}.png`)))
      const { error: duetDeleteError } = await db.from('duet_frames').delete().in('id', duets.map((frame) => frame.id))
      if (duetDeleteError) throw duetDeleteError
    }
    if (personal?.id) await clearBucket('gallery-private', personal.id)
    await clearBucket('gallery-private', data.user.id)
    await clearBucket('custom-assets', data.user.id)
    const { error: deleteError } = await db.auth.admin.deleteUser(data.user.id)
    if (deleteError) throw deleteError
    return json({ deleted: true })
  } catch (reason) {
    console.error('Account deletion failed', reason)
    return json({ error: 'Account deletion could not finish. Please try again.' }, 500)
  }
})
