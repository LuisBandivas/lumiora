// Integration tests for the Edge Functions and Storage policies, run against the LOCAL Supabase stack.
// Prerequisite (from core/backend): npx supabase start   (use `npx supabase db reset` for a clean schema)
// Run: npm test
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
const URL = env.API_URL
assert.match(URL ?? '', /^http:\/\/(127\.0\.0\.1|localhost)/, 'Refusing to run against a non-local Supabase URL')
const KEY = env.PUBLISHABLE_KEY || env.ANON_KEY
const SERVICE = env.SERVICE_ROLE_KEY
const BUCKET = 'gallery-private'
const PNG = new Blob([Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))], { type: 'image/png' })

async function newUser(tag) {
  const client = createClient(URL, KEY, { auth: { persistSession: false } })
  const { data, error } = await client.auth.signUp({ email: `${tag}-${crypto.randomUUID()}@example.test`, password: 'Test-pass-123!' })
  assert.ok(!error && data.session, `sign-up failed: ${error?.message}`)
  return { client, id: data.user.id, token: data.session.access_token }
}

const fn = (name, query = '', init = {}) => fetch(`${URL}/functions/v1/${name}${query}`, { ...init, headers: { apikey: KEY, ...(init.headers ?? {}) } })

let a, b, creationId, pngPath, shareToken
before(async () => {
  a = await newUser('a')
  b = await newUser('b')
  creationId = crypto.randomUUID()
  pngPath = `${a.id}/${creationId}.png`
  const thumb = `${a.id}/${creationId}-thumb.png`
  const row = await a.client.from('gallery_creations').insert({ id: creationId, owner_id: a.id, title: 'A', template_id: 'x', png_path: pngPath, thumbnail_path: thumb, png_bytes: PNG.size })
  assert.ok(!row.error, row.error?.message)
  assert.ok(!(await a.client.storage.from(BUCKET).upload(pngPath, PNG, { contentType: 'image/png' })).error)
  assert.ok(!(await a.client.storage.from(BUCKET).upload(thumb, PNG, { contentType: 'image/png' })).error)
  const share = await a.client.from('gallery_shares').insert({ owner_id: a.id, creation_id: creationId }).select().single()
  shareToken = share.data.token
})

test('storage: another user cannot download, sign, upload into, or remove an owner object', async () => {
  const store = b.client.storage.from(BUCKET)
  assert.ok((await store.download(pngPath)).error, 'download should fail')
  assert.ok(!(await store.createSignedUrl(pngPath, 60)).data?.signedUrl, 'signing should fail')
  assert.ok((await store.upload(`${a.id}/evil.png`, PNG, { contentType: 'image/png' })).error, 'upload into foreign prefix should fail')
  assert.equal(((await store.remove([pngPath])).data ?? []).length, 0)
  assert.ok(!(await a.client.storage.from(BUCKET).download(pngPath)).error, 'owner object must survive')
})

test('storage: the owner can still sign their own object', async () => {
  assert.ok((await a.client.storage.from(BUCKET).createSignedUrl(pngPath, 60)).data?.signedUrl)
})

test('shared-gallery: metadata is no-store and lists only the shared image', async () => {
  const response = await fn('shared-gallery', `?token=${shareToken}`)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  const body = await response.json()
  assert.equal(body.images.length, 1)
  assert.equal(body.images[0].id, creationId)
})

test('shared-gallery: image bytes are no-store and are PNG', async () => {
  const response = await fn('shared-gallery', `?token=${shareToken}&image=${creationId}`)
  assert.equal(response.status, 200)
  assert.equal(response.headers.get('cache-control'), 'no-store')
  assert.equal(response.headers.get('content-type'), 'image/png')
})

test('shared-gallery: thumbnail variant works', async () => {
  const response = await fn('shared-gallery', `?token=${shareToken}&image=${creationId}&size=thumb`)
  assert.equal(response.status, 200)
})

test('shared-gallery: rejects malformed, unknown and out-of-scope requests', async () => {
  assert.equal((await fn('shared-gallery', '?token=nope')).status, 400)
  assert.equal((await fn('shared-gallery')).status, 400)
  assert.equal((await fn('shared-gallery', `?token=${crypto.randomUUID()}`)).status, 404)
  assert.equal((await fn('shared-gallery', `?token=${shareToken}&image=${crypto.randomUUID()}`)).status, 404)
  assert.equal((await fn('shared-gallery', `?token=${shareToken}`, { method: 'POST' })).status, 405)
})

test('shared-gallery: a token never exposes another creation of the same owner', async () => {
  const otherId = crypto.randomUUID()
  const inserted = await a.client.from('gallery_creations').insert({ id: otherId, owner_id: a.id, title: 'private', template_id: 'x', png_path: `${a.id}/${otherId}.png`, thumbnail_path: `${a.id}/${otherId}-t.png`, png_bytes: 1 })
  assert.ok(!inserted.error)
  assert.equal((await fn('shared-gallery', `?token=${shareToken}&image=${otherId}`)).status, 404)
})

test('shared-gallery: a revoked token returns 404 immediately', async () => {
  const id = crypto.randomUUID()
  await a.client.from('gallery_creations').insert({ id, owner_id: a.id, title: 'tmp', template_id: 'x', png_path: `${a.id}/${id}.png`, thumbnail_path: `${a.id}/${id}-t.png`, png_bytes: 1 })
  const share = (await a.client.from('gallery_shares').insert({ owner_id: a.id, creation_id: id }).select().single()).data
  assert.equal((await fn('shared-gallery', `?token=${share.token}`)).status, 200)
  assert.ok(!(await a.client.from('gallery_shares').delete().eq('token', share.token)).error)
  assert.equal((await fn('shared-gallery', `?token=${share.token}`)).status, 404)
})

test('delete-account: requires a valid token', async () => {
  assert.equal((await fn('delete-account', '', { method: 'POST' })).status, 401)
  assert.equal((await fn('delete-account', '', { method: 'POST', headers: { Authorization: 'Bearer not-a-token' } })).status, 401)
  assert.equal((await fn('delete-account', '', { method: 'GET' })).status, 405)
})

test('delete-account: removes the caller’s rows and Storage objects but not another user’s', async () => {
  const victim = await newUser('victim')
  const id = crypto.randomUUID()
  const path = `${victim.id}/${id}.png`
  await victim.client.from('gallery_creations').insert({ id, owner_id: victim.id, title: 'v', template_id: 'x', png_path: path, thumbnail_path: `${victim.id}/${id}-t.png`, png_bytes: PNG.size })
  await victim.client.storage.from(BUCKET).upload(path, PNG, { contentType: 'image/png' })

  const response = await fn('delete-account', '', { method: 'POST', headers: { Authorization: `Bearer ${victim.token}` } })
  assert.equal(response.status, 200)

  const service = { apikey: SERVICE, Authorization: `Bearer ${SERVICE}` }
  const rows = await (await fetch(`${URL}/rest/v1/gallery_creations?owner_id=eq.${victim.id}&select=id`, { headers: service })).json()
  assert.deepEqual(rows, [])
  const objects = await (await fetch(`${URL}/storage/v1/object/list/${BUCKET}`, { method: 'POST', headers: { ...service, 'content-type': 'application/json' }, body: JSON.stringify({ prefix: victim.id, limit: 100 }) })).json()
  assert.deepEqual(objects, [])
  assert.ok(!(await a.client.storage.from(BUCKET).download(pngPath)).error, 'other users keep their files')
})
