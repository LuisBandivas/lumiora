// Phase 7 branding over the real API: logo upload rules, the share function's brand and logo route.
// LOCAL stack only. Prerequisite (from core/backend): npx supabase start, then npx supabase db reset. Run: npm test
// After editing an Edge Function on Windows, restart the runtime: docker restart supabase_edge_runtime_lumiora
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
const BRAND = 'workspace-branding'
const GALLERY = 'gallery-private'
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
  return { client, id: data.user.id, email }
}
const fn = (query = '') => fetch(`${URL}/functions/v1/shared-gallery${query}`, { headers: { apikey: KEY } })
const upload = (user, path, body, contentType) => user.client.storage.from(BRAND).upload(path, body, { contentType, upsert: true })

let owner, admin, operator, outsider, ws, eventId, folderId, folderToken, photoToken, personalToken
before(async () => {
  ;[owner, admin, operator, outsider] = await Promise.all(['owner', 'admin', 'operator', 'outsider'].map(newUser))
  await approveBusiness(owner)
  ws = (await owner.client.rpc('create_business_workspace', { p_name: 'Golden Hour Booths' })).data
  assert.ok(ws)
  for (const [user, role] of [[admin, 'admin'], [operator, 'operator']]) {
    const invite = await owner.client.rpc('invite_to_workspace', { p_workspace_id: ws, p_email: user.email, p_role: role })
    assert.ok(!(await user.client.rpc('accept_workspace_invitation', { p_token: invite.data })).error)
  }
  eventId = (await owner.client.rpc('create_event', { p_workspace_id: ws, p_name: 'Smith Wedding', p_event_date: null, p_client_name: null })).data
  folderId = (await owner.client.from('gallery_folders').select('id').eq('event_id', eventId).single()).data.id
  // One business photo, saved by the operator, so a single-photo link can be made.
  const id = crypto.randomUUID()
  const row = await operator.client.from('gallery_creations').insert({ id, owner_id: operator.id, folder_id: folderId, title: 'Cake', template_id: 'x', png_path: `${ws}/${id}.png`, thumbnail_path: `${ws}/${id}-t.png`, png_bytes: PNG.size })
  assert.ok(!row.error, row.error?.message)
  for (const path of [`${ws}/${id}.png`, `${ws}/${id}-t.png`]) assert.ok(!(await operator.client.storage.from(GALLERY).upload(path, PNG, { contentType: 'image/png' })).error)
  folderToken = (await owner.client.from('gallery_shares').insert({ owner_id: owner.id, folder_id: folderId }).select('token').single()).data.token
  photoToken = (await owner.client.from('gallery_shares').insert({ owner_id: owner.id, creation_id: id }).select('token').single()).data.token
  // A personal share, to prove personal shares carry no branding.
  const mine = await outsider.client.from('gallery_creations').insert({ id: crypto.randomUUID(), owner_id: outsider.id, title: 'Mine', template_id: 'x', png_path: `${outsider.id}/m.png`, thumbnail_path: `${outsider.id}/m-t.png`, png_bytes: 1 }).select('id').single()
  personalToken = (await outsider.client.from('gallery_shares').insert({ owner_id: outsider.id, creation_id: mine.data.id }).select('token').single()).data.token
})

test('a business share carries the workspace name and no styling until branding is set', async () => {
  const body = await (await fn(`?token=${folderToken}`)).json()
  assert.deepEqual(body.brand, { name: 'Golden Hour Booths', accent: null, welcome: null, hasLogo: false })
})

test('a personal share carries no brand and has no logo route', async () => {
  const body = await (await fn(`?token=${personalToken}`)).json()
  assert.equal(body.brand, null)
  assert.equal((await fn(`?token=${personalToken}&asset=logo`)).status, 404)
})

test('workspace branding appears on both the gallery link and the single-photo link', async () => {
  assert.ok(!(await owner.client.rpc('update_workspace_branding', { p_workspace_id: ws, p_accent: '#A26F65', p_welcome: 'Thanks for celebrating with us' })).error)
  for (const token of [folderToken, photoToken]) {
    const body = await (await fn(`?token=${token}`)).json()
    assert.deepEqual(body.brand, { name: 'Golden Hour Booths', accent: '#a26f65', welcome: 'Thanks for celebrating with us', hasLogo: false })
  }
})

