import { useCallback, useEffect, useRef, useState } from 'react'
import {
  cachedUrl, createFolder, deleteCreation, deleteFolder, getOverview, listCreations, listShares, moveCreation, renameFolder, shareTarget, signedUrls, stopSharing,
  type GalleryCreation, type GalleryCursor, type GalleryFolderSummary, type GalleryOverview, type GalleryScope, type GalleryShare,
} from './galleryApi'

const NO_ITEMS: GalleryCreation[] = []
const EMPTY_OVERVIEW:GalleryOverview = { total: 0, unfiled: 0, folders: [] }
const messageOf = (error: unknown, fallback: string) => error instanceof Error ? error.message : fallback

interface Listing { key: string; items: GalleryCreation[]; next: GalleryCursor | null; error: string }

function useDebounced<T>(value: T, ms: number) {
  const [debounced, setDebounced] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => -setDebounced(value), ms)
    return () => window.clearTimeout(timer)
  }, [value, ms])
  return debounced
}

/** Counts shift when an image is added to, removed from, or moved between buckets. */
function shiftCounts(overview: GalleryOverview, folderId: string | null, delta: number): GalleryOverview {
  return folderId
    ? { ...overview, folders: overview.folders.map((entry) => entry.id === folderId ? { ...entry, count: Math.max(0, entry.count + delta) } : entry) }
    : { ...overview, unfiled: Math.max(0, overview.unfiled + delta) }
}

