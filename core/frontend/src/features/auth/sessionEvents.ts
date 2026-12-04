/**
 * Tells the app whether a sign-out was the person's own choice. Supabase reports every sign-out the same way, but
 * the app should only explain itself ("you were signed out") when the person did not ask for it.
 */
let expected = false

/** Call just before signing out on purpose (the Sign out button, deleting the account). */
export function expectSignOut() {
  expected = true
}

/** Reads and clears the flag. True means the sign-out was deliberate. */
export function consumeExpectedSignOut() {
  const was = expected
  expected = false
  return was
}

export const SESSION_ENDED_MESSAGE =
  'You were signed out because your session ended. Your photos are still here. Sign in again to save to your gallery.'
