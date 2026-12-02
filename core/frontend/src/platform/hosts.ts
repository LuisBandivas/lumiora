const configured = (import.meta.env.VITE_APP_HOSTS ?? '').split(',').map((entry: string) => entry.trim().toLowerCase()).filter(Boolean)

/**
 * Whether a hostname is Ephemora's own (local development, a Vercel deployment, or a configured extra host). Any other
 * host is a business's custom domain, which serves client share pages and nothing else.
 */
export function isAppHost(hostname: string, extras: string[] = configured): boolean {
  const host = hostname.toLowerCase()
  return host === 'localhost' || host === '127.0.0.1' || host.endsWith('.vercel.app') || extras.includes(host)
}