export function useGallery(enabled: boolean, personalWorkspaceId: string | null) {
  const [overview, setOverview] = useState(EMPTY_OVERVIEW)
  const [overviewReady, setOverviewReady] = useState(false)
  const [shares, setShares] = useState<GalleryShare[]>([])
  const [scope, setScope] = useState<GalleryScope>('all')
  const [search, setSearch] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [listing, setListing] = useState<Listing | null>(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [urls, setUrls] = useState<Record<string, string>>({})
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState('')
  const debouncedSearch = useDebounced(search.trim(), 300)
  const key = `${scope}\u0000${debouncedSearch}\u0000${reloadTick}`
  const keyRef = useRef(key)
  useEffect(() => { keyRef.current = key }, [key])

  // The listing is "loading" whenever it belongs to a different query than the current one.
  const loading = enabled && listing?.key !== key
  const items = listing?.key === key ? listing.items : NO_ITEMS
  const next = listing?.key === key ? listing.next : null
  const listError = listing?.key === key ? listing.error : ''

  useEffect(() => {
    if (!enabled) return
    const controller = new AbortController()
    listCreations({ scope, search: debouncedSearch }, controller.signal)
      .then((page) => setListing({ key, items: page.items, next: page.next, error: '' }))
      .catch((error: unknown) => { if (!controller.signal.aborted) setListing({ key, items: [], next: null, error: messageOf(error, 'Could not load your gallery.') }) })
    return () => controller.abort()
  }, [enabled, key, scope, debouncedSearch])

  useEffect(() => {
    if (!enabled) return
    let active = true
    Promise.all([getOverview(), listShares(personalWorkspaceId)])
      .then(([nextOverview, nextShares]) => { if (active) { setOverview(nextOverview); setShares(nextShares); setOverviewReady(true) } })
      .catch((error: unknown) => { if (active) { setNotice(messageOf(error, 'Could not load your folders.')); setOverviewReady(true) } })
    return () => { active = false }
  }, [enabled, reloadTick, personalWorkspaceId])

  // Sign thumbnails for whatever was just listed, in one batch request.
  useEffect(() => {
    const missing = items.filter((item) => !cachedUrl(item.thumbnail_path)).map((item) => item.thumbnail_path)
    if (!missing.length) return
    let active = true
    void signedUrls(missing).then((signed) => {
      if (active && signed.size) setUrls((current) => ({ ...current, ...Object.fromEntries(signed) }))
    })
    return () => { active = false }
  }, [items])

  const urlFor = (path: string) => urls[path] ?? cachedUrl(path)

  const loadMore = useCallback(async () => {
    if (!next || loadingMore) return
    const startedWith = keyRef.current
    setLoadingMore(true)
    try {
      const page = await listCreations({ scope, search: debouncedSearch, cursor: next })
      if (keyRef.current !== startedWith) return
      setListing((current) => {
        if (!current || current.key !== startedWith) return current
        const seen = new Set(current.items.map((item) => item.id))
        return { ...current, items: [...current.items, ...page.items.filter((item) => !seen.has(item.id))], next: page.next }
      })
    } catch (error) { setNotice(messageOf(error, 'Could not load more images.')) }
    finally { setLoadingMore(false) }
  }, [next, loadingMore, scope, debouncedSearch])

  const patchItems = (update: (current: GalleryCreation[]) => GalleryCreation[]) =>
    setListing((current) => current ? { ...current, items: update(current.items) } : current)

  async function act<T>(action: () => Promise<T>): Promise<T | undefined> {
    setBusy(true)
    setNotice('')
    try { return await action() }
    catch (error) { setNotice(messageOf(error, 'That action failed.')) }
    finally { setBusy(false) }
  }

  const sharedFor = (creationId: string | null, folderId: string | null) =>
    shares.find((share) => creationId ? share.creation_id === creationId : share.folder_id === folderId)

  return {
    overview, overviewReady, shares, scope, search, items, hasMore: !!next, loading, loadingMore, listError, busy, notice, urlFor,
    setSearch, setNotice, loadMore, sharedFor,
    selectScope: (value: GalleryScope) => { setScope(value); setSearch('') },
    retry: () => setReloadTick((tick) => tick + 1),

    addFolder: (name: string) => act(async () => {
      const folder = await createFolder(name)
      setOverview((current) => ({ ...current, folders: [...current.folders, folder] }))
      return folder as GalleryFolderSummary
    }),
    renameFolder: (id: string, name: string) => act(async () => {
      await renameFolder(id, name.trim())
      setOverview((current) => ({ ...current, folders: current.folders.map((entry) => entry.id === id ? { ...entry, name: name.trim() } : entry) }))
    }),
    removeFolder: (id: string) => act(async () => {
      const count = overview.folders.find((entry) => entry.id === id)?.count ?? 0
      await deleteFolder(id)
      setOverview((current) => ({ ...current, unfiled: current.unfiled + count, folders: current.folders.filter((entry) => entry.id !== id) }))
      setShares((current) => current.filter((share) => share.folder_id !== id))
      if (scope === id) setScope('all')
      else patchItems((current) => current.map((item) => item.folder_id === id ? { ...item, folder_id: null } : item))
    }),
    moveImage: (item: GalleryCreation, folderId: string | null) => act(async () => {
      await moveCreation(item.id, folderId)
      setOverview((current) => shiftCounts(shiftCounts(current, item.folder_id, -1), folderId, 1))
      const stays = scope === 'all' || (scope === 'unfiled' ? folderId === null : scope === folderId)
      patchItems((current) => stays ? current.map((entry) => entry.id === item.id ? { ...entry, folder_id: folderId } : entry) : current.filter((entry) => entry.id !== item.id))
    }),
    removeImage: (item: GalleryCreation) => act(async () => {
      await deleteCreation(item)
      setOverview((current) => ({ ...shiftCounts(current, item.folder_id, -1), total: Math.max(0, current.total - 1) }))
      setShares((current) => current.filter((share) => share.creation_id !== item.id))
      patchItems((current) => current.filter((entry) => entry.id !== item.id))
      return true
    }),
    share: (creationId: string | null, folderId: string | null) => act(async () => {
      const created = await shareTarget(creationId, folderId)
      setShares((current) => [...current, created])
    }),
    unshare: (token: string) => act(async () => {
      await stopSharing(token)
      setShares((current) => current.filter((share) => share.token !== token))
    }),
    run: act,
  }
}
