// Event contributions end to end (ADR 0003): the event-contribution Edge Function, Storage and the shared view link. LOCAL stack only.
// Prerequisite (from core/backend): supabase/.env with CONTRIBUTION_MAX_PHOTOS_PER_ACCOUNT=3, CONTRIBUTION_ACCOUNT_RATE_SECONDS=1,
// CONTRIBUTION_MAX_PHOTO_BYTES=300000 (see README), then npx supabase start and db reset. Run: npm test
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
const PNG_BYTES = Uint8Array.from(atob('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg=='), (c) => c.charCodeAt(0))
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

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
const auth = (user) => ({ Authorization: `Bearer ${user.token}` })

/** The app's upload: a PNG and its preview as multipart. Overrides let a test send something wrong on purpose. */
function upload(user, token, overrides = {}) {
  const form = new FormData()
  form.set('token', token)
  form.set('title', overrides.title ?? 'Me at the party')
  form.set('template_id', 'tpl-1')
  if (overrides.png !== null) form.set('png', overrides.png ?? new Blob([PNG_BYTES], { type: 'image/png' }), 'photo.png')
  if (overrides.thumbnail !== null) form.set('thumbnail', overrides.thumbnail ?? new Blob([PNG_BYTES], { type: 'image/png' }), 'thumb.png')
  return fn('event-contribution', '', { method: 'POST', headers: user ? auth(user) : {}, body: form })
}
const info = async (token, user) => (await fn('event-contribution', `?token=${token}`, { headers: user ? auth(user) : {} }))
let owner, admin, operator, ws, eventId, folderId, token
const people = {}

async function configure(settings) {
  const { data, error } = await owner.client.rpc('set_event_contributions', {
    p_event_id: eventId,
    p_enabled: settings.enabled ?? true,
    p_event_cap: settings.cap ?? null,
    p_expires_at: settings.expires ?? null,
    p_participants_can_delete: settings.canDelete ?? null,
    p_approve_first: settings.approveFirst ?? null,
    p_visibility: settings.visibility ?? null,
  })
  assert.ok(!error, error?.message)
  token = data
  return data
}
/** Photos in the event gallery as the owner sees them. */
const galleryRows = async () => (await owner.client.from('gallery_creations').select('id,owner_id,title,review_status,png_path,thumbnail_path,contributed').eq('folder_id', folderId)).data

before(async () => {
  ;[owner, admin, operator] = await Promise.all(['owner', 'admin', 'operator'].map(newUser))
  for (const tag of ['ann', 'ben', 'cat', 'dan', 'eve']) people[tag] = await newUser(tag)
  await approveBusiness(owner)
  ws = (await owner.client.rpc('create_business_workspace', { p_name: 'Studio' })).data
  assert.ok(ws)
  for (const [user, role] of [[admin, 'admin'], [operator, 'operator']]) {
    const invite = await owner.client.rpc('invite_to_workspace', { p_workspace_id: ws, p_email: user.email, p_role: role })
    assert.ok(!(await user.client.rpc('accept_workspace_invitation', { p_token: invite.data })).error)
  }
  eventId = (await owner.client.rpc('create_event', { p_workspace_id: ws, p_name: 'Smith Wedding', p_event_date: null, p_client_name: null })).data
  folderId = (await owner.client.from('gallery_folders').select('id').eq('event_id', eventId).single()).data.id
  token = (await owner.client.rpc('set_event_contributions', { p_event_id: eventId, p_enabled: false })).data
  assert.ok(token)
})

test('anyone can read what a link is for, and the limits in force; a bad link is refused', async () => {
  assert.equal((await fn('event-contribution', '?token=nope')).status, 400)
  assert.equal((await fn('event-contribution', `?token=${crypto.randomUUID()}`)).status, 404)
  const response = await info(token)
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.event_name, 'Smith Wedding')
  assert.equal(body.state, 'disabled', 'off by default')
  assert.equal(body.signed_in, false)
  assert.deepEqual(body.limits.allowed_types, ['image/png'])
  assert.equal(body.limits.max_photos_per_account, 3, 'the function reports the limit it enforces')
  assert.equal(response.headers.get('cache-control'), 'no-store')
})

