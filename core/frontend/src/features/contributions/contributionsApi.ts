import { supabase } from '../auth/supabaseClient'
import type { GalleryCreation } from '../gallery/galleryApi'
import { friendlyMessage } from '../../platform/workspaces/workspacesApi'
import type { Visibility } from './contributionLogic'

export interface ContributionSettings {
  event_id: string
  token: string
  enabled: boolean
  event_cap: number
  expires_at: string
  participants_can_delete: boolean
  approve_first: boolean
  visibility: Visibility
}

/** What the host form sends. A null cap or expiry keeps the current value, or the platform default the first time. */
export interface ContributionInput {
  enabled: boolean
  eventCap: number | null
  expiresAt: string | null
  participantsCanDelete: boolean
  approveFirst: boolean
  visibility: Visibility
}

export interface Participant { user_id: string; email: string; blocked: boolean; photo_count: number; joined_at: string }
export interface PhotoReport { id: string; creation_id: string; reason: string | null; created_at: string }
export interface ContributionLimits { max_photos_per_account: number; max_photo_bytes: number }

const PHOTO_COLUMNS = 'id,owner_id,title,template_id,folder_id,png_path,thumbnail_path,png_bytes,created_at'

function client() {
  if (!supabase) throw new Error('Guest photos are not configured.')
  return supabase
}

function assertOk(error: { code?: string; message: string } | null) {
  if (error) throw new Error(friendlyMessage(error))
}

/** The event's guest-photo settings, or null when they were never set up. Only owners and admins can read them. */
export async function getContributionSettings(eventId: string): Promise<ContributionSettings | null> {
  const { data, error } = await client().from('event_contributions')
    .select('event_id,token,enabled,event_cap,expires_at,participants_can_delete,approve_first,visibility').eq('event_id', eventId).maybeSingle()
  assertOk(error)
  return (data as ContributionSettings | null) ?? null
}

/** Saves the settings and returns the guest link's token (new on first use, the same afterwards). */
export async function saveContributionSettings(eventId: string, input: ContributionInput): Promise<string> {
  const { data, error } = await client().rpc('set_event_contributions', {
    p_event_id: eventId,
    p_enabled: input.enabled,
    p_event_cap: input.eventCap,
    p_expires_at: input.expiresAt,
    p_participants_can_delete: input.participantsCanDelete,
    p_approve_first: input.approveFirst,
    p_visibility: input.visibility,
  })
  assertOk(error)
  return data as string
}

/** A new guest link. Every copy of the old one stops working. */
export async function rotateContributionLink(eventId: string): Promise<string> {
  const { data, error } = await client().rpc('rotate_event_contribution_link', { p_event_id: eventId })
  assertOk(error)
  return data as string
}

export async function listParticipants(eventId: string): Promise<Participant[]> {
  const { data, error } = await client().rpc('event_participants_directory', { p_event_id: eventId })
  assertOk(error)
  return ((data ?? []) as Participant[]).map((row) => ({ ...row, photo_count: Number(row.photo_count) }))
}

export async function setParticipantBlocked(eventId: string, userId: string, blocked: boolean) {
  assertOk((await client().rpc('set_event_participant_blocked', { p_event_id: eventId, p_user_id: userId, p_blocked: blocked })).error)
}

/** Photos waiting for approval in this event's gallery, newest first. */
export async function listHeldPhotos(folderId: string): Promise<GalleryCreation[]> {
  const { data, error } = await client().from('gallery_creations').select(PHOTO_COLUMNS)
    .eq('folder_id', folderId).eq('review_status', 'pending').order('created_at', { ascending: false }).limit(60)
  assertOk(error)
  return (data ?? []) as GalleryCreation[]
}

/** Reports on photos in this event, each with the photo it points at. A report whose photo is gone is not listed. */
export async function listReportedPhotos(workspaceId: string, folderId: string): Promise<{ report: PhotoReport; photo: GalleryCreation }[]> {
  const reports = await client().from('creation_reports').select('id,creation_id,reason,created_at').eq('workspace_id', workspaceId).order('created_at', { ascending: false }).limit(60)
  assertOk(reports.error)
  const rows = (reports.data ?? []) as PhotoReport[]
  if (rows.length === 0) return []
  const photos = await client().from('gallery_creations').select(PHOTO_COLUMNS).eq('folder_id', folderId).in('id', [...new Set(rows.map((row) => row.creation_id))])
  assertOk(photos.error)
  const byId = new Map(((photos.data ?? []) as GalleryCreation[]).map((photo) => [photo.id, photo]))
  return rows.flatMap((report) => { const photo = byId.get(report.creation_id); return photo ? [{ report, photo }] : [] })
}

export async function approvePhoto(creationId: string) {
  assertOk((await client().rpc('approve_event_photo', { p_creation_id: creationId })).error)
}

export async function dismissReport(reportId: string) {
  assertOk((await client().rpc('dismiss_photo_report', { p_report_id: reportId })).error)
}

/**
 * The limits the upload function enforces, read from the function itself so this screen never states a different
 * number. Returns null when they cannot be read; the screen then simply leaves the sentence out.
 */
export async function fetchContributionLimits(token: string): Promise<ContributionLimits | null> {
  try {
    const base = import.meta.env.VITE_SUPABASE_URL
    const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY
    if (!base) return null
    const response = await fetch(`${base}/functions/v1/event-contribution?token=${encodeURIComponent(token)}`, { cache: 'no-store', headers: key ? { apikey: key } : {} })
    if (!response.ok) return null
    const body = await response.json() as { limits?: ContributionLimits }
    return body.limits ?? null
  } catch {
    return null
  }
}
