import { createClient } from 'npm:@supabase/supabase-js@2'

// Checks that a workspace's custom domain is really controlled by it and points at Ephemora's hosting, then records the
// result with the trusted database function. Only the owner or an admin of the workspace can ask (enforced by RLS on
// workspace_domains through the caller's own token).
const url = Deno.env.get('SUPABASE_URL')!
const service = createClient(url, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)
// An empty value counts as unset (the local config passes DNS_RESOLVER_URL through even when it is blank).
const resolver = Deno.env.get('DNS_RESOLVER_URL') || 'https://cloudflare-dns.com/dns-query'
const cnameTarget = (Deno.env.get('DOMAIN_CNAME_TARGET') || 'cname.vercel-dns.com').toLowerCase()
const MIN_SECONDS_BETWEEN_CHECKS = 5
const headers = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'authorization, apikey, content-type', 'Cache-Control': 'no-store' }
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...headers, 'Content-Type': 'application/json' } })
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

interface DnsAnswer { type: number; data: string }

/** One DNS-over-HTTPS lookup. Throws when the resolver cannot be reached, so a network problem is never mistaken for a missing record. */
async function lookup(name: string, type: 'TXT' | 'CNAME'): Promise<DnsAnswer[]> {
  const response = await fetch(`${resolver}?name=${encodeURIComponent(name)}&type=${type}`, { headers: { Accept: 'application/dns-json' }, signal: AbortSignal.timeout(5000) })
  if (!response.ok) throw new Error(`Resolver answered ${response.status}`)
  const body = await response.json() as { Answer?: DnsAnswer[] }
  return body.Answer ?? []
}

const txtValue = (data: string) => data.replace(/^"|"$/g, '').replace(/" "/g, '')
const bareName = (data: string) => data.trim().toLowerCase().replace(/\.$/, '')

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') return new Response(null, { headers })
  if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405)
  const authorization = request.headers.get('Authorization')
  if (!authorization) return json({ error: 'Sign in required' }, 401)
  const body = await request.json().catch(() => null) as { workspace_id?: string } | null
  if (!body?.workspace_id || !uuid.test(body.workspace_id)) return json({ error: 'Invalid workspace' }, 400)

  // Read the row as the caller: RLS shows it only to an owner or admin of that workspace.
  const caller = createClient(url, Deno.env.get('SUPABASE_ANON_KEY')!, { global: { headers: { Authorization: authorization } }, auth: { persistSession: false } })
  const { data: row, error } = await caller.from('workspace_domains').select('host,challenge,last_checked_at').eq('workspace_id', body.workspace_id).maybeSingle()
  if (error) return json({ error: 'Could not check the domain' }, 500)
  if (!row) return json({ error: 'No custom domain found for this workspace' }, 404)
  if (row.last_checked_at && Date.now() - new Date(row.last_checked_at).getTime() < MIN_SECONDS_BETWEEN_CHECKS * 1000) {
    return json({ error: 'Please wait a few seconds before checking again' }, 429)
  }

  let txtOk: boolean
  let cnameOk: boolean
  try {
    const txtName = `_ephemora-challenge.${row.host}`
    const [txt, cname] = await Promise.all([lookup(txtName, 'TXT'), lookup(row.host, 'CNAME')])
    txtOk = txt.some((answer) => answer.type === 16 && txtValue(answer.data) === row.challenge)
    cnameOk = cname.some((answer) => answer.type === 5 && bareName(answer.data) === cnameTarget)
  } catch (reason) {
    // Leave the stored state alone: a resolver outage must not take a working domain out of service.
    console.error('DNS lookup failed', reason)
    return json({ error: 'Could not look up DNS right now. Please try again in a minute.' }, 502)
  }

  const problems: string[] = []
  if (!txtOk) problems.push(`The TXT record _ephemora-challenge.${row.host} was not found with the expected value.`)
  if (!cnameOk) problems.push(`${row.host} does not point to ${cnameTarget}.`)
  const verified = txtOk && cnameOk
  const { error: recordError } = await service.rpc('record_domain_check', { p_workspace_id: body.workspace_id, p_verified: verified, p_error: verified ? null : problems.join(' ') })
  if (recordError) return json({ error: 'Could not save the result. Please try again.' }, 500)
  return json({ status: verified ? 'verified' : 'pending', txt: txtOk, cname: cnameOk, message: verified ? 'Verified.' : problems.join(' ') })
})
