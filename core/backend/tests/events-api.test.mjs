// Business events end to end over the real API (PostgREST, Storage, Edge Functions). LOCAL stack only.
// Prerequisite (from core/backend): npx supabase start, then npx supabase db reset. Run: npm test
import test, { before } from 'node:test'
import assert from 'node:assert/strict'
import { execSync } from 'node:child_process'
import { createClient } from '@supabase/supabase-js'

function localEnv() {
  const out = execSync('npx supabase status -o env', { encoding: 'utf8', shell: true, stdio: ['ignore', 'pipe', 'ignore'] })
  const env = {}
  for (const line of out.split(/\r?\n/)) {
    const match = line.match(/^([A-Z_]+)="?([^"]*)"?$/)
    if (match) env[match[1]] = match[2]
  }
  return env
}
const env = localEnv()
assert.match(env.API_URL ?? '', /^http:\/\/(127\.0\.0\.1|localhost)/, 'Refusing to run against a non-local Supabase URL')
const URL = env.API_URL
const KEY = env.PUBLISHABLE_KEY || env.ANON_KEY
const BUCKET = 'gallery-private'
const PNG = new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))], { type: 'image/png' })

// Creating a business workspace needs approval (ADR 0004). An administrator does this in the dashboard; tests use the service role.
const service = createClient(URL, env.SERVICE_ROLE_KEY, { auth: { persistSession: false } })
async function approveBusiness(user) {
  const { error } = await service.from('business_access').insert({ user_id: user.id })
  assert.ok(!error, `approval failed: ${error?.message}`)
}

async function newUser(tag) {
  const client = createClient(URL, KEY, { auth: { persistSession: false } })
  const email = `${tag}-${crypto.randomUUID()}@example.test`
  const { data, error } = await client.auth.signUp({ email, password: 'Test-pass-123!' })
  assert.ok(!error && data.session, `sign-up failed: ${error?.message}`)
  return { client, id: data.user.id, email, token: data.session.access_token }
}
const fn = (name, query = '', init = {}) => fetch(`${URL}/functions/v1/${name}${query}`, { ...init, headers: { apikey: KEY, ...(init.headers ?? {}) } })

/** Saves a photo the way the app will: row first, then the two files. Returns the id and paths. */
async function savePhoto(user, workspaceId, folderId, title) {
  const id = crypto.randomUUID()
  const png = `${workspaceId}/${id}.png`
  const thumb = `${workspaceId}/${id}-t.png`
  const row = await user.client.from('gallery_creations').insert({ id, owner_id: user.id, folder_id: folderId, title, template_id: 'x', png_path: png, thumbnail_path: thumb, png_bytes: PNG.size })
  const files = []
  if (!row.error) {
    files.push(await user.client.storage.from(BUCKET).upload(png, PNG, { contentType: 'image/png' }))
    files.push(await user.client.storage.from(BUCKET).upload(thumb, PNG, { contentType: 'image/png' }))
  }
  return { id, png, thumb, rowError: row.error, fileErrors: files.map((f) => f.error).filter(Boolean) }
}

let owner, admin, operator, viewer, outsider, ws, eventId, folderId, archivedFolderId
const photos = {}

before(async () => {
  ;[owner, admin, operator, viewer, outsider] = await Promise.all(['owner', 'admin', 'operator', 'viewer', 'outsider'].map(newUser))
  await approveBusiness(owner)
  ws = (await owner.client.rpc('create_business_workspace', { p_name: 'Studio' })).data
  assert.ok(ws)
  for (const [user, role] of [[admin, 'admin'], [operator, 'operator'], [viewer, 'viewer']]) {
    const invite = await owner.client.rpc('invite_to_workspace', { p_workspace_id: ws, p_email: user.email, p_role: role })
    assert.ok(!invite.error, invite.error?.message)
    assert.ok(!(await user.client.rpc('accept_workspace_invitation', { p_token: invite.data })).error)
  }
  eventId = (await owner.client.rpc('create_event', { p_workspace_id: ws, p_name: 'Smith Wedding', p_event_date: '2026-12-12', p_client_name: 'Smith family' })).data
  assert.ok(eventId)
  folderId = (await owner.client.from('gallery_folders').select('id').eq('event_id', eventId).single()).data.id
  const archived = (await owner.client.rpc('create_event', { p_workspace_id: ws, p_name: 'Old Event', p_event_date: null, p_client_name: null })).data
  archivedFolderId = (await owner.client.from('gallery_folders').select('id').eq('event_id', archived).single()).data.id
  assert.ok(!(await owner.client.rpc('set_event_status', { p_event_id: archived, p_status: 'archived' })).error)
})

test('an operator saves a photo (row and both files) into an active event', async () => {
  photos.op = await savePhoto(operator, ws, folderId, 'Operator photo')
  assert.equal(photos.op.rowError, null)
  assert.deepEqual(photos.op.fileErrors, [])
})

test('an admin saves a photo too; a viewer and an outsider cannot', async () => {
  photos.admin = await savePhoto(admin, ws, folderId, 'Admin photo')
  assert.equal(photos.admin.rowError, null)
  assert.deepEqual(photos.admin.fileErrors, [])
  assert.ok((await savePhoto(viewer, ws, folderId, 'Viewer photo')).rowError, 'viewer is rejected')
  assert.ok((await savePhoto(outsider, ws, folderId, 'Outsider photo')).rowError, 'outsider is rejected')
})

test('an archived event accepts no new photos', async () => {
  assert.ok((await savePhoto(operator, ws, archivedFolderId, 'Late')).rowError)
})

