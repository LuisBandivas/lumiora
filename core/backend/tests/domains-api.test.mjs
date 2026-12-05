// Phase 8 custom domains over the real API: who can add and verify a domain, how DNS is checked (against a stub
// resolver), and how the share function treats the host a page is served from.
// LOCAL stack only. Prerequisite (from core/backend): npx supabase start, then npx supabase db reset. Run: npm test
// One-time setup: the verify-domain function must use this file's stub DNS resolver instead of the real internet. Create
// the git-ignored file core/backend/supabase/.env containing
//   DNS_RESOLVER_URL=http://host.docker.internal:54399/dns-query
// and restart the stack (npx supabase stop, then start). config.toml passes that value to the function. The first
// test below fails with these instructions if the function is not using the stub.
import test, { before, after } from 'node:test'
import assert from 'node:assert/strict'
import http from 'node:http'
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
const STUB_PORT = 54399
const SUFFIX = crypto.randomUUID().slice(0, 8)
const HOST = `photos-${SUFFIX}.studio-a.com` // unique per run: a hostname claimed by an earlier run stays taken
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const throttle = () => sleep(5300) // the verify function allows one check every 5 seconds per domain

// ---- Stub DNS-over-HTTPS resolver: answers come from `records`, or the whole resolver can be made to fail ----
const records = new Map()
let resolverDown = false
const stub = http.createServer((request, response) => {
  const query = new globalThis.URL(request.url, 'http://stub')
  if (resolverDown) { response.writeHead(500); response.end(); return }
  const key = `${query.searchParams.get('type')}:${query.searchParams.get('name')}`
  response.writeHead(200, { 'content-type': 'application/dns-json' })
  response.end(JSON.stringify({ Status: 0, Answer: records.get(key) ?? [] }))
})
const txtRecord = (value) => [{ type: 16, data: `"${value}"` }]
const cnameRecord = (target) => [{ type: 5, data: `${target}.` }]

before(async () => { await new Promise((resolve) => stub.listen(STUB_PORT, '0.0.0.0', resolve)) })
after(() => { stub.close() })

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
  return { client, id: data.user.id, email, jwt: data.session.access_token }
}
const share = (query) => fetch(`${URL}/functions/v1/shared-gallery?${query}`, { headers: { apikey: KEY } })
const verify = (user, workspaceId) => fetch(`${URL}/functions/v1/verify-domain`, {
  method: 'POST',
  headers: { apikey: KEY, 'content-type': 'application/json', ...(user ? { Authorization: `Bearer ${user.jwt}` } : {}) },
  body: JSON.stringify({ workspace_id: workspaceId }),
})

let owner, admin, operator, outsider, wsA, wsB, tokenA, tokenB, challenge
before(async () => {
  ;[owner, admin, operator, outsider] = await Promise.all(['owner', 'admin', 'operator', 'outsider'].map(newUser))
  await Promise.all([approveBusiness(owner), approveBusiness(outsider)])
  wsA = (await owner.client.rpc('create_business_workspace', { p_name: 'Studio A' })).data
  wsB = (await outsider.client.rpc('create_business_workspace', { p_name: 'Studio B' })).data
  assert.ok(wsA && wsB)
  for (const [user, role] of [[admin, 'admin'], [operator, 'operator']]) {
    const invite = await owner.client.rpc('invite_to_workspace', { p_workspace_id: wsA, p_email: user.email, p_role: role })
    assert.ok(!(await user.client.rpc('accept_workspace_invitation', { p_token: invite.data })).error)
  }
  const tokens = []
  for (const [user, ws] of [[owner, wsA], [outsider, wsB]]) {
    const event = (await user.client.rpc('create_event', { p_workspace_id: ws, p_name: 'Event', p_event_date: null, p_client_name: null })).data
    const folder = (await user.client.from('gallery_folders').select('id').eq('event_id', event).single()).data.id
    tokens.push((await user.client.from('gallery_shares').insert({ owner_id: user.id, folder_id: folder }).select('token').single()).data.token)
  }
  ;[tokenA, tokenB] = tokens
})

