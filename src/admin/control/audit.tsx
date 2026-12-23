/** The words used for recorded events, wherever one is listed. */

import { ROLE_LABELS, isAdminRole } from '../../lib/rbac'
import type { AuditEvent, AuditResult } from '../../lib/adminTypes'
import { Badge } from '../../ui/kit'

export const RESULT_LABELS: Record<AuditResult, string> = {
  success: 'Succeeded',
  denied: 'Denied',
  failure: 'Failed',
}

/** Human labels for the actions the server records. */
const ACTION_LABELS: Record<string, string> = {
  admin_login: 'Signed in',
  admin_logout: 'Signed out',
  admin_reauthenticated: 'Re-entered password to authorise an action',
  admin_mfa_stepup: 'Entered a sign-in code to authorise an action',
  admin_mfa_stepup_failed: 'Entered a wrong code for an action',
  admin_bootstrap: 'Created the first admin',
  admin_created: 'Created an admin',
  admin_updated: 'Updated an admin',
  admin_password_reset: 'Reset an admin password',
  admin_password_changed: 'Changed their own password',
  mfa_enabled: 'Turned on two-step sign-in',
  mfa_disabled: 'Turned off two-step sign-in',
  election_created: 'Created an election',
  election_updated: 'Updated election settings',
  election_deleted: 'Deleted an election',
  election_publish: 'Published an election',
  election_unpublish: 'Returned an election to draft',
  election_open: 'Opened voting',
  election_pause: 'Paused voting',
  election_resume: 'Resumed voting',
  election_close: 'Closed voting',
  election_certify: 'Certified results',
  election_archive: 'Archived an election',
  auto_open: 'Opened automatically on schedule',
  auto_close: 'Closed automatically on schedule',
  rules_updated: 'Changed voting rules',
  eligibility_updated: 'Changed eligibility rules',
  candidate_added: 'Added a candidate',
  candidate_updated: 'Updated a candidate',
  candidate_removed: 'Removed a candidate',
  candidate_status_changed: 'Changed candidate status',
  ballot_reordered: 'Reordered the ballot',
  voters_added: 'Added voters to a roll',
  voters_removed: 'Removed voters from a roll',
  voter_eligibility_changed: 'Changed voter eligibility',
  vote_cast: 'Ballot cast',
  vote_changed: 'Ballot replaced',
  voter_verified: 'Voter verified',
  settings_updated: 'Changed server settings',
  backup_created: 'Created a backup',
  backup_restore: 'Restored from a backup',
  backup_restored: 'Restored from a backup',
  system_reset: 'Reset the server',
  session_revoked: 'Revoked a session',
  sessions_revoked_all: 'Revoked all sessions for an account',
  approval_requested: 'Requested a second approver',
  approval_approved: 'Approved a request',
  approval_rejected: 'Rejected a request',
  security_alert_acknowledged: 'Acknowledged a security alert',
}

export function actionLabel(action: string): string {
  const words = action.replace(/[_.]/g, ' ')
  return ACTION_LABELS[action] ?? words.charAt(0).toUpperCase() + words.slice(1)
}

/** Who did it, or what they are when they have no name to show. */
export function actorName(event: Pick<AuditEvent, 'actor_label' | 'actor_type'>): string {
  return event.actor_label || { admin: 'An admin', system: 'The server', voter: 'A voter' }[event.actor_type]
}

export function actorKind(event: Pick<AuditEvent, 'actor_role' | 'actor_type'>): string {
  if (event.actor_role && isAdminRole(event.actor_role)) return ROLE_LABELS[event.actor_role]
  return { admin: 'Admin', system: 'Server', voter: 'Voter' }[event.actor_type]
}

export function ResultBadge({ result }: { result: AuditResult }) {
  return <Badge tone={result === 'success' ? 'neutral' : result === 'denied' ? 'stop' : 'hold'}>{RESULT_LABELS[result] ?? actionLabel(result)}</Badge>
}
