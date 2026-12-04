import { LuArrowLeft, LuTriangleAlert } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { LEGAL_IS_DRAFT, legalDocuments, remainingPlaceholders } from '../../features/legal/legalContent'

interface Props {
  document: 'terms' | 'privacy'
  onHome: () => void
  /** Switches to the other document without leaving the app. */
  onOpen: (document: 'terms' | 'privacy') => void
}

/** The Terms of Service and Privacy Policy, as plain readable pages outside the five-step journey. */
export function LegalPage({ document: id, onHome, onOpen }: Props) {
  const doc = legalDocuments[id]
  const other = id === 'terms' ? legalDocuments.privacy : legalDocuments.terms
  const open = remainingPlaceholders()

  return (
    <section aria-labelledby="legal-heading" className="mx-auto w-full max-w-3xl flex-1 px-4 py-10 sm:px-6 sm:py-14">
      <Button variant="ghost" size="sm" onClick={onHome} className="-ml-3 mb-4">
        <LuArrowLeft aria-hidden="true" />Back to Ephemora
      </Button>

      {LEGAL_IS_DRAFT && (
        <div role="note" className="mb-8 flex items-start gap-3 rounded-xl border border-primary/25 bg-blush/60 px-4 py-3 text-sm text-foreground">
          <LuTriangleAlert aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-primary" />
          <p>
            <strong className="font-medium">Draft for review.</strong> This text has not yet been reviewed by a lawyer and is not final.
            {open.length > 0 && <> Items in [square brackets] are still to be filled in: {open.join(', ')}.</>}
          </p>
        </div>
      )}

      <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Version {doc.version}</p>
      <h1 id="legal-heading" className="mt-2 text-4xl sm:text-5xl">{doc.title}</h1>
      <p className="mt-3 text-base text-muted-foreground">{doc.summary}</p>

      <div className="mt-10 flex flex-col gap-8">
        {doc.sections.map((section, index) => (
          <section key={section.heading} aria-labelledby={`legal-${id}-${index}`}>
            <h2 id={`legal-${id}-${index}`} className="text-2xl">{index + 1}. {section.heading}</h2>
            {section.paragraphs.map((text) => (
              <p key={text} className="mt-3 leading-relaxed text-foreground/90">{text}</p>
            ))}
            {section.bullets && (
              <ul className="mt-3 list-disc space-y-1.5 pl-6 leading-relaxed text-foreground/90">
                {section.bullets.map((text) => <li key={text}>{text}</li>)}
              </ul>
            )}
          </section>
        ))}
      </div>

      <p className="mt-12 border-t border-border pt-6 text-sm text-muted-foreground">
        Also read the{' '}
        <a href={`/${other.id}`} onClick={(event) => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && event.button === 0) { event.preventDefault(); onOpen(other.id) } }} className="font-medium text-primary underline underline-offset-4">
          {other.title}
        </a>.
      </p>
    </section>
  )
}