test('the event message overrides the workspace message, and clearing it falls back', async () => {
  assert.ok(!(await admin.client.rpc('set_event_message', { p_event_id: eventId, p_message: 'Congratulations Sam and Alex' })).error)
  for (const token of [folderToken, photoToken]) assert.equal((await (await fn(`?token=${token}`)).json()).brand.welcome, 'Congratulations Sam and Alex')
  assert.ok(!(await admin.client.rpc('set_event_message', { p_event_id: eventId, p_message: '' })).error)
  assert.equal((await (await fn(`?token=${folderToken}`)).json()).brand.welcome, 'Thanks for celebrating with us')
})

test('the bucket refuses SVG, oversized files and any name but the fixed one', async () => {
  const svg = new Blob(['<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'], { type: 'image/svg+xml' })
  assert.ok((await upload(owner, `${ws}/logo`, svg, 'image/svg+xml')).error, 'SVG')
  assert.ok((await upload(owner, `${ws}/logo`, new Blob([new Uint8Array(1_100_000)], { type: 'image/png' }), 'image/png')).error, 'over 1 MB')
  assert.ok((await upload(owner, `${ws}/other.png`, PNG, 'image/png')).error, 'other name')
})

test('an operator and an outsider cannot upload a logo or change branding', async () => {
  for (const user of [operator, outsider]) {
    assert.ok((await upload(user, `${ws}/logo`, PNG, 'image/png')).error)
    assert.ok((await user.client.rpc('update_workspace_branding', { p_workspace_id: ws, p_accent: '#000000', p_welcome: null })).error)
    assert.ok((await user.client.rpc('set_workspace_logo', { p_workspace_id: ws, p_present: true })).error)
  }
})

test('the owner uploads a logo and the share link serves it without caching', async () => {
  assert.ok(!(await upload(owner, `${ws}/logo`, PNG, 'image/png')).error)
  assert.ok(!(await owner.client.rpc('set_workspace_logo', { p_workspace_id: ws, p_present: true })).error)
  assert.equal((await (await fn(`?token=${folderToken}`)).json()).brand.hasLogo, true)
  const logo = await fn(`?token=${photoToken}&asset=logo`)
  assert.equal(logo.status, 200)
  assert.equal(logo.headers.get('content-type'), 'image/png')
  assert.equal(logo.headers.get('cache-control'), 'no-store')
  assert.equal(logo.headers.get('x-content-type-options'), 'nosniff')
  assert.ok((await logo.arrayBuffer()).byteLength > 0)
})

test('the logo file is private to members: not served by Storage URLs, readable by the team only', async () => {
  assert.ok((await outsider.client.storage.from(BRAND).download(`${ws}/logo`)).error, 'an outsider cannot read it')
  assert.ok(!(await operator.client.storage.from(BRAND).download(`${ws}/logo`)).error, 'an operator can read it')
  const anon = await fetch(`${URL}/storage/v1/object/public/${BRAND}/${ws}/logo`, { headers: { apikey: KEY } })
  assert.notEqual(anon.status, 200, 'not public')
})

test('an operator cannot remove the logo; an admin can, and the share then serves none', async () => {
  assert.deepEqual((await operator.client.storage.from(BRAND).remove([`${ws}/logo`])).data ?? [], [])
  assert.equal((await fn(`?token=${folderToken}&asset=logo`)).status, 200, 'still there')
  assert.equal((await admin.client.storage.from(BRAND).remove([`${ws}/logo`])).data.length, 1)
  assert.ok(!(await admin.client.rpc('set_workspace_logo', { p_workspace_id: ws, p_present: false })).error)
  assert.equal((await fn(`?token=${folderToken}&asset=logo`)).status, 404)
  assert.equal((await (await fn(`?token=${folderToken}`)).json()).brand.hasLogo, false)
})

test('a stopped link serves neither the gallery nor the logo, and a bad token is refused', async () => {
  assert.ok(!(await upload(owner, `${ws}/logo`, PNG, 'image/png')).error)
  assert.ok(!(await owner.client.rpc('set_workspace_logo', { p_workspace_id: ws, p_present: true })).error)
  const extra = folderToken
  assert.equal((await fn(`?token=${extra}&asset=logo`)).status, 200)
  assert.ok(!(await owner.client.from('gallery_shares').delete().eq('token', extra)).error)
  assert.equal((await fn(`?token=${extra}&asset=logo`)).status, 404)
  assert.equal((await fn(`?token=${extra}`)).status, 404)
  assert.equal((await fn('?token=not-a-uuid&asset=logo')).status, 400)
  assert.equal((await fn(`?asset=logo`)).status, 400)
})