test('setup check: the function is using the stub DNS resolver', async () => {
  resolverDown = true
  const added = await owner.client.rpc('add_workspace_domain', { p_workspace_id: wsA, p_host: `probe-${SUFFIX}.studio-a.com` })
  assert.ok(!added.error, added.error?.message)
  const response = await verify(owner, wsA)
  resolverDown = false
  assert.equal(response.status, 502, 'The function did not use the stub resolver. See the setup note at the top of this file.')
  assert.ok(!(await owner.client.rpc('remove_workspace_domain', { p_workspace_id: wsA })).error)
  await throttle()
})

test('an owner adds a domain and gets a challenge; others cannot add or read it', async () => {
  const added = await owner.client.rpc('add_workspace_domain', { p_workspace_id: wsA, p_host: HOST })
  assert.ok(!added.error, added.error?.message)
  challenge = added.data
  assert.match(challenge, /^[0-9a-f]{32}$/)
  assert.ok((await operator.client.rpc('add_workspace_domain', { p_workspace_id: wsA, p_host: 'op.studio-a.com' })).error)
  assert.equal((await operator.client.from('workspace_domains').select('host')).data.length, 0, 'an operator cannot read it')
  assert.equal((await outsider.client.from('workspace_domains').select('host').eq('workspace_id', wsA)).data.length, 0, 'an outsider cannot read it')
  assert.equal((await admin.client.from('workspace_domains').select('host')).data.length, 1, 'an admin can')
})

test('a person cannot mark their own domain verified, directly or through the trusted function', async () => {
  assert.ok((await owner.client.from('workspace_domains').update({ status: 'verified' }).eq('workspace_id', wsA)).error)
  assert.ok((await owner.client.rpc('record_domain_check', { p_workspace_id: wsA, p_verified: true, p_error: null })).error)
  assert.equal((await owner.client.from('workspace_domains').select('status').single()).data.status, 'pending')
})

test('verification needs a signed-in owner or admin of that workspace', async () => {
  assert.equal((await verify(null, wsA)).status, 401)
  assert.equal((await verify(operator, wsA)).status, 404, 'an operator sees no domain')
  assert.equal((await verify(outsider, wsA)).status, 404, 'an outsider sees no domain')
  assert.equal((await verify(owner, 'not-a-uuid')).status, 400)
})

test('with no DNS records the check says which are missing and the domain stays pending', async () => {
  const response = await verify(owner, wsA)
  assert.equal(response.status, 200)
  const body = await response.json()
  assert.equal(body.status, 'pending')
  assert.deepEqual([body.txt, body.cname], [false, false])
  assert.match(body.message, new RegExp(`TXT record _ephemora-challenge\\.${HOST.replaceAll('.', '\\.')}`))
  assert.match(body.message, /does not point to cname\.vercel-dns\.com/)
  const row = (await owner.client.from('workspace_domains').select('status,last_error,last_checked_at').single()).data
  assert.equal(row.status, 'pending')
  assert.match(row.last_error, /TXT record/)
  assert.ok(row.last_checked_at)
})

test('checks are rate limited', async () => {
  assert.equal((await verify(owner, wsA)).status, 429)
})

test('a correct TXT record alone is not enough', async () => {
  await throttle()
  records.set(`TXT:_ephemora-challenge.${HOST}`, txtRecord(challenge))
  const body = await (await verify(owner, wsA)).json()
  assert.equal(body.status, 'pending')
  assert.deepEqual([body.txt, body.cname], [true, false])
})

test('a wrong TXT value or the wrong CNAME target does not verify', async () => {
  await throttle()
  records.set(`TXT:_ephemora-challenge.${HOST}`, txtRecord('not-the-challenge'))
  records.set(`CNAME:${HOST}`, cnameRecord('cname.vercel-dns.com'))
  const body = await (await verify(owner, wsA)).json()
  assert.deepEqual([body.status, body.txt, body.cname], ['pending', false, true])
  await throttle()
  records.set(`TXT:_ephemora-challenge.${HOST}`, txtRecord(challenge))
  records.set(`CNAME:${HOST}`, cnameRecord('evil.example.net'))
  const second = await (await verify(owner, wsA)).json()
  assert.deepEqual([second.status, second.txt, second.cname], ['pending', true, false])
})

