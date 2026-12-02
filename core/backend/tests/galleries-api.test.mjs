// Personal galleries after the Phase 6 rule unification, over the real API (PostgREST, Storage, Edge Functions).
// LOCAL stack only. Prerequisite (from core/backend): npx supabase start, then npx supabase db reset. Run: npm test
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
const SERVICE = env.SERVICE_ROLE_KEY
const BUCKET = 'gallery-private'
const PNG = new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))], { type: 'image/png' })

async function newUser(tag) {
  const client = createClient(URL, KEY, { auth: { persistSession: false } })
  const email = `${tag}-${crypto.randomUUID()}@example.test`
  const { data, error } = await client.auth.signUp({ email, password: 'Test-pass-123!' })
  assert.ok(!error && data.session, `sign-up failed: ${error?.message}`)
  const member = await client.from('workspace_members').select('workspace_id').eq('user_id', data.user.id).single()
  return { client, id: data.user.id, email, token: data.session.access_token, personalWs: member.data.workspace_id }
}
const fn = (name, query = '', init = {}) => fetch(`${URL}/functions/v1/${name}${query}`, { ...init, headers: { apikey: KEY, ...(init.headers ?? {}) } })
const service = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` }
const listPrefix = async (prefix) => (await (await fetch(`${URL}/storage/v1/object/list/${BUCKET}`, { method: 'POST', headers: { ...service, 'content-type': 'application/json' }, body: JSON.stringify({ prefix, limit: 100 }) })).json())

/** Saves a personal photo the way the app now does: row first, then both files, under the given prefix. */
async function savePersonal(user, prefix, title, folderId = null) {
  const id = crypto.randomUUID()
  const png = `${prefix}/${id}.png`, thumb = `${prefix}/${id}-t.png`
  const row = await user.client.from('gallery_creations').insert({ id, owner_id: user.id, title, template_id: 'x', png_path: png, thumbnail_path: thumb, png_bytes: PNG.size, ...(folderId ? { folder_id: folderId } : {}) })
  const errors = []
  if (row.error) errors.push(row.error)
  else for (const path of [png, thumb]) { const up = await user.client.storage.from(BUCKET).upload(path, PNG, { contentType: 'image/png' }); if (up.error) errors.push(up.error) }
  return { id, png, thumb, errors }
}

let p, q
before(async () => { p = await newUser('p'); q = await newUser('q') })

test('a personal photo can be saved under the personal workspace id and read back', async () => {
  const saved = await savePersonal(p, p.personalWs, 'Workspace path')
  assert.deepEqual(saved.errors, [])
  assert.ok((await p.client.storage.from(BUCKET).createSignedUrl(saved.png, 60)).data?.signedUrl)
  const page = await p.client.rpc('gallery_page')
  assert.ok(page.data.some((row) => row.id === saved.id))
})

test('a legacy user-id path still works for new saves and reads', async () => {
  const saved = await savePersonal(p, p.id, 'Legacy path')
  assert.deepEqual(saved.errors, [])
  assert.ok((await p.client.storage.from(BUCKET).createSignedUrl(saved.png, 60)).data?.signedUrl)
})

test('another person cannot read, sign, upload into or remove files in a personal workspace', async () => {
  const saved = await savePersonal(p, p.personalWs, 'Private')
  assert.ok((await q.client.storage.from(BUCKET).download(saved.png)).error)
  assert.ok(!(await q.client.storage.from(BUCKET).createSignedUrl(saved.png, 60)).data?.signedUrl)
  assert.ok((await q.client.storage.from(BUCKET).upload(`${p.personalWs}/intruder.png`, PNG, { contentType: 'image/png' })).error)
  assert.deepEqual((await q.client.storage.from(BUCKET).remove([saved.png])).data ?? [], [])
  assert.ok(!(await p.client.storage.from(BUCKET).download(saved.png)).error, 'the owner still has the file')
})

test('moving a photo between personal folders still works', async () => {
  const folder = await p.client.from('gallery_folders').insert({ owner_id: p.id, name: 'Trips' }).select('id').single()
  assert.ok(!folder.error, folder.error?.message)
  const saved = await savePersonal(p, p.personalWs, 'Movable')
  const moved = await p.client.from('gallery_creations').update({ folder_id: folder.data.id }).eq('id', saved.id).select('folder_id')
  assert.equal(moved.data[0].folder_id, folder.data.id)
  const overview = (await p.client.rpc('gallery_overview')).data
  assert.ok(overview.folders.some((entry) => entry.id === folder.data.id && entry.count === 1))
})

test('a personal photo under the workspace prefix can be shared, served and revoked', async () => {
  const saved = await savePersonal(p, p.personalWs, 'Shared one')
  const share = await p.client.from('gallery_shares').insert({ owner_id: p.id, creation_id: saved.id }).select('token').single()
  assert.ok(!share.error, share.error?.message)
  const meta = await fn('shared-gallery', `?token=${share.data.token}`)
  assert.equal(meta.status, 200)
  assert.equal((await meta.json()).images.length, 1)
  const image = await fn('shared-gallery', `?token=${share.data.token}&image=${saved.id}`)
  assert.equal(image.status, 200)
  assert.equal(image.headers.get('cache-control'), 'no-store')
  assert.equal((await q.client.from('gallery_shares').delete().eq('token', share.data.token).select()).data.length, 0, 'someone else cannot revoke it')
  assert.ok(!(await p.client.from('gallery_shares').delete().eq('token', share.data.token)).error)
  assert.equal((await fn('shared-gallery', `?token=${share.data.token}`)).status, 404)
})

test('a person deletes their own photo row and files', async () => {
  const saved = await savePersonal(p, p.personalWs, 'Disposable')
  assert.equal((await p.client.from('gallery_creations').delete().eq('id', saved.id).select()).data.length, 1)
  assert.equal((await p.client.storage.from(BUCKET).remove([saved.png, saved.thumb])).data.length, 2)
})

test('deleting an account clears files under both the personal workspace id and the user id', async () => {
  const victim = await newUser('victim')
  const newStyle = await savePersonal(victim, victim.personalWs, 'New style')
  const legacy = await savePersonal(victim, victim.id, 'Legacy')
  assert.deepEqual([...newStyle.errors, ...legacy.errors], [])
  assert.ok((await listPrefix(victim.personalWs)).length >= 2)
  assert.ok((await listPrefix(victim.id)).length >= 2)

  const response = await fn('delete-account', '', { method: 'POST', headers: { Authorization: `Bearer ${victim.token}` } })
  assert.equal(response.status, 200)
  assert.deepEqual(await listPrefix(victim.personalWs), [])
  assert.deepEqual(await listPrefix(victim.id), [])
  assert.ok(!(await p.client.storage.from(BUCKET).download((await savePersonal(p, p.personalWs, 'Still here')).png)).error, 'other people keep their files')
})
