// Emailed one-time codes over the real local Auth service and its Mailpit inbox (ADR 0003, decision 2). LOCAL stack only.
// Prerequisite (from core/backend): npx supabase start (restart it after changing auth settings in config.toml), then
// npx supabase db reset. Run: npm test
import test from 'node:test'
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
const MAIL = env.MAILPIT_URL
assert.ok(MAIL, 'MAILPIT_URL is missing from `supabase status -o env`')
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const newClient = () => createClient(URL, KEY, { auth: { persistSession: false } })

/** The newest 6-digit code mailed to this address, or null. Waits briefly for delivery. */
async function codeFor(email, after = 0) {
  for (let attempt = 0; attempt < 20; attempt++) {
    const list = await (await fetch(`${MAIL}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`)).json()
    const messages = (list.messages ?? []).filter((message) => new Date(message.Created).getTime() > after)
    if (messages.length) {
      const detail = await (await fetch(`${MAIL}/api/v1/message/${messages[0].ID}`)).json()
      const match = `${detail.Text ?? ''} ${detail.HTML ?? ''}`.match(/\b(\d{6})\b/)
      if (match) return { code: match[1], subject: detail.Subject, text: detail.Text ?? '' }
    }
    await sleep(500)
  }
  return null
}

test('a new person signs in with an emailed code, and the account gets what any new account gets', async () => {
  const email = `code-${crypto.randomUUID()}@example.test`
  const client = newClient()
  const sent = await client.auth.signInWithOtp({ email, options: { shouldCreateUser: true, data: { terms_version: 'test-terms', privacy_version: 'test-privacy' } } })
  assert.ok(!sent.error, sent.error?.message)
  const mail = await codeFor(email)
  assert.ok(mail, 'no email with a code arrived: check that config.toml has the code template and the stack was restarted')
  assert.equal(mail.subject, 'Your Ephemora code')
  assert.match(mail.text, /10 minutes/, 'the email says how long the code lasts')

  const verified = await client.auth.verifyOtp({ email, token: mail.code, type: 'email' })
  assert.ok(!verified.error, verified.error?.message)
  assert.ok(verified.data.session, 'a session is returned')
  assert.equal(verified.data.user.email, email)
  assert.equal(verified.data.user.user_metadata.terms_version, 'test-terms', 'the agreement record is stored with the new account')

  const rows = await client.from('workspace_members').select('role, workspace:workspaces(kind)').eq('user_id', verified.data.user.id)
  assert.ok(!rows.error, rows.error?.message)
  assert.equal(rows.data.length, 1)
  assert.equal(rows.data[0].workspace.kind, 'personal', 'a code sign-up gets a personal workspace like any other account')
})

test('a wrong code is refused, and a code works only once', async () => {
  const email = `code-${crypto.randomUUID()}@example.test`
  const client = newClient()
  assert.ok(!(await client.auth.signInWithOtp({ email })).error)
  const mail = await codeFor(email)
  assert.ok(mail)
  const wrong = mail.code === '000000' ? '111111' : '000000'
  const refused = await client.auth.verifyOtp({ email, token: wrong, type: 'email' })
  assert.ok(refused.error, 'a wrong code is refused')
  assert.equal(refused.data.session, null)
  assert.ok(!(await client.auth.verifyOtp({ email, token: mail.code, type: 'email' })).error, 'the right code still works after a wrong guess')
  const again = await newClient().auth.verifyOtp({ email, token: mail.code, type: 'email' })
  assert.ok(again.error, 'the same code cannot be used twice')
})

test('a code cannot be used for a different address', async () => {
  const emailA = `code-${crypto.randomUUID()}@example.test`
  const emailB = `code-${crypto.randomUUID()}@example.test`
  const client = newClient()
  assert.ok(!(await client.auth.signInWithOtp({ email: emailA })).error)
  const mail = await codeFor(emailA)
  assert.ok(mail)
  const other = await client.auth.verifyOtp({ email: emailB, token: mail.code, type: 'email' })
  assert.ok(other.error, "someone else's code does not sign in another address")
})

test('an existing password account can also sign in with a code, and keeps its identity', async () => {
  const email = `code-${crypto.randomUUID()}@example.test`
  const first = newClient()
  const signUp = await first.auth.signUp({ email, password: 'Test-pass-123!' })
  assert.ok(!signUp.error && signUp.data.session, signUp.error?.message)
  const started = Date.now()
  await sleep(1200) // the local auth service spaces out emails to one address
  const second = newClient()
  assert.ok(!(await second.auth.signInWithOtp({ email, options: { shouldCreateUser: true } })).error)
  const mail = await codeFor(email, started)
  assert.ok(mail, 'a code arrives for an existing account')
  const verified = await second.auth.verifyOtp({ email, token: mail.code, type: 'email' })
  assert.ok(!verified.error, verified.error?.message)
  assert.equal(verified.data.user.id, signUp.data.user.id, 'the same account, not a new one')
})