test('before it is verified, the domain serves nothing', async () => {
  assert.equal((await share(`token=${tokenA}&host=${HOST}`)).status, 404)
})

test('both records together verify the domain', async () => {
  await throttle()
  records.set(`CNAME:${HOST}`, cnameRecord('cname.vercel-dns.com'))
  const body = await (await verify(admin, wsA)).json()
  assert.deepEqual([body.status, body.txt, body.cname], ['verified', true, true])
  const row = (await owner.client.from('workspace_domains').select('status,verified_at,last_error').single()).data
  assert.equal(row.status, 'verified')
  assert.ok(row.verified_at)
  assert.equal(row.last_error, null)
})

test('a verified domain serves its own workspace\'s links, case-insensitively', async () => {
  assert.equal((await share(`token=${tokenA}&host=${HOST}`)).status, 200)
  assert.equal((await share(`token=${tokenA}&host=${HOST.toUpperCase()}`)).status, 200)
})

test('a verified domain never serves another workspace\'s link, and an unknown host serves nothing', async () => {
  assert.equal((await share(`token=${tokenB}&host=${HOST}`)).status, 404)
  assert.equal((await share(`token=${tokenA}&host=other-${SUFFIX}.studio-a.com`)).status, 404)
  assert.equal((await share(`token=${tokenA}&host=${HOST}&asset=logo`)).status, 404, 'the logo route is held to the same rule (no logo here, but never 200)')
})

test('Ephemora\'s own hosts and direct calls still serve any valid link', async () => {
  for (const host of ['localhost', 'ephemora.vercel.app', 'ephemora-git-dev-x.vercel.app']) {
    assert.equal((await share(`token=${tokenA}&host=${host}`)).status, 200, host)
    assert.equal((await share(`token=${tokenB}&host=${host}`)).status, 200, host)
  }
  assert.equal((await share(`token=${tokenA}`)).status, 200)
})

test('a resolver outage leaves a verified domain in service', async () => {
  await throttle()
  resolverDown = true
  const response = await verify(owner, wsA)
  resolverDown = false
  assert.equal(response.status, 502)
  assert.equal((await owner.client.from('workspace_domains').select('status').single()).data.status, 'verified')
  assert.equal((await share(`token=${tokenA}&host=${HOST}`)).status, 200)
})

test('when a DNS record disappears the next check takes the domain out of service', async () => {
  await throttle()
  records.delete(`TXT:_ephemora-challenge.${HOST}`)
  const body = await (await verify(owner, wsA)).json()
  assert.equal(body.status, 'pending')
  assert.equal((await share(`token=${tokenA}&host=${HOST}`)).status, 404)
  assert.equal((await share(`token=${tokenA}`)).status, 200, 'the Ephemora-hosted link keeps working')
})

test('removing a domain frees the address and stops serving it', async () => {
  await throttle()
  records.set(`TXT:_ephemora-challenge.${HOST}`, txtRecord(challenge))
  assert.equal((await (await verify(owner, wsA)).json()).status, 'verified')
  assert.equal((await share(`token=${tokenA}&host=${HOST}`)).status, 200)
  assert.ok(!(await admin.client.rpc('remove_workspace_domain', { p_workspace_id: wsA })).error)
  assert.equal((await share(`token=${tokenA}&host=${HOST}`)).status, 404)
  const claimed = await outsider.client.rpc('add_workspace_domain', { p_workspace_id: wsB, p_host: HOST })
  assert.ok(!claimed.error, 'another workspace can now claim the address')
  assert.equal((await share(`token=${tokenA}&host=${HOST}`)).status, 404, 'but the old workspace\'s links do not follow it')
})