test('a switched-off event refuses photos; switching on opens it', async () => {
  const refused = await upload(people.ann, token)
  assert.equal(refused.status, 403)
  assert.equal((await refused.json()).code, 'ED001')
  await configure({ enabled: true, cap: 100, visibility: 'own' })
  assert.equal((await (await info(token, people.ann)).json()).state, 'open')
})

test('signing in is required: no session, the publishable key alone and a made-up token are all refused', async () => {
  assert.equal((await upload(null, token)).status, 401)
  assert.equal((await upload({ token: KEY }, token)).status, 401)
  assert.equal((await upload({ token: 'not-a-token' }, token)).status, 401)
  assert.equal((await fn('event-contribution', `?token=${token}&image=${crypto.randomUUID()}`)).status, 401)
  assert.equal((await fn('event-contribution', `?token=${token}&image=${crypto.randomUUID()}`, { method: 'DELETE' })).status, 401)
  assert.equal((await fn('event-contribution', '', { method: 'PUT' })).status, 405)
})

test('a signed-in person adds a photo; it lands in the event gallery with both files, owned by them', async () => {
  const response = await upload(people.ann, token, { title: 'Ann at the cake' })
  assert.equal(response.status, 201)
  const created = await response.json()
  const rows = await galleryRows()
  const row = rows.find((entry) => entry.id === created.id)
  assert.ok(row, 'the team sees it in the gallery')
  assert.equal(row.owner_id, people.ann.id)
  assert.equal(row.contributed, true)
  assert.equal(row.review_status, 'approved')
  assert.equal(row.title, 'Ann at the cake')
  assert.ok(row.png_path.startsWith(`${ws}/`))
  for (const path of [row.png_path, row.thumbnail_path]) {
    const file = await owner.client.storage.from(BUCKET).download(path)
    assert.ok(!file.error, `team can read ${path}`)
    assert.equal(file.data.type, 'image/png')
  }
  people.annPhoto = row
})

test('a participant gets no access to the workspace through contributing', async () => {
  const ann = people.ann
  assert.deepEqual((await ann.client.from('gallery_creations').select('id').eq('folder_id', folderId)).data, [], 'cannot list the gallery')
  assert.deepEqual((await ann.client.from('event_contributions').select('token')).data, [], 'cannot read the link')
  assert.ok((await ann.client.storage.from(BUCKET).download(people.annPhoto.png_path)).error, 'cannot read the file directly')
  const direct = await ann.client.from('gallery_creations').insert({ id: crypto.randomUUID(), owner_id: ann.id, folder_id: folderId, title: 'sneaky', template_id: 'x', png_path: `${ws}/x.png`, thumbnail_path: `${ws}/x-t.png`, png_bytes: 1 })
  assert.ok(direct.error, 'cannot write a row directly')
  assert.ok((await ann.client.storage.from(BUCKET).upload(`${ws}/sneaky.png`, new Blob([PNG_BYTES], { type: 'image/png' }))).error, 'cannot upload a file directly')
  assert.ok((await ann.client.rpc('add_contribution', { p_token: token, p_user_id: ann.id, p_title: 'x', p_template_id: 'x', p_png_bytes: 1, p_max_per_account: 99, p_cap_ceiling: 99, p_account_rate_seconds: 0, p_link_rate_per_minute: 999 })).error, 'cannot call the upload function')
  assert.ok((await ann.client.rpc('contribution_info', { p_token: token, p_user_id: operator.id })).error, 'cannot read the info function')
  assert.ok((await ann.client.rpc('set_event_contributions', { p_event_id: eventId, p_enabled: true })).error, 'cannot change the settings')
})

