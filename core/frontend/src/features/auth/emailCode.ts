/** Length of the emailed code. Supabase's default is 6 digits; the project setting must stay at 6. */
export const CODE_LENGTH = 6
/** How long a code is valid. It must match the Auth email "OTP expiration" setting (600 seconds) and the email template. */
export const CODE_VALID_MINUTES = 10
/** Seconds before another code may be requested. The server enforces its own spacing too. */
export const RESEND_SECONDS = 60

/** Keeps only digits, at most one code long, so a pasted "123 456" or "123-456" works. */
export function cleanCode(input: string): string {
  return input.replace(/\D/g, '').slice(0, CODE_LENGTH)
}

export const isCodeComplete = (code: string) => code.length === CODE_LENGTH

export const isPlausibleEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim())

interface AuthLikeError { message?: string; code?: string; status?: number }

/** Plain wording for the errors people can actually cause. Anything else gets one generic sentence. */
export function codeErrorMessage(error: unknown): string {
  const e = (typeof error === 'object' && error !== null ? error : {}) as AuthLikeError
  const text = `${e.code ?? ''} ${e.message ?? ''}`.toLowerCase()
  if (e.status === 429 || text.includes('rate limit') || text.includes('rate_limit') || text.includes('seconds')) {
    return 'Please wait a minute before asking for another code.'
  }
  if (text.includes('otp_expired') || text.includes('expired') || text.includes('invalid')) {
    return 'That code is not right or has expired. Check it, or send a new code.'
  }
  return 'Could not sign you in with that code. Please try again.'
}

/** Plain wording when sending the code fails. Asking too often is the one case a person can fix by waiting. */
export function sendErrorMessage(error: unknown): string {
  const message = codeErrorMessage(error)
  return message.startsWith('Please wait') ? message : 'Could not send a code to that address. Check it and try again.'
}

/** Whole seconds left until `until` (a timestamp in ms), never negative. */
export const secondsLeft = (until: number, now: number) => Math.max(0, Math.ceil((until - now) / 1000))
