import { ContributionError, type ContributionInfo, type ContributionState } from './participantApi'
import { megabytes } from './contributionLogic'

/** Why a person cannot add photos right now. Open has no message: nothing is wrong. */
export function stateMessage(state: ContributionState): string | null {
  switch (state) {
    case 'disabled': return 'The host has switched off photo sharing for this event. Ask them if you think it should be on.'
    case 'expired': return 'This link has expired, so photos can no longer be added. Ask the host for a new link if you still need one.'
    case 'archived': return 'This event is closed, so photos can no longer be added.'
    case 'blocked': return 'You cannot add photos to this event. Ask the host if you think this is a mistake.'
    case 'full': return 'This event has reached its photo limit, so no more photos can be added.'
    case 'account_limit': return 'You have added the most photos allowed for this event.'
    default: return null
  }
}

/** The reason a save failed, in words a guest can act on. */
export function saveErrorMessage(error: unknown): string {
  if (!(error instanceof ContributionError)) return 'Could not save the photo. It is still here; try again.'
  switch (error.code) {
    case 'ED001': return 'The host has switched off photo sharing for this event.'
    case 'ED002': return 'This link has expired, so the photo could not be added.'
    case 'ED003': return 'This event is closed, so the photo could not be added.'
    case 'ED004': return 'You cannot add photos to this event.'
    case 'ED005': return 'You have added the most photos allowed for this event.'
    case 'ED006': return 'This event has reached its photo limit.'
    case 'ED007': return 'Please wait a few seconds before adding another photo.'
    case 'ED008': return 'Many photos are arriving at once. Please try again in a minute.'
    case 'too_large': return 'This photo is too large for the event. Download it instead.'
    case 'type': return 'Only PNG photos can be added.'
    case 'network': return error.message
    default: break
  }
  if (error.status === 401) return 'Sign in to add photos to this event.'
  if (error.status === 404) return 'This link is no longer valid. Ask the host for a new one.'
  return 'Could not save the photo. It is still here; try again.'
}

/** Who will see a photo, whether it can be removed, and whether the host checks it first: told before the person saves. */
export function privacyNotice(info: Pick<ContributionInfo, 'visibility' | 'participants_can_delete' | 'approve_first'>): string[] {
  const lines = [
    info.visibility === 'team' ? 'The host and their team will see your photo. Other guests will not.'
      : info.visibility === 'own' ? 'The host and their team will see your photo. Other guests will not; you can see your own.'
      : 'The host and their team will see your photo, and so will anyone who has the event gallery link.',
    info.participants_can_delete ? 'You can delete your photo later from this event’s page.' : 'You cannot delete it yourself; ask the host to remove it.',
  ]
  if (info.approve_first) lines.push('The host checks photos before they appear.')
  return lines
}

export const limitsLine = (info: Pick<ContributionInfo, 'limits'>) =>
  `Each guest can add up to ${info.limits.max_photos_per_account} photos to this event, up to ${megabytes(info.limits.max_photo_bytes)} MB each.`
