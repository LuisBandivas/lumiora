import { supabase } from '../../features/auth/supabaseClient'
import type { InviteRole, WorkspaceRole } from './permissions'

export type WorkspaceKind = 'personal' | 'business'
export interface Workspace { id: string; kind: WorkspaceKind; name: string; role: WorkspaceRole }
export interface Member { user_id: string; email: string; role: WorkspaceRole; joined_at: string }
export interface Invitation { id: string; email: string; role: InviteRole; token: string; created_at: string; expires_at: string }

interface MembershipRow { role: WorkspaceRole; workspace: { id: string; kind: WorkspaceKind; name: string } | null }

/** Personal workspace first, then business workspaces by name. Rows without a readable workspace are dropped. */
export function toWorkspaces(rows: MembershipRow[]): Workspace[] {
  return rows
    .filter((row): row is MembershipRow & { workspace: NonNullable<MembershipRow['workspace']> } => row.workspace !== null)
    .map((row) => ({ id: row.workspace.id, kind: row.workspace.kind, name: row.workspace.name, role: row.role }))
    .sort((a, b) => (a.kind === b.kind ? a.name.localeCompare(b.name) : a.kind === 'personal' ? -1 : 1))
}

/** Database errors with a user-safe message pass through; anything else becomes a generic message. */
export function friendlyMessage(error: { code?: string; message: string }): string {
  switch (error.code) {
    case '42501': return 'You do not have permission to do that.'
    case '22023': case 'P0002': case '23505': case '55006': case '53400': return error.message
    default: return 'Something went wrong. Please try again.'
  }
}

export const inviteLink = (token: string, origin: string) => `${origin}/invite/${token}`

function client() {
  if (!supabase) throw new Error('Workspaces are not configured.')
  return supabase
}

function assertOk(error: { code?: string; message: string } | null) {
  if (error) throw new Error(friendlyMessage(error))
}

export async function listMyWorkspaces(userId: string): Promise<Workspace[]> {
  const { data, error } = await client().from('workspace_members').select('role, workspace:workspaces(id,kind,name)').eq('user_id', userId)
  assertOk(error)
  return toWorkspaces((data ?? []) as unknown as MembershipRow[])
}

export async function createBusinessWorkspace(name: string): Promise<string> {
  const { data, error } = await client().rpc('create_business_workspace', { p_name: name })
  assertOk(error)
  return data as string
}

export async function renameWorkspace(workspaceId: string, name: string) {
  assertOk((await client().rpc('rename_business_workspace', { p_workspace_id: workspaceId, p_name: name })).error)
}

export async function listMembers(workspaceId: string): Promise<Member[]> {
  const { data, error } = await client().rpc('workspace_member_directory', { p_workspace_id: workspaceId })
  assertOk(error)
  return (data ?? []) as Member[]
}

export async function listInvitations(workspaceId: string): Promise<Invitation[]> {
  const { data, error } = await client().from('workspace_invitations').select('id,email,role,token,created_at,expires_at').eq('workspace_id', workspaceId).order('created_at', { ascending: false })
  assertOk(error)
  return (data ?? []) as Invitation[]
}

/** Returns the invitation token. Nothing is emailed; the inviter shares the link. */
export async function inviteMember(workspaceId: string, email: string, role: InviteRole): Promise<string> {
  const { data, error } = await client().rpc('invite_to_workspace', { p_workspace_id: workspaceId, p_email: email, p_role: role })
  assertOk(error)
  return data as string
}

export async function revokeInvitation(invitationId: string) {
  assertOk((await client().rpc('revoke_workspace_invitation', { p_invitation_id: invitationId })).error)
}

export async function acceptInvitation(token: string): Promise<string> {
  const { data, error } = await client().rpc('accept_workspace_invitation', { p_token: token })
  assertOk(error)
  return data as string
}

export async function changeMemberRole(workspaceId: string, userId: string, role: InviteRole) {
  assertOk((await client().rpc('change_member_role', { p_workspace_id: workspaceId, p_user_id: userId, p_role: role })).error)
}

export async function removeMember(workspaceId: string, userId: string) {
  assertOk((await client().rpc('remove_workspace_member', { p_workspace_id: workspaceId, p_user_id: userId })).error)
}

export async function transferOwnership(workspaceId: string, newOwnerId: string) {
  assertOk((await client().rpc('transfer_workspace_ownership', { p_workspace_id: workspaceId, p_new_owner: newOwnerId })).error)
}

export async function deleteWorkspace(workspaceId: string) {
  assertOk((await client().rpc('delete_business_workspace', { p_workspace_id: workspaceId })).error)
}
