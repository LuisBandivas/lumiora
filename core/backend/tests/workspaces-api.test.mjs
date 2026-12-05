// Business workspace flow over the real API (PostgREST), as the frontend uses it. LOCAL stack only.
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

let owner, member, outsider, wsId
before(async () => {
  owner = await newUser('owner')
  member = await newUser('member')
  outsider = await newUser('outsider')
})

test('every new account has a personal workspace it owns', async () => {
  const { data, error } = await owner.client.from('workspace_members').select('role, workspace:workspaces(id,kind,name)').eq('user_id', owner.id)
  assert.ok(!error, error?.message)
  assert.equal(data.length, 1)
  assert.equal(data[0].role, 'owner')
  assert.equal(data[0].workspace.kind, 'personal')
})

test('business access: ask, get refused the workspace, and see the state over the real API', async () => {
  // `outsider` is never approved in this file. Clients cannot read or write the access tables directly.
  const refused = await outsider.client.rpc('create_business_workspace', { p_name: 'Nope' })
  assert.equal(refused.error?.code, '42501', 'an unapproved account cannot create a workspace')
  const before = await outsider.client.rpc('my_business_access')
  assert.ok(!before.error, before.error?.message)
  assert.equal(before.data[0].approved, false)
  assert.equal(before.data[0].request_status, null)
  const request = await outsider.client.rpc('submit_business_access_request', { p_business_name: 'Outsider Booths', p_contact: outsider.email, p_intended_use: 'Weddings' })
  assert.ok(!request.error, request.error?.message)
  assert.equal((await outsider.client.rpc('my_business_access')).data[0].request_status, 'pending')
  assert.equal((await outsider.client.rpc('submit_business_access_request', { p_business_name: 'Again', p_contact: outsider.email, p_intended_use: 'More' })).error?.code, '23505')
  const direct = await outsider.client.from('business_access_requests').select('id')
  assert.ok(direct.error || direct.data.length === 0, 'the requests table is not readable by clients')
  assert.ok((await outsider.client.from('business_access').insert({ user_id: outsider.id })).error, 'a client cannot approve themselves')
  assert.ok((await outsider.client.from('platform_admins').insert({ user_id: outsider.id })).error, 'a client cannot become an administrator')
  // The administrator's decision, made with the service role the way the dashboard would.
  const decided = await service.from('business_access_requests').update({ status: 'approved' }).eq('id', request.data).select('status')
  assert.ok(!decided.error, decided.error?.message)
  assert.equal((await outsider.client.rpc('my_business_access')).data[0].approved, true)
  await service.from('business_access').delete().eq('user_id', outsider.id) // back to unapproved for the rest of this file
})

test('create a business workspace and list it with its role', async () => {
  await approveBusiness(owner)
  const { data, error } = await owner.client.rpc('create_business_workspace', { p_name: 'Studio' })
  assert.ok(!error, error?.message)
  assert.match(data, /^[0-9a-f-]{36}$/)
  wsId = data
  const rows = await owner.client.from('workspace_members').select('role, workspace:workspaces(id,kind,name)').eq('user_id', owner.id)
  assert.equal(rows.data.length, 2)
  assert.ok(rows.data.some((row) => row.workspace.id === wsId && row.role === 'owner' && row.workspace.kind === 'business'))
})

test('invite, see the pending invitation, and accept with the matching account', async () => {
  const invite = await owner.client.rpc('invite_to_workspace', { p_workspace_id: wsId, p_email: member.email.toUpperCase(), p_role: 'operator' })
  assert.ok(!invite.error, invite.error?.message)
  const token = invite.data
  const pending = await owner.client.from('workspace_invitations').select('id,email,role,token,created_at,expires_at').eq('workspace_id', wsId)
  assert.equal(pending.data.length, 1)
  assert.equal(pending.data[0].email, member.email)
  assert.equal(pending.data[0].token, token)

  const wrong = await outsider.client.rpc('accept_workspace_invitation', { p_token: token })
  assert.equal(wrong.error?.code, 'P0002', 'someone else cannot accept it')
  const accepted = await member.client.rpc('accept_workspace_invitation', { p_token: token })
  assert.ok(!accepted.error, accepted.error?.message)
  assert.equal(accepted.data, wsId)
  assert.equal((await member.client.rpc('accept_workspace_invitation', { p_token: token })).error?.code, 'P0002', 'single use')
})

test('the member sees the workspace; the outsider does not', async () => {
  const mine = await member.client.from('workspace_members').select('role, workspace:workspaces(id)').eq('user_id', member.id)
  assert.ok(mine.data.some((row) => row.workspace.id === wsId && row.role === 'operator'))
  const theirs = await outsider.client.from('workspaces').select('id').eq('id', wsId)
  assert.deepEqual(theirs.data, [])
  const invitations = await outsider.client.from('workspace_invitations').select('id')
  assert.deepEqual(invitations.data, [])
})

test('the directory shows emails to managers only', async () => {
  const asOwner = await owner.client.rpc('workspace_member_directory', { p_workspace_id: wsId })
  assert.ok(!asOwner.error, asOwner.error?.message)
  assert.equal(asOwner.data.length, 2)
  assert.deepEqual(asOwner.data.map((row) => row.role), ['owner', 'operator'])
  assert.ok(asOwner.data.some((row) => row.email === member.email))
  const asMember = await member.client.rpc('workspace_member_directory', { p_workspace_id: wsId })
  assert.equal(asMember.error?.code, '42501')
  const asOutsider = await outsider.client.rpc('workspace_member_directory', { p_workspace_id: wsId })
  assert.equal(asOutsider.error?.code, '42501')
})

test('role changes, direct table writes, transfer and delete obey the rules', async () => {
  assert.ok(!(await owner.client.rpc('change_member_role', { p_workspace_id: wsId, p_user_id: member.id, p_role: 'viewer' })).error)
  assert.equal((await member.client.rpc('change_member_role', { p_workspace_id: wsId, p_user_id: owner.id, p_role: 'viewer' })).error?.code, '42501')

  const direct = await owner.client.from('workspace_members').update({ role: 'admin' }).eq('user_id', member.id)
  assert.ok(direct.error, 'clients cannot write memberships directly')
  const rename = await owner.client.from('workspaces').update({ name: 'x' }).eq('id', wsId)
  assert.ok(rename.error, 'clients cannot write workspaces directly')

  assert.equal((await member.client.rpc('transfer_workspace_ownership', { p_workspace_id: wsId, p_new_owner: member.id })).error?.code, '42501')
  assert.ok(!(await owner.client.rpc('transfer_workspace_ownership', { p_workspace_id: wsId, p_new_owner: member.id })).error)
  assert.equal((await owner.client.rpc('delete_business_workspace', { p_workspace_id: wsId })).error?.code, '42501', 'former owner cannot delete')
  assert.ok(!(await member.client.rpc('delete_business_workspace', { p_workspace_id: wsId })).error)
  assert.deepEqual((await member.client.from('workspaces').select('id').eq('id', wsId)).data, [])
})

test('anonymous callers cannot use the workspace functions', async () => {
  const anon = createClient(URL, KEY, { auth: { persistSession: false } })
  assert.ok((await anon.rpc('create_business_workspace', { p_name: 'x' })).error)
  assert.ok((await anon.rpc('accept_workspace_invitation', { p_token: crypto.randomUUID() })).error)
})
