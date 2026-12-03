import { readableTextOn } from './brandingLogic'

/** What a client sees of a business: only these fields ever reach a public share page. */
export interface Brand { name: string; accent: string | null; welcome: string | null; hasLogo: boolean }

/**
 * The business's header on a client page: its logo and name on its accent colour, then an optional welcome message.
 * Without an accent the Ephemora accent is used. Used by the real share page and by the preview in Settings.
 */
export function BrandBand({ brand, logoSrc }: { brand: Brand; logoSrc: string | null }) {
  const style = brand.accent ? { backgroundColor: brand.accent, color: readableTextOn(brand.accent) } : undefined
  return (
    <>
      <header style={style} className={`flex items-center gap-3 rounded-2xl px-5 py-4 ${brand.accent ? '' : 'bg-primary text-primary-foreground'}`}>
        {brand.hasLogo && logoSrc && <img src={logoSrc} alt={`${brand.name} logo`} className="h-10 w-auto max-w-[8rem] rounded object-contain" />}
        <span className="font-editorial text-xl">{brand.name}</span>
      </header>
      {brand.welcome && <p className="mt-4 max-w-2xl text-lg text-muted-foreground">{brand.welcome}</p>}
    </>
  )
}

export function PoweredBy() {
  return <p className="mt-10 text-center text-xs text-muted-foreground">Powered by Ephemora</p>
}
