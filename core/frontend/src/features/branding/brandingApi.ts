import { supabase } from '../auth/supabaseClient'
import { friendlyMessage } from '../../platform/workspaces/workspacesApi'
import { validateLogoFile } from './brandingLogic'

const BUCKET = 'workspace-branding'

export interface BrandingSettings { accent: string | null; welcome: string | null; hasLogo: boolean }

function client() {
  if (!supabase) throw new Error('Branding is not configured.')
  return supabase
}

function assertOk(error: { code?: string; message: string } | null) {
  if (error) throw new Error(friendlyMessage(error))
}

const logoPath = (workspaceId: string) => `${workspaceId}/logo`

export async function getBranding(workspaceId: string): Promise<BrandingSettings> {
  const { data, error } = await client().from('workspace_settings').select('accent,welcome,logo_path').eq('workspace_id', workspaceId).maybeSingle()
  assertOk(error)
  const row = data as { accent: string | null; welcome: string | null; logo_path: string | null } | null
  return { accent: row?.accent ?? null, welcome: row?.welcome ?? null, hasLogo: Boolean(row?.logo_path) }
}

export async function saveBranding(workspaceId: string, accent: string | null, welcome: string | null) {
  assertOk((await client().rpc('update_workspace_branding', { p_workspace_id: workspaceId, p_accent: accent, p_welcome: welcome })).error)
}

/** The file goes to Storage under a fixed name (replacing any earlier logo), then the database records that it exists. */
export async function uploadLogo(workspaceId: string, file: File) {
  const problem = validateLogoFile(file)
  if (problem) throw new Error(problem)
  const upload = await client().storage.from(BUCKET).upload(logoPath(workspaceId), file, { contentType: file.type, upsert: true })
  if (upload.error) throw new Error('Could not upload the logo. Check its type and size and try again.')
  assertOk((await client().rpc('set_workspace_logo', { p_workspace_id: workspaceId, p_present: true })).error)
}

export async function removeLogo(workspaceId: string) {
  const removed = await client().storage.from(BUCKET).remove([logoPath(workspaceId)])
  if (removed.error) throw new Error('Could not remove the logo. Please try again.')
  assertOk((await client().rpc('set_workspace_logo', { p_workspace_id: workspaceId, p_present: false })).error)
}

/** A short-lived link for the preview in Settings; clients get the logo through their share link instead. */
export async function logoUrl(workspaceId: string): Promise<string | null> {
  const { data } = await client().storage.from(BUCKET).createSignedUrl(logoPath(workspaceId), 600)
  return data?.signedUrl ?? null
}