test('only real PNG photos within the size limit are accepted', async () => {
  await sleep(1100)
  const notPng = await upload(people.ben, token, { png: new Blob(['GIF89a not a png'], { type: 'image/png' }) })
  assert.equal(notPng.status, 415, 'the content decides, not the name or declared type')
  const jpegNamedPng = await upload(people.ben, token, { thumbnail: new Blob([new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0])], { type: 'image/png' }) })
  assert.equal(jpegNamedPng.status, 415)
  const big = new Uint8Array(310000)
  big.set(PNG_BYTES)
  assert.equal((await upload(people.ben, token, { png: new Blob([big], { type: 'image/png' }) })).status, 413, 'over the photo limit')
  assert.equal((await upload(people.ben, token, { thumbnail: null })).status, 400, 'the preview is required')
  assert.equal((await upload(people.ben, 'not-a-uuid')).status, 400)
  assert.equal((await upload(people.ben, crypto.randomUUID())).status, 404)
  assert.ok(!(await galleryRows()).some((row) => row.owner_id === people.ben.id), 'nothing from the refused uploads was stored')
})

test('one account is held to its limit and to the pace', async () => {
  const { ann } = people
  await sleep(1100)
  const second = await upload(ann, token)
  assert.equal(second.status, 201)
  const tooFast = await upload(ann, token)
  assert.equal(tooFast.status, 429)
  assert.equal((await tooFast.json()).code, 'ED007')
  assert.ok(Number(tooFast.headers.get('retry-after')) >= 1, 'says when to retry')
  await sleep(1100)
  assert.equal((await upload(ann, token)).status, 201)
  await sleep(1100)
  const fourth = await upload(ann, token)
  assert.equal(fourth.status, 409)
  assert.equal((await fourth.json()).code, 'ED005')
  const state = await (await info(token, ann)).json()
  assert.equal(state.state, 'account_limit')
  assert.equal(state.my_count, 3)
  assert.equal((await galleryRows()).filter((row) => row.owner_id === ann.id).length, 3)
})

test('the event cap stops everyone, and raising it reopens the event', async () => {
  const total = (await galleryRows()).length
  await configure({ cap: total })
  await sleep(1100)
  const full = await upload(people.cat, token)
  assert.equal(full.status, 409)
  assert.equal((await full.json()).code, 'ED006')
  assert.equal((await (await info(token, people.cat)).json()).state, 'full')
  await configure({ cap: total + 5 })
  assert.equal((await upload(people.cat, token)).status, 201)
})

test('an expired link, a closed event and a blocked account are refused', async () => {
  await sleep(1100)
  const original = (await service.from('event_contributions').select('expires_at').eq('event_id', eventId).single()).data.expires_at
  await service.from('event_contributions').update({ expires_at: new Date(Date.now() - 60000).toISOString() }).eq('event_id', eventId)
  const expired = await upload(people.dan, token)
  assert.equal(expired.status, 403)
  assert.equal((await expired.json()).code, 'ED002')
  assert.equal((await (await info(token)).json()).state, 'expired')
  await service.from('event_contributions').update({ expires_at: original }).eq('event_id', eventId)

  assert.ok(!(await owner.client.rpc('set_event_status', { p_event_id: eventId, p_status: 'archived' })).error)
  const closed = await upload(people.dan, token)
  assert.equal(closed.status, 403)
  assert.equal((await closed.json()).code, 'ED003')
  assert.ok(!(await owner.client.rpc('set_event_status', { p_event_id: eventId, p_status: 'active' })).error)

  assert.ok(!(await owner.client.rpc('set_event_participant_blocked', { p_event_id: eventId, p_user_id: people.cat.id, p_blocked: true })).error)
  const blocked = await upload(people.cat, token)
  assert.equal(blocked.status, 403)
  assert.equal((await blocked.json()).code, 'ED004')
  assert.equal((await (await info(token, people.cat)).json()).state, 'blocked')
  const directory = (await owner.client.rpc('event_participants_directory', { p_event_id: eventId })).data
  assert.equal(directory.find((row) => row.email === people.cat.email)?.blocked, true)
  assert.ok((await operator.client.rpc('event_participants_directory', { p_event_id: eventId })).error, 'operators cannot list participants')
})

