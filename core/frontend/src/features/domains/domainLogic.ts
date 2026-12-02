/** Where a custom domain's CNAME must point. Must match the verify-domain function's DOMAIN_CNAME_TARGET. */
export const CNAME_TARGET: string = import.meta.env.VITE_DOMAIN_CNAME_TARGET || 'cname.vercel-dns.com'

/** The link a client opens: on the business's verified domain when it has one, otherwise on the current address. */
export const shareUrl = (token: string, origin: string, customHost: string | null) =>
  `${customHost ? `https://${customHost}` : origin}/share/${token}`

/** Lower-case, and drop a pasted scheme, path or query, so "https://Photos.Studio.com/" becomes "photos.studio.com". */
export const normalizeHost = (input: string) =>
  input.trim().toLowerCase().replace(/^[a-z]+:\/\//, '').replace(/[/?#].*$/, '')

export const challengeName = (host: string) => `_ephemora-challenge.${host}`

const BLOCKED = /(^|\.)(vercel\.app|vercel\.dev|supabase\.co|supabase\.in|localhost|local|internal|invalid|example|test)$/
const SUBDOMAIN = /^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.){2,}[a-z]{2,63}$/

/** Early feedback that mirrors the database rule, so a mistake shows before anything is sent. Null means acceptable. */
export function hostProblem(host: string): string | null {
  if (!host) return 'Enter the address you want to use, such as photos.yourstudio.com.'
  if (BLOCKED.test(host)) return 'That address cannot be used. Choose a subdomain of a domain you own.'
  if (!SUBDOMAIN.test(host)) {
    return /^([a-z0-9-]+\.)[a-z]{2,63}$/.test(host)
      ? 'Use a subdomain such as photos.yourstudio.com, not the main domain.'
      : 'Enter only the address, such as photos.yourstudio.com (no port or path).'
  }
  return null
}
