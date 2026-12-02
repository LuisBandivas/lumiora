import { supabase } from '../auth/supabaseClient'
import { GALLERY_PAGE_SIZE, type GalleryCreation, type GalleryCursor, type SaveDestination } from '../gallery/galleryApi'
import { can, type WorkspaceRole } from '../../platform/workspaces/permissions'
import { friendlyMessage, type Workspace } from '../../platform/workspaces/workspacesApi'

export type EventStatus = 'active' | 'archived'
export interface BusinessEvent {
  id: string
  workspace_id: string
  name: string
  event_date: string | null
  client_name: string | null
  status: EventStatus
  created_at: string
  /** Replaces the workspace welcome message on this event's client link. */
  welcome_message?: string | null
}
/** `welcomeMessage` is set only when editing; leaving it out changes nothing. */
export interface EventInput { name: string; date: string | null; clientName: string | null; welcomeMessage?: string | null }
export interface EventPage { items: GalleryCreation[]; next: GalleryCursor | null }
export interface SaveOption { id: string; label: string; destination: SaveDestination }

function client() {
  if (!supabase) throw new Error('Events are not configured.')
  return supabase
}

function assertOk(error: { code?: string; message: string } | null) {
  if (error) throw new Error(friendlyMessage(error))
}

/** One keyset page: fetching one extra row tells us whether another page exists. */
export function toPage(rows: GalleryCreation[], pageSize = GALLERY_PAGE_SIZE): EventPage {
  const items = rows.slice(0, pageSize)
  const last = items[items.length - 1]
  return { items, next: rows.length > pageSize && last ? { created_at: last.created_at, id: last.id } : null }
}

/** "12 Dec 2026", or an empty string when the event has no date. */
export function formatEventDate(date: string | null): string {
  if (!date) return ''
  const [year, month, day] = date.split('-').map(Number)
  return new Date(year, month - 1, day).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' })
}

/** My gallery as a save choice. Without the personal workspace id, saving falls back to the older per-person path. */
export const personalOption = (personalWorkspaceId?: string): SaveOption => ({
  id: 'personal', label: 'My gallery', destination: personalWorkspaceId ? { kind: 'personal', workspaceId: personalWorkspaceId } : { kind: 'personal' },
})

/**
 * The "Save to" choices: My gallery always, then each active event in a workspace where the person may upload
 * (owners, admins and operators). Viewers and archived events never appear.
 */
export function buildSaveOptions(
  workspaces: Pick<Workspace, 'id' | 'name' | 'role'>[],
  events: Pick<BusinessEvent, 'id' | 'workspace_id' | 'name' | 'status'>[],
  folderIds: Map<string, string>,
  personalWorkspaceId?: string,
): SaveOption[] {
  const roleOf = new Map<string, WorkspaceRole>(workspaces.map((workspace) => [workspace.id, workspace.role]))
  const nameOf = new Map(workspaces.map((workspace) => [workspace.id, workspace.name]))
  const options: SaveOption[] = [personalOption(personalWorkspaceId)]
  for (const event of events) {
    const folderId = folderIds.get(event.id)
    if (event.status !== 'active' || !folderId || !can(roleOf.get(event.workspace_id), 'content.write')) continue
    options.push({ id: event.id, label: `${event.name} · ${nameOf.get(event.workspace_id) ?? 'Business'}`, destination: { kind: 'event', workspaceId: event.workspace_id, folderId } })
  }
  return options
}

export async function listEvents(workspaceId: string): Promise<BusinessEvent[]> {
  const { data, error } = await client().from('events').select('id,workspace_id,name,event_date,client_name,status,created_at,welcome_message')
    .eq('workspace_id', workspaceId).order('event_date', { ascending: false, nullsFirst: false }).order('created_at', { ascending: false })
  assertOk(error)
  return (data ?? []) as BusinessEvent[]
}

/** Active events across several workspaces, with the id of each event's gallery folder (needed to save into it). */
export async function listSaveTargets(workspaceIds: string[]): Promise<{ events: BusinessEvent[]; folderIds: Map<string, string> }> {
  if (workspaceIds.length === 0) return { events: [], folderIds: new Map() }
  const events = await client().from('events').select('id,workspace_id,name,event_date,client_name,status,created_at')
    .in('workspace_id', workspaceIds).eq('status', 'active').order('created_at', { ascending: false })
  assertOk(events.error)
  const list = (events.data ?? []) as BusinessEvent[]
  if (list.length === 0) return { events: [], folderIds: new Map() }
  const folders = await client().from('gallery_folders').select('id,event_id').in('event_id', list.map((event) => event.id))
  assertOk(folders.error)
  const folderIds = new Map<string, string>()
  for (const row of (folders.data ?? []) as { id: string; event_id: string }[]) folderIds.set(row.event_id, row.id)
  return { events: list, folderIds }
}

