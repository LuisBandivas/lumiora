/** How close a personal gallery is to its creation limit. `total` can briefly exceed the limit after a policy change. */
export function quotaStatus(total: number, max: number) {
  const remaining = Math.max(0, max - total)
  const full = remaining === 0
  // Warn in the last fifth of the allowance, so the limit is never a surprise at save time.
  const near = !full && remaining <= Math.ceil(max / 5)
  const message = full
    ? 'Your gallery is full. Delete a creation to save another.'
    : near
      ? `${remaining} ${remaining === 1 ? 'save' : 'saves'} left.`
      : ''
  return { used: total, max, remaining, full, near, message }
}
