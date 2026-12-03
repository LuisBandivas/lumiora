import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { ConfirmDialog } from '../gallery/Dialogs'
import { can } from '../../platform/workspaces/permissions'
import type { Workspace } from '../../platform/workspaces/workspacesApi'
import { addDomain, checkDomain, getDomain, removeDomain, type CustomDomain } from './domainsApi'
import { challengeName, CNAME_TARGET, hostProblem, normalizeHost } from './domainLogic'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

type Notice = { tone: 'ok' | 'error'; text: string }

function Record({ type, name, value }: { type: string; name: string; value: string }) {
  return (
    <tr className="align-top">
      <th scope="row" className="py-2 pr-3 text-left font-medium">{type}</th>
      <td className="py-2 pr-3 font-mono text-xs break-all">{name}</td>
      <td className="py-2"><Input readOnly aria-label={`${type} record value`} value={value} onFocus={(event) => event.currentTarget.select()} className="w-full font-mono text-xs" /></td>
    </tr>
  )
}

/** One custom domain per business: add it, publish two DNS records, check, and remove it if it is no longer wanted. */
export function DomainPanel({ workspace }: { workspace: Workspace }) {
  const manages = can(workspace.role, 'branding.manage')
  const [domain, setDomain] = useState<CustomDomain | null | undefined>(undefined)
  const [loadError, setLoadError] = useState('')
  const [reloadTick, setReloadTick] = useState(0)
  const [input, setInput] = useState('')
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)
  const [confirmRemove, setConfirmRemove] = useState(false)

  useEffect(() => {
    if (!manages) return
    let active = true
    getDomain(workspace.id)
      .then((row) => { if (active) { setDomain(row); setLoadError('') } })
      .catch((reason: unknown) => { if (active) setLoadError(reason instanceof Error ? reason.message : 'Could not load the custom domain.') })
    return () => { active = false }
  }, [manages, workspace.id, reloadTick])

  const reload = useCallback(() => setReloadTick((tick) => tick + 1), [])

  if (!manages) {
    return (
      <section aria-labelledby="domain-heading">
        <h2 id="domain-heading" className="text-xl">Custom domain</h2>
        <p className="mt-2 text-sm text-muted-foreground">Only owners and admins can manage the custom domain.</p>
      </section>
    )
  }
  if (loadError) {
    return (
      <section aria-labelledby="domain-heading" role="alert">
        <h2 id="domain-heading" className="text-xl">Custom domain</h2>
        <p className="mt-2 text-sm text-muted-foreground">{loadError}</p>
        <Button type="button" onClick={reload} className="mt-3">Try again</Button>
      </section>
    )
  }
  if (domain === undefined) return <p role="status" className="text-sm text-muted-foreground">Loading custom domain…</p>

  async function run(work: () => Promise<void>) {
    setBusy(true)
    setNotice(null)
    try { await work() } catch (error) { setNotice({ tone: 'error', text: error instanceof Error ? error.message : 'Something went wrong. Please try again.' }) } finally { setBusy(false) }
  }

  const host = normalizeHost(input)
  const problem = input.trim() ? hostProblem(host) : null
  const add = (event: FormEvent) => {
    event.preventDefault()
    if (hostProblem(host)) return
    void run(async () => { await addDomain(workspace.id, host); setInput(''); setDomain(await getDomain(workspace.id)) })
  }
  const check = () => void run(async () => {
    const result = await checkDomain(workspace.id)
    setDomain(await getDomain(workspace.id))
    // A check that finds a record missing is guidance, not a failure of the app.
    setNotice({ tone: 'ok', text: result.status === 'verified' ? 'Verified. Client links now use this address.' : result.message })
  })
  const remove = () => {
    setConfirmRemove(false)
    void run(async () => { await removeDomain(workspace.id); setDomain(null) })
  }

  return (
    <section aria-labelledby="domain-heading">
      <h2 id="domain-heading" className="text-xl">Custom domain</h2>
      <p className="mt-1 text-sm text-muted-foreground">Serve client links from your own address, such as photos.yourstudio.com. Only your clients&apos; shared galleries load there, never your workspace.</p>

      {notice && <p role={notice.tone === 'error' ? 'alert' : 'status'} className={`mt-3 rounded-xl border px-4 py-3 text-sm ${notice.tone === 'error' ? 'border-destructive/30 bg-destructive/10 text-destructive' : 'border-line bg-surface text-ink'}`}>{notice.text}</p>}

      {domain === null ? (
        <form onSubmit={add} className="mt-4 flex flex-wrap items-end gap-2">
          <label className="min-w-0 flex-1 text-sm font-medium">Address
            <Input value={input} onChange={(event) => setInput(event.target.value)} placeholder="photos.yourstudio.com" spellCheck={false} autoCapitalize="none" aria-invalid={Boolean(problem)} aria-describedby="domain-help" className="mt-1 w-full" />
          </label>
          <Button size="lg" type="submit" disabled={busy || Boolean(hostProblem(host))}>Add domain</Button>
          <p id="domain-help" className={`w-full text-sm ${problem ? 'text-destructive' : 'text-muted-foreground'}`}>{problem ?? 'A subdomain of a domain you control. You will add two DNS records to prove it.'}</p>
        </form>
      ) : (
        <div className="mt-4">
          <p className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-sm">{domain.host}</span>
            <span className={`rounded-full border px-2 py-0.5 text-xs font-medium ${domain.status === 'verified' ? 'border-sage/40 bg-sage/10 text-sage' : 'border-line bg-surface text-muted-foreground'}`}>{domain.status === 'verified' ? 'Verified' : 'Not verified yet'}</span>
          </p>

          {domain.status === 'verified' ? (
            <p className="mt-2 text-sm text-muted-foreground">Client links in this workspace now use {domain.host}. The Ephemora address keeps working for the same links. If the address does not open yet, it still has to be connected to Ephemora&apos;s hosting; that is done by the Ephemora team.</p>
          ) : (
            <>
              <p className="mt-2 text-sm text-muted-foreground">Add these two records at your DNS provider, then choose Check now. DNS changes can take a few minutes to appear.</p>
              {domain.lastError && <p className="mt-2 text-sm text-destructive">{domain.lastError}</p>}
              <table className="mt-3 w-full text-sm">
                <thead className="text-left text-xs uppercase tracking-wide text-muted-foreground"><tr><th className="pr-3 font-medium">Type</th><th className="pr-3 font-medium">Name</th><th className="font-medium">Value</th></tr></thead>
                <tbody>
                  <Record type="TXT" name={challengeName(domain.host)} value={domain.challenge} />
                  <Record type="CNAME" name={domain.host} value={CNAME_TARGET} />
                </tbody>
              </table>
            </>
          )}

          <div className="mt-3 flex flex-wrap gap-2">
            <Button type="button" onClick={check} disabled={busy}>{domain.status === 'verified' ? 'Check again' : busy ? 'Checking…' : 'Check now'}</Button>
            <Button variant="destructive-outline" type="button" onClick={() => setConfirmRemove(true)} disabled={busy}>Remove domain…</Button>
          </div>
        </div>
      )}

      {confirmRemove && domain && (
        <ConfirmDialog title={`Remove ${domain.host}?`} description="Client links stop working on this address straight away. They keep working on the Ephemora address. You can add a domain again later." confirmLabel="Remove domain" danger onClose={() => setConfirmRemove(false)} onConfirm={remove} />
      )}
    </section>
  )
}