test('a file cannot be uploaded without its own photo row, or into another member\'s path', async () => {
  const stray = `${ws}/${crypto.randomUUID()}.png`
  assert.ok((await operator.client.storage.from(BUCKET).upload(stray, PNG, { contentType: 'image/png' })).error, 'no row, no upload')
  const forged = await operator.client.storage.from(BUCKET).upload(photos.admin.png.replace('.png', '-x.png'), PNG, { contentType: 'image/png' })
  assert.ok(forged.error)
})

test('members read the event gallery and sign its files; outsiders see nothing', async () => {
  for (const user of [owner, admin, operator, viewer]) {
    const page = await user.client.rpc('event_gallery_page', { p_event_id: eventId })
    assert.ok(!page.error, page.error?.message)
    assert.equal(page.data.length, 2)
    assert.ok((await user.client.storage.from(BUCKET).createSignedUrl(photos.op.png, 60)).data?.signedUrl)
  }
  assert.deepEqual((await outsider.client.rpc('event_gallery_page', { p_event_id: eventId })).data, [])
  assert.ok(!(await outsider.client.storage.from(BUCKET).createSignedUrl(photos.op.png, 60)).data?.signedUrl)
  assert.ok((await outsider.client.storage.from(BUCKET).download(photos.op.png)).error)
})

test('business photos never appear in My gallery', async () => {
  const mine = await operator.client.rpc('gallery_page')
  assert.deepEqual(mine.data, [])
  assert.equal((await operator.client.rpc('gallery_overview')).data.total, 0)
})

test('only owners and admins can share an event; the client sees the name and photos only', async () => {
  const denied = await operator.client.from('gallery_shares').insert({ owner_id: operator.id, folder_id: folderId })
  assert.ok(denied.error, 'operator cannot create a share')
  const made = await admin.client.from('gallery_shares').insert({ owner_id: admin.id, folder_id: folderId }).select('token').single()
  assert.ok(!made.error, made.error?.message)
  const token = made.data.token

  const meta = await fn('shared-gallery', `?token=${token}`)
  assert.equal(meta.status, 200)
  assert.equal(meta.headers.get('cache-control'), 'no-store')
  const body = await meta.json()
  assert.equal(body.title, 'Smith Wedding')
  assert.equal(body.images.length, 2)
  const text = JSON.stringify(body)
  assert.ok(!text.includes('Smith family') && !text.includes('2026-12-12'), 'client name and date stay internal')

  const image = await fn('shared-gallery', `?token=${token}&image=${photos.op.id}`)
  assert.equal(image.status, 200)
  assert.equal(image.headers.get('cache-control'), 'no-store')
  assert.equal((await fn('shared-gallery', `?token=${token}&image=${crypto.randomUUID()}`)).status, 404)

  assert.ok(!(await admin.client.from('gallery_shares').delete().eq('token', token)).error)
  assert.equal((await fn('shared-gallery', `?token=${token}`)).status, 404, 'a revoked link stops working at once')
})

test('archiving an event keeps its share link working until revoked', async () => {
  const made = await admin.client.from('gallery_shares').insert({ owner_id: admin.id, folder_id: archivedFolderId }).select('token').single()
  assert.equal((await fn('shared-gallery', `?token=${made.data.token}`)).status, 200)
  await admin.client.from('gallery_shares').delete().eq('token', made.data.token)
})

test('an operator removes only their own photos and files', async () => {
  const other = await operator.client.from('gallery_creations').delete().eq('id', photos.admin.id).select()
  assert.deepEqual(other.data, [], 'cannot delete the admin\'s row')
  const removed = await operator.client.storage.from(BUCKET).remove([photos.admin.png])
  assert.deepEqual(removed.data ?? [], [], 'cannot delete the admin\'s file')
  assert.ok(!(await admin.client.storage.from(BUCKET).download(photos.admin.png)).error, 'the admin\'s file survives')

  assert.equal((await operator.client.from('gallery_creations').delete().eq('id', photos.op.id).select()).data.length, 1)
  assert.equal((await operator.client.storage.from(BUCKET).remove([photos.op.png, photos.op.thumb])).data.length, 2)
})

test('an event or workspace that still holds photos cannot be deleted', async () => {
  assert.equal((await owner.client.rpc('delete_event', { p_event_id: eventId })).error?.code, '55006')
  assert.equal((await owner.client.rpc('delete_business_workspace', { p_workspace_id: ws })).error?.code, '55006')
})

test('a business owner cannot delete their account, and nothing is cleared', async () => {
  const response = await fn('delete-account', '', { method: 'POST', headers: { Authorization: `Bearer ${owner.token}` } })
  assert.equal(response.status, 409)
  assert.match((await response.json()).error, /business workspaces/)
  assert.ok((await owner.client.from('workspaces').select('id').eq('id', ws)).data.length === 1, 'the workspace is intact')
})

test('a removed operator loses access to the workspace files', async () => {
  const another = await savePhoto(operator, ws, folderId, 'Before removal')
  assert.equal(another.rowError, null)
  assert.ok(!(await admin.client.rpc('remove_workspace_member', { p_workspace_id: ws, p_user_id: operator.id })).error)
  assert.ok((await operator.client.storage.from(BUCKET).download(another.png)).error, 'cannot read')
  assert.deepEqual((await operator.client.from('gallery_creations').delete().eq('id', another.id).select()).data, [], 'cannot delete')
  assert.deepEqual((await operator.client.storage.from(BUCKET).remove([another.png])).data ?? [], [], 'cannot remove the file')
})
