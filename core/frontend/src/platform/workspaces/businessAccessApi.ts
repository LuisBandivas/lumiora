import { supabase } from '../../features/auth/supabaseClient'
import { friendlyMessage } from './workspacesApi'

export type RequestStatus = 'pending' | 'approved' | 'declined'

/** The signed-in person's business access: whether they are approved, and the state of their latest request. */
export interface BusinessAccess {
  approved: boolean
  requestStatus: RequestStatus | null
  /** Why the latest request was declined; only set when it was. */
  reason: string | null
  submittedAt: string | null
}

export interface AccessRequestInput { businessName: string; contact: string; intendedUse: string }

export const LIMITS = { businessName: 80, contact: 254, intendedUse: 1000 } as const

interface AccessRow { approved: boolean; request_status: RequestStatus | null; decision_reason: string | null; submitted_at: string | null }

/** The database returns one row for a signed-in caller. Anything else is treated as "no access, no request". */
export function toBusinessAccess(rows: AccessRow[] | null): BusinessAccess {
  const row = rows?.[0]
  return {
    approved: row?.approved === true,
    requestStatus: row?.request_status ?? null,
    reason: row?.request_status === 'declined' ? row.decision_reason ?? null : null,
    submittedAt: row?.submitted_at ?? null,
  }
}

/** Checks the form before it is sent. The database checks the same rules again; this only saves a round trip. Returns a message, or '' when fine. */
export function validateRequest(input: AccessRequestInput): string {
  if (!input.businessName.trim()) return 'Enter your business name.'
  if (input.contact.trim().length < 3) return 'Enter an email address or phone number where we can reach you.'
  if (!input.intendedUse.trim()) return 'Tell us how you plan to use Ephemora.'
  return ''
}

function client() {
  if (!supabase) throw new Error('Business access is not configured.')
  return supabase
}

export async function fetchMyBusinessAccess(): Promise<BusinessAccess> {
  const { data, error } = await client().rpc('my_business_access')
  if (error) throw new Error(friendlyMessage(error))
  return toBusinessAccess(data as AccessRow[] | null)
}

export async function submitBusinessAccessRequest(input: AccessRequestInput): Promise<void> {
  const { error } = await client().rpc('submit_business_access_request', {
    p_business_name: input.businessName,
    p_contact: input.contact,
    p_intended_use: input.intendedUse,
  })
  if (error) throw new Error(friendlyMessage(error))
}
