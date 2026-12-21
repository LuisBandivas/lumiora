import { useEffect, useMemo, useState } from 'react'
import { LuSearch } from 'react-icons/lu'
import { Input } from '@/components/ui/input'
import { cn } from '@/lib/utils'
import { ChoiceGroup } from '../../components/ui/ChoiceGroup'
import { ensureFont, findFont, fontCategories, fontPresets, loadFontPreviews, previewFamilyFor, type FontCategory } from './fonts'

interface Props {
  legend: string
  /** Unique per screen; used for the radio group name and element ids. */
  name: string
  value: string
  onChange: (fontId: string) => void
}

/**
 * Pick a typeface from the curated list. Names are drawn in their own typeface from a tiny preview subset; the full
 * font downloads only once it is chosen.
 */
export function FontPicker({ legend, name, value, onChange }: Props) {
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState<FontCategory | 'all'>('all')
  useEffect(() => void loadFontPreviews(), [])

  const shown = useMemo(() => {
    const words = query.trim().toLowerCase()
    return fontPresets.filter((font) => (category === 'all' || font.category === category) && (!words || font.label.toLowerCase().includes(words)))
  }, [query, category])

  const current = findFont(value) ?? fontPresets[0]

  return (
    <fieldset className="m-0 flex min-w-0 flex-col gap-2.5 border-0 p-0">
      <legend className="mb-2.5 p-0 text-xs font-semibold tracking-wide text-muted-foreground uppercase">
        {legend} <span className="font-normal tracking-normal normal-case">· {current.label}</span>
      </legend>
      <div className="relative">
        <LuSearch aria-hidden="true" className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input
          type="search"
          aria-label={`Search ${fontPresets.length} fonts`}
          placeholder={`Search ${fontPresets.length} fonts`}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="pl-9"
        />
      </div>
      <ChoiceGroup
        legend="Font style"
        name={`${name}-category`}
        value={category}
        choices={fontCategories}
        onChange={(id) => setCategory(id as FontCategory | 'all')}
        className="[&_legend]:sr-only [&>div]:gap-1.5"
      />
      <div role="radiogroup" aria-label={legend} className="grid max-h-60 grid-cols-2 gap-1.5 overflow-y-auto rounded-xl border border-border bg-muted/40 p-1.5 [scrollbar-width:thin]">
        {shown.length === 0 && <p className="col-span-2 py-6 text-center text-sm text-muted-foreground">No fonts match “{query}”.</p>}
        {shown.map((font) => (
          <label key={font.id} className="relative cursor-pointer">
            <input
              type="radio"
              name={name}
              value={font.id}
              checked={font.id === value}
              onChange={() => {
                void ensureFont(font.id)
                onChange(font.id)
              }}
              className="peer absolute inset-0 size-full cursor-pointer opacity-0"
            />
            <span
              className={cn(
                'flex h-11 items-center truncate rounded-lg border border-transparent bg-card px-3 text-[1.05rem] text-foreground transition-[border-color,box-shadow]',
                'hover:border-input peer-checked:border-foreground peer-checked:shadow-[0_0_0_1px_var(--foreground)] peer-focus-visible:ring-[3px] peer-focus-visible:ring-ring/35',
              )}
              style={{ fontFamily: previewFamilyFor(font) }}
            >
              {font.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
