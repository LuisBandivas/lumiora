import { supabase } from '../auth/supabaseClient'

export type AssetKind = 'background' | 'sticker'
export interface CustomAsset { id: string; kind: AssetKind; name: string; path: string; mime_type: string; created_at: string }
const BUCKET = 'custom-assets'

function client() {
  if (!supabase) throw new Error('Online assets are not configured.')
  return supabase
}
function check(error: { message: string } | null) { if (error) throw new Error(error.message) }

export async function listCustomAssets(): Promise<CustomAsset[]> {
  const { data, error } = await client().from('custom_assets').select('id,kind,name,path,mime_type,created_at').order('created_at', { ascending: false })
  check(error)
  return (data ?? []) as CustomAsset[]
}

export async function uploadCustomAsset(file: File, kind: AssetKind) {
  if (!['image/png', 'image/webp'].includes(file.type)) throw new Error('Use a PNG or WebP image.')
  if (file.size > 5 * 1024 * 1024) throw new Error('Custom images must be 5 MB or smaller.')
  const image = await createImageBitmap(file)
  try {
    if (image.width > 4096 || image.height > 4096) throw new Error('Custom images must be at most 4096 pixels on each side.')
  } finally { image.close() }
  const { data: auth, error: authError } = await client().auth.getUser()
  check(authError)
  if (!auth.user) throw new Error('Sign in to upload a custom image.')
  const id = crypto.randomUUID()
  const path = `${auth.user.id}/${id}.${file.type === 'image/png' ? 'png' : 'webp'}`
  const { error: rowError } = await client().from('custom_assets').insert({ id, owner_id: auth.user.id, kind, name: file.name.slice(0, 80), path, mime_type: file.type, byte_size: file.size })
  check(rowError)
  try {
    check((await client().storage.from(BUCKET).upload(path, file, { contentType: file.type, upsert: false })).error)
  } catch (error) {
    await client().from('custom_assets').delete().eq('id', id)
    throw error
  }
}

export async function assetUrl(asset: CustomAsset) {
  const { data, error } = await client().storage.from(BUCKET).createSignedUrl(asset.path, 3600)
  check(error)
  if (!data) throw new Error('Could not load custom image.')
  return data.signedUrl
}
