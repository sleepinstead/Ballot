/**
 * Moving an election through its life.
 *
 * The elections table and an election's own workspace both offer these actions, so
 * the warnings, the extra checks and the confirmation wording live here once. The
 * server decides whether a move is allowed and what proof it needs. This only
 * asks, and carries the result back.
 */

import { useCallback, useState } from 'react'
import { electionApi } from '../../lib/api'
import { LIFECYCLE_ACTION_LABELS, STATUS_LABELS } from '../../lib/lifecycle'
import { elevationFor, permissionForLifecycleAction, roleHas, type AdminRole } from '../../lib/rbac'
import type { ElectionSummary, LifecycleAction } from '../../lib/types'
import type { IconName } from '../../ui/Icon'
import { toast, type MenuEntry } from '../../ui/kit'
import { useConfirm, type ConfirmOptions } from '../control/ConfirmDialog'
import { useElevation } from '../control/elevation'

export const ACTION_ICONS: Record<LifecycleAction, IconName> = {
  publish: 'flag',
  unpublish: 'undo',
  open: 'play',
  pause: 'pause',
  resume: 'play',
  close: 'lock',
  certify: 'stamp',
  archive: 'archive',
}

/** The proof the server will ask for, in the operator's words. */
export function proofFor(action: LifecycleAction): string | null {
  const permission = permissionForLifecycleAction(action)
  const step = permission ? elevationFor(permission).elevation : 'none'
  if (step === 'reauth') return 'Asks for your password'
  if (step === 'mfa') return 'Asks for a sign-in code'
  if (step === 'two_person') return 'Needs a second admin'
  return null
}

export function mayRun(role: AdminRole, action: LifecycleAction): boolean {
  const permission = permissionForLifecycleAction(action)
  return permission !== null && roleHas(role, permission)
}

/** Null means the action can run straight away. */
function warningFor(election: ElectionSummary, action: LifecycleAction): ConfirmOptions | null {
  const name = <strong>{election.title}</strong>
  if (action === 'close') {
    return {
      title: 'Close voting for good?',
      confirmLabel: 'Close voting',
      tone: 'danger',
      body: (
        <>
          <p>Voting in {name} stops now and the count is fixed.</p>
          <p>A closed election can’t be reopened. The audit log will show that you closed it, not the schedule.</p>
        </>
      ),
    }
  }
  if (action === 'certify') {
    return {
      title: 'Certify this result?',
      confirmLabel: 'Certify result',
      tone: 'danger',
      body: <p>The count for {name} becomes the official result and can’t be changed afterwards.</p>,
    }
  }
  if (action === 'archive') {
    return {
      title: 'Archive this election?',
      confirmLabel: 'Archive',
      body: <p>{name} moves out of the active list. You can still read it, but nothing about it can change.</p>,
    }
  }
  if (action === 'pause') {
    return {
      title: 'Pause voting?',
      confirmLabel: 'Pause voting',
      body: (
        <p>
          No votes are accepted in {name} until you resume. Once voting has started, this is also the only time a
          candidate can be withdrawn or disqualified.
        </p>
      ),
    }
  }
  return null
}

export function useTransitions(onDone: () => void) {
  const { run } = useElevation()
  const confirm = useConfirm()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const request = useCallback(
    async (election: ElectionSummary, action: LifecycleAction) => {
      const permission = permissionForLifecycleAction(action)
      if (!permission) return
      const warning = warningFor(election, action)
      if (warning && !(await confirm(warning))) return
      setError(null)
      setBusy(true)
      const outcome = await run({ permission }, (approvalToken) =>
        electionApi.transition(election.id, action, undefined, approvalToken),
      )
      setBusy(false)
      if (outcome.status === 'failed') {
        setError(outcome.error)
        return
      }
      if (outcome.status === 'cancelled') return
      toast.success(`${election.title}: ${STATUS_LABELS[outcome.value.election.effective_status].toLowerCase()}`)
      onDone()
    },
    [confirm, run, onDone],
  )

  return { request, busy, error }
}

/** The moves this role can make now, as menu entries. */
export function transitionEntries(
  election: ElectionSummary,
  role: AdminRole,
  request: (election: ElectionSummary, action: LifecycleAction) => unknown,
): MenuEntry[] {
  return election.actions
    .filter((entry) => entry.available && mayRun(role, entry.action))
    .map((entry) => ({
      label: LIFECYCLE_ACTION_LABELS[entry.action],
      detail: proofFor(entry.action) ?? undefined,
      icon: ACTION_ICONS[entry.action],
      tone: entry.action === 'close' ? ('danger' as const) : undefined,
      onSelect: () => void request(election, entry.action),
    }))
}

/** Why an election's setup can't be edited, or null when it can. */
export function lockReason(election: ElectionSummary): string | null {
  if (election.edits_allowed) return null
  const state = election.effective_status
  if (state === 'open') return 'Voting is open, so this is fixed. Pause voting to withdraw or disqualify a candidate.'
  if (state === 'paused') return 'Voting has started, so the ballot, rules and voter list are fixed. Candidates can still be withdrawn or disqualified while it is paused.'
  return `This election is ${STATUS_LABELS[state].toLowerCase()}, so it is read-only.`
}
