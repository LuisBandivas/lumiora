export type ShareOutcome = 'done' | 'cancelled' | 'failed'

/** Whether this browser can hand a PNG file to the system share sheet (most phones and some desktops). */
export function canShareImage(file: File): boolean {
  return typeof navigator !== 'undefined'
    && typeof navigator.share === 'function'
    && typeof navigator.canShare === 'function'
    && navigator.canShare({ files: [file] })
}

/** Whether this browser can put an image on the clipboard. It needs a secure page (https or localhost). */
export function canCopyImage(): boolean {
  return typeof ClipboardItem !== 'undefined' && typeof navigator !== 'undefined' && typeof navigator.clipboard?.write === 'function'
}

const cancelled = (error: unknown) => error instanceof DOMException && error.name === 'AbortError'

/** Opens the share sheet. Closing it without choosing an app is not an error. Call it straight from a click. */
export async function shareImage(file: File, title: string): Promise<ShareOutcome> {
  try {
    await navigator.share({ files: [file], title })
    return 'done'
  } catch (error) {
    return cancelled(error) ? 'cancelled' : 'failed'
  }
}

export async function copyImage(blob: Blob): Promise<ShareOutcome> {
  try {
    await navigator.clipboard.write([new ClipboardItem({ [blob.type || 'image/png']: blob })])
    return 'done'
  } catch {
    return 'failed'
  }
}