export async function eventFolderId(eventId: string): Promise<string> {
  const { data, error } = await client().from('gallery_folders').select('id').eq('event_id', eventId).single()
  assertOk(error)
  return (data as { id: string }).id
}

export async function createEvent(workspaceId: string, input: EventInput): Promise<string> {
  const { data, error } = await client().rpc('create_event', { p_workspace_id: workspaceId, p_name: input.name, p_event_date: input.date, p_client_name: input.clientName })
  assertOk(error)
  return data as string
}

export async function updateEvent(eventId: string, input: EventInput) {
  assertOk((await client().rpc('update_event', { p_event_id: eventId, p_name: input.name, p_event_date: input.date, p_client_name: input.clientName })).error)
  if (input.welcomeMessage !== undefined) await setEventMessage(eventId, input.welcomeMessage)
}

export async function setEventMessage(eventId: string, message: string | null) {
  assertOk((await client().rpc('set_event_message', { p_event_id: eventId, p_message: message })).error)
}

export async function setEventStatus(eventId: string, status: EventStatus) {
  assertOk((await client().rpc('set_event_status', { p_event_id: eventId, p_status: status })).error)
}

export async function deleteEvent(eventId: string) {
  assertOk((await client().rpc('delete_event', { p_event_id: eventId })).error)
}

export async function listEventPhotos(eventId: string, cursor?: GalleryCursor | null): Promise<EventPage> {
  const { data, error } = await client().rpc('event_gallery_page', {
    p_event_id: eventId, p_before_at: cursor?.created_at ?? null, p_before_id: cursor?.id ?? null, p_limit: GALLERY_PAGE_SIZE + 1,
  })
  assertOk(error)
  return toPage((data ?? []) as GalleryCreation[])
}

/** One active share link in a workspace, described for people: which event or photo it opens. */
export interface WorkspaceLink { token: string; createdAt: string; kind: 'event' | 'photo'; name: string; archived: boolean }
interface ShareRow { token: string; created_at: string; folder_id: string | null; creation_id: string | null }

/** Turns share rows and the things they point at into labelled links, newest first. */
export function composeLinks(
  shares: ShareRow[],
  folders: { id: string; name: string; event_id: string | null }[],
  events: { id: string; status: EventStatus }[],
  creations: { id: string; title: string }[],
): WorkspaceLink[] {
  const folderById = new Map(folders.map((folder) => [folder.id, folder]))
  const eventById = new Map(events.map((event) => [event.id, event]))
  const creationById = new Map(creations.map((creation) => [creation.id, creation]))
  return [...shares]
    .sort((a, b) => b.created_at.localeCompare(a.created_at))
    .map((share): WorkspaceLink => {
      if (share.creation_id) return { token: share.token, createdAt: share.created_at, kind: 'photo', name: creationById.get(share.creation_id)?.title ?? 'A photo', archived: false }
      const folder = share.folder_id ? folderById.get(share.folder_id) : undefined
      const event = folder?.event_id ? eventById.get(folder.event_id) : undefined
      return { token: share.token, createdAt: share.created_at, kind: 'event', name: folder?.name ?? 'An event gallery', archived: event?.status === 'archived' }
    })
}

/** Every active share link in a workspace. Only owners and admins can read these. */
export async function listWorkspaceLinks(workspaceId: string): Promise<WorkspaceLink[]> {
  const shares = await client().from('gallery_shares').select('token,created_at,folder_id,creation_id').eq('workspace_id', workspaceId).order('created_at', { ascending: false })
  assertOk(shares.error)
  const rows = (shares.data ?? []) as ShareRow[]
  const folderIds = [...new Set(rows.map((row) => row.folder_id).filter((id): id is string => !!id))]
  const creationIds = [...new Set(rows.map((row) => row.creation_id).filter((id): id is string => !!id))]
  const folders = folderIds.length ? await client().from('gallery_folders').select('id,name,event_id').in('id', folderIds) : { data: [], error: null }
  assertOk(folders.error)
  const folderRows = (folders.data ?? []) as { id: string; name: string; event_id: string | null }[]
  const eventIds = folderRows.map((folder) => folder.event_id).filter((id): id is string => !!id)
  const events = eventIds.length ? await client().from('events').select('id,status').in('id', eventIds) : { data: [], error: null }
  assertOk(events.error)
  const creations = creationIds.length ? await client().from('gallery_creations').select('id,title').in('id', creationIds) : { data: [], error: null }
  assertOk(creations.error)
  return composeLinks(rows, folderRows, (events.data ?? []) as { id: string; status: EventStatus }[], (creations.data ?? []) as { id: string; title: string }[])
}

/** The client link for an event gallery, if one exists. Only owners and admins can see these. */
export async function eventShareToken(folderId: string): Promise<string | null> {
  const { data, error } = await client().from('gallery_shares').select('token').eq('folder_id', folderId).maybeSingle()
  assertOk(error)
  return (data as { token: string } | null)?.token ?? null
}
