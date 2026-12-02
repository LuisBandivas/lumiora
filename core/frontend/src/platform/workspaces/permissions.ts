// UI hints only. The database is the authority: every action is re-checked by Postgres
// (role_permits and the workspace functions), so a stale or tampered client cannot do more.
export type WorkspaceRole = 'owner' | 'admin' | 'operator' | 'viewer'
export type InviteRole = Exclude<WorkspaceRole, 'owner'>
export type WorkspaceAction =
  | 'workspace.delete' | 'workspace.transfer' | 'members.manage' | 'branding.manage'
  | 'events.manage' | 'events.run' | 'galleries.manage' | 'content.write' | 'content.read'

const PERMITS: Record<WorkspaceRole, readonly WorkspaceAction[]> = {
  owner: ['workspace.delete', 'workspace.transfer', 'members.manage', 'branding.manage', 'events.manage', 'events.run', 'galleries.manage', 'content.write', 'content.read'],
  admin: ['members.manage', 'branding.manage', 'events.manage', 'events.run', 'galleries.manage', 'content.write', 'content.read'],
  operator: ['events.run', 'content.write', 'content.read'],
  viewer: ['content.read'],
}

export const can = (role: WorkspaceRole | null | undefined, action: WorkspaceAction) =>
  role ? PERMITS[role].includes(action) : false

/** Roles the caller may grant when inviting or changing a member. Owners grant any non-owner role; admins only operator and viewer. */
export function assignableRoles(caller: WorkspaceRole | null | undefined): InviteRole[] {
  if (caller === 'owner') return ['admin', 'operator', 'viewer']
  if (caller === 'admin') return ['operator', 'viewer']
  return []
}

/** Whether the caller may change or remove a member holding `target`. Nobody manages the owner. */
export function canManageMember(caller: WorkspaceRole | null | undefined, target: WorkspaceRole): boolean {
  if (caller === 'owner') return target !== 'owner'
  if (caller === 'admin') return target === 'operator' || target === 'viewer'
  return false
}

/** Owners and admins delete any photo in an event; operators only the ones they saved themselves; viewers none. */
export function canDeletePhoto(role: WorkspaceRole | null | undefined, userId: string, uploaderId: string | undefined): boolean {
  if (can(role, 'galleries.manage')) return true
  return can(role, 'content.write') && uploaderId !== undefined && uploaderId === userId
}

export const ROLE_LABELS: Record<WorkspaceRole, string> = {
  owner: 'Owner', admin: 'Admin', operator: 'Operator', viewer: 'Viewer',
}

export const ROLE_SUMMARIES: Record<WorkspaceRole, string> = {
  owner: 'Everything, including deleting the workspace and transferring ownership.',
  admin: 'Manages the team, branding and events. Cannot delete the workspace or manage other admins.',
  operator: 'Runs events and uploads photos. Cannot manage the team or branding.',
  viewer: 'Can view events and galleries. Cannot change anything.',
}