test('held photos stay off the public view link until a host approves them', async () => {
  await configure({ approveFirst: true, visibility: 'link' })
  const share = await admin.client.from('gallery_shares').insert({ owner_id: admin.id, folder_id: folderId }).select('token').single()
  assert.ok(!share.error, share.error?.message)
  const viewToken = share.data.token
  const before = (await (await fn('shared-gallery', `?token=${viewToken}`)).json()).images.length

  await sleep(1100)
  const response = await upload(people.dan, token, { title: 'Held photo' })
  assert.equal(response.status, 201)
  const held = await response.json()
  assert.equal(held.review_status, 'pending')
  const viewed = await (await fn('shared-gallery', `?token=${viewToken}`)).json()
  assert.equal(viewed.images.length, before, 'the held photo is not listed')
  assert.equal((await fn('shared-gallery', `?token=${viewToken}&image=${held.id}`)).status, 404, 'nor can it be fetched by id')
  assert.equal((await owner.client.from('gallery_creations').select('review_status').eq('id', held.id).single()).data.review_status, 'pending', 'the team still sees it')

  assert.ok((await operator.client.rpc('approve_event_photo', { p_creation_id: held.id })).error, 'an operator cannot approve')
  assert.ok(!(await admin.client.rpc('approve_event_photo', { p_creation_id: held.id })).error)
  const after = await (await fn('shared-gallery', `?token=${viewToken}`)).json()
  assert.equal(after.images.length, before + 1, 'approved, it appears')
  assert.equal((await fn('shared-gallery', `?token=${viewToken}&image=${held.id}`)).status, 200)
  const link = await (await info(token, people.dan)).json()
  assert.equal(link.view_token, viewToken, 'with "anyone with the link", the contribute page can point to the gallery')
  people.viewToken = viewToken
  people.danPhoto = held.id
})

test('who sees what depends on the setting: a contributor sees their own photos only where the host allows it', async () => {
  await configure({ approveFirst: false, visibility: 'team' })
  let mine = await (await info(token, people.dan)).json()
  assert.deepEqual(mine.mine, [], 'team only: nothing shown to the contributor')
  assert.equal((await fn('event-contribution', `?token=${token}&image=${people.danPhoto}`, { headers: auth(people.dan) })).status, 404)
  assert.equal((await (await info(token, people.dan)).json()).view_token, null)

  await configure({ visibility: 'own' })
  mine = await (await info(token, people.dan)).json()
  assert.equal(mine.mine.length, 1, 'own: their own photo')
  const own = await fn('event-contribution', `?token=${token}&image=${people.danPhoto}&size=thumb`, { headers: auth(people.dan) })
  assert.equal(own.status, 200)
  assert.equal(own.headers.get('content-type'), 'image/png')
  assert.equal(own.headers.get('cache-control'), 'no-store')
  const theirs = await fn('event-contribution', `?token=${token}&image=${people.annPhoto.id}`, { headers: auth(people.dan) })
  assert.equal(theirs.status, 404, 'but not anyone else\u2019s')
  assert.equal((await fn('event-contribution', `?token=${token}&image=${people.danPhoto}`)).status, 401, 'and not without signing in')
})

