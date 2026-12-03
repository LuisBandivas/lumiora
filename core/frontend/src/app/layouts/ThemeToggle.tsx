import { LuMonitor, LuMoon, LuSun } from 'react-icons/lu'
import { Button } from '@/components/ui/button'
import { nextThemePreference, useTheme, type ThemePreference } from '../theme'

const labels: Record<ThemePreference, string> = { system: 'System', light: 'Light', dark: 'Dark' }
const icons = { system: LuMonitor, light: LuSun, dark: LuMoon }

/**
 * One button that cycles System → Light → Dark. The accessible name says what is on now and what a press changes
 * to. On desktop it is an icon; in the phone menu the visible "Theme: …" text appears too (see .site-theme-label).
 */
export function ThemeToggle({ className }: { className?: string }) {
  const { preference, cycle } = useTheme()
  const Icon = icons[preference]
  const label = `Colour theme: ${labels[preference]}. Switch to ${labels[nextThemePreference(preference)]}.`
  return (
    <Button variant="ghost" size="icon" onClick={cycle} aria-label={label} title={label} className={className}>
      <Icon aria-hidden="true" />
      <span aria-hidden="true" className="site-theme-label">Theme: {labels[preference]}</span>
    </Button>
  )
}
