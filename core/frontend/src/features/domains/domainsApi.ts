import { supabase } from '../auth/supabaseClient'
import { functionErrorMessage } from '../gallery/galleryApi'
import { friendlyMessage } from '../../platform/workspaces/workspacesApi'

export interface CustomDomain { host: string; challenge: string; status: 'pending' | 'verified'; lastError: string | null; lastCheckedAt: string | null }
export interface DomainCheck { status: 'pending' | 'verified'; txt: boolean; cname: boolean; message: string }

function client() {
  if (!supabase) throw new Error('Custom domains are not configured.')
  return supabase
}

function assertOk(error: { code?: string; message: string } | null) {
  if (error) throw new Error(friendlyMessage(error))
}

/** The workspace's domain, or null. Only owners and admins can read it. */
export async function getDomain(workspaceId: string): Promise<CustomDomain | null> {
  const { data, error } = await client().from('workspace_domains').select('host,challenge,status,last_error,last_checked_at').eq('workspace_id', workspaceId).maybeSingle()
  assertOk(error)
  const row = data as { host: string; challenge: string; status: 'pending' | 'verified'; last_error: string | null; last_checked_at: string | null } | null
  return row ? { host: row.host, challenge: row.challenge, status: row.status, lastError: row.last_error, lastCheckedAt: row.last_checked_at } : null
}

/** The host to put in links: only a verified domain counts. Never throws, so a lookup problem just means the usual address. */
export async function verifiedHost(workspaceId: string): Promise<string | null> {
  try {
    const domain = await getDomain(workspaceId)
    return domain?.status === 'verified' ? domain.host : null
  } catch {
    return null
  }
}

export async function addDomain(workspaceId: string, host: string) {
  assertOk((await client().rpc('add_workspace_domain', { p_workspace_id: workspaceId, p_host: host })).error)
}

export async function removeDomain(workspaceId: string) {
  assertOk((await client().rpc('remove_workspace_domain', { p_workspace_id: workspaceId })).error)
}

/** Asks the verify-domain function to look up the DNS records now. */
export async function checkDomain(workspaceId: string): Promise<DomainCheck> {
  const { data, error } = await client().functions.invoke('verify-domain', { method: 'POST', body: { workspace_id: workspaceId } })
  if (error) throw new Error(await functionErrorMessage(error))
  return data as DomainCheck
}
