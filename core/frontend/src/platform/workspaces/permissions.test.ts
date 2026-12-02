import { describe, expect, it } from 'vitest'
import { assignableRoles, can, canManageMember, type WorkspaceAction, type WorkspaceRole } from './permissions'

describe('can', () => {
  it('matches the database permission table', () => {
    const expected: Record<WorkspaceRole, WorkspaceAction[]> = {
      owner: ['workspace.delete', 'workspace.transfer', 'members.manage', 'branding.manage', 'events.manage', 'events.run', 'galleries.manage', 'content.write', 'content.read'],
      admin: ['members.manage', 'branding.manage', 'events.manage', 'events.run', 'galleries.manage', 'content.write', 'content.read'],
      operator: ['events.run', 'content.write', 'content.read'],
      viewer: ['content.read'],
    }
    const all = expected.owner
    for (const role of Object.keys(expected) as WorkspaceRole[]) {
      for (const action of all) expect(can(role, action)).toBe(expected[role].includes(action))
    }
  })

  it('denies everything without a role', () => {
    expect(can(null, 'content.read')).toBe(false)
    expect(can(undefined, 'members.manage')).toBe(false)
  })

  it('keeps destructive powers with the owner', () => {
    expect(can('admin', 'workspace.delete')).toBe(false)
    expect(can('admin', 'workspace.transfer')).toBe(false)
  })
})

describe('assignableRoles', () => {
  it('lets owners grant any non-owner role', () => expect(assignableRoles('owner')).toEqual(['admin', 'operator', 'viewer']))
  it('limits admins to operator and viewer', () => expect(assignableRoles('admin')).toEqual(['operator', 'viewer']))
  it('gives operators, viewers and non-members nothing', () => {
    expect(assignableRoles('operator')).toEqual([])
    expect(assignableRoles('viewer')).toEqual([])
    expect(assignableRoles(null)).toEqual([])
  })
})

describe('canManageMember', () => {
  it('lets the owner manage everyone but the owner', () => {
    expect(canManageMember('owner', 'admin')).toBe(true)
    expect(canManageMember('owner', 'operator')).toBe(true)
    expect(canManageMember('owner', 'owner')).toBe(false)
  })
  it('lets admins manage operators and viewers only', () => {
    expect(canManageMember('admin', 'operator')).toBe(true)
    expect(canManageMember('admin', 'viewer')).toBe(true)
    expect(canManageMember('admin', 'admin')).toBe(false)
    expect(canManageMember('admin', 'owner')).toBe(false)
  })
  it('lets nobody else manage anyone', () => {
    expect(canManageMember('operator', 'viewer')).toBe(false)
    expect(canManageMember('viewer', 'viewer')).toBe(false)
    expect(canManageMember(null, 'viewer')).toBe(false)
  })
})