test('deleting: participants only when the host allows it; operators never; owners and admins always', async () => {
  await sleep(1100)
  await configure({ canDelete: false, visibility: 'own' })
  const photo = (await (await upload(people.eve, token)).json()).id
  const refused = await fn('event-contribution', `?token=${token}&image=${photo}`, { method: 'DELETE', headers: auth(people.eve) })
  assert.equal(refused.status, 403)
  assert.equal((await refused.json()).code, 'ED010')
  assert.equal((await fn('event-contribution', `?token=${token}&image=${photo}`, { method: 'DELETE', headers: auth(people.dan) })).status, 404, 'not someone else\u2019s photo')

  const row = (await galleryRows()).find((entry) => entry.id === photo)
  assert.deepEqual((await operator.client.from('gallery_creations').delete().eq('id', photo).select()).data, [], 'an operator cannot delete it')
  assert.ok((await operator.client.storage.from(BUCKET).remove([row.png_path])).data?.length === 0, 'nor its file')

  await configure({ canDelete: true })
  const done = await fn('event-contribution', `?token=${token}&image=${photo}`, { method: 'DELETE', headers: auth(people.eve) })
  assert.equal(done.status, 200)
  assert.ok(!(await galleryRows()).some((entry) => entry.id === photo), 'the row is gone')
  assert.ok((await service.storage.from(BUCKET).download(row.png_path)).error, 'and the full file')
  assert.ok((await service.storage.from(BUCKET).download(row.thumbnail_path)).error, 'and the preview')

  const another = (await (await (async () => { await sleep(1100); return upload(people.eve, token) })()).json()).id
  const adminDeleted = await admin.client.from('gallery_creations').delete().eq('id', another).select()
  assert.equal(adminDeleted.data.length, 1, 'an admin can delete a participantâ€™s photo')
})

test('reports go to the host and delete nothing', async () => {
  const target = people.danPhoto
  assert.ok(!(await people.eve.client.rpc('report_event_photo', { p_token: token, p_creation_id: target, p_reason: 'Not for this event' })).error)
  assert.deepEqual((await people.eve.client.from('creation_reports').select('id')).data, [], 'the reporter cannot read reports')
  assert.ok((await operator.client.from('creation_reports').select('id')).data.length === 0, 'operators do not see reports')
  const reports = (await admin.client.from('creation_reports').select('id,reason,creation_id')).data
  assert.equal(reports.length, 1)
  assert.equal(reports[0].reason, 'Not for this event')
  assert.ok((await galleryRows()).some((row) => row.id === target), 'the photo is still there')
  assert.ok(!(await admin.client.rpc('dismiss_photo_report', { p_report_id: reports[0].id })).error)
  assert.equal((await admin.client.from('creation_reports').select('id')).data.length, 0)
})

test('rotating the link invalidates every copy of the old one', async () => {
  assert.ok((await operator.client.rpc('rotate_event_contribution_link', { p_event_id: eventId })).error, 'an operator cannot rotate')
  const old = token
  const { data: fresh, error } = await admin.client.rpc('rotate_event_contribution_link', { p_event_id: eventId })
  assert.ok(!error && fresh !== old)
  assert.equal((await info(old)).status, 404)
  assert.equal((await upload(people.ann, old)).status, 404)
  assert.equal((await info(fresh)).status, 200)
  token = fresh
})

test('the contribution view link never exposes the contribute token, and a view link cannot add photos', async () => {
  const viewed = await (await fn('shared-gallery', `?token=${people.viewToken}`)).json()
  assert.ok(!JSON.stringify(viewed).includes(token), 'the view page does not reveal the contribute link')
  assert.equal((await upload(people.ann, people.viewToken)).status, 404, 'a view link is not a contribute link')
})

test('deleting an account keeps the eventâ€™s photos and hands them to the workspace owner', async () => {
  const leaver = await newUser('leaver')
  await sleep(1100)
  const created = await (await upload(leaver, token)).json()
  assert.ok(created.id)
  const deleted = await fn('delete-account', '', { method: 'POST', headers: auth(leaver) })
  assert.equal(deleted.status, 200)
  const row = (await galleryRows()).find((entry) => entry.id === created.id)
  assert.ok(row, 'the photo is still in the event')
  assert.equal(row.owner_id, owner.id, 'and now belongs to the workspace owner')
  assert.ok(!(await owner.client.storage.from(BUCKET).download(row.png_path)).error, 'its file is still readable by the team')
})
