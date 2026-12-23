/**
 * Resetting the server.
 *
 * It sits on its own page so a stray press elsewhere can't reach it. The typed
 * word, the second admin and the backup taken first are all enforced by the
 * server. This page makes sure the person asking knows what they are asking for.
 */

import { useState } from 'react'
import { controlApi } from '../../../lib/api'
import { roleHas, type AdminRole } from '../../../lib/rbac'
import { Button, CheckField, Notice, PageHead, Sheet } from '../../../ui/kit'
import { useConfirm } from '../ConfirmDialog'
import { useElevation } from '../elevation'
import { Denied } from '../shared'

export function DangerPanel({ role, onChanged }: { role: AdminRole; onChanged: () => void }) {
  const { run } = useElevation()
  const confirm = useConfirm()
  const [keepAdmins, setKeepAdmins] = useState(true)
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<number | null>(null)
  const [error, setError] = useState<string | null>(null)

  if (!roleHas(role, 'system.reset')) return <Denied what="the server reset" />

  const reset = async () => {
    const answer = await confirm({
      title: 'Delete everything on this server?',
      confirmLabel: 'Reset server',
      tone: 'danger',
      requireTyped: 'RESET',
      body: (
        <p>
          Every election, vote, voter and audit record is deleted.
          {!keepAdmins && ' So are all admin accounts. You will be signed out, and the next person to open this page creates the first account.'}
        </p>
      ),
      footnote: 'A second admin has to approve this.',
    })
    if (!answer) return
    setBusy(true)
    setError(null)
    const outcome = await run(
      {
        permission: 'system.reset',
        twoPerson: {
          permission: 'system.reset',
          action: 'system.reset',
          resource: 'platform',
          payloadSummary: `Delete every election, ballot, voter and audit record on this server, ${keepAdmins ? 'keeping admin accounts' : 'including all admin accounts'}.`,
          justification: '',
        },
      },
      (approvalToken) => controlApi.resetSystem(keepAdmins, approvalToken),
    )
    setBusy(false)
    if (outcome.status === 'failed') setError(outcome.error)
    if (outcome.status !== 'done') return
    setDone(outcome.value.safetyBackupId)
    onChanged()
  }

  return (
    <>
      <PageHead title="Reset server" description="Returns this server to the state it was in when it was first installed." />
      {done !== null && <Notice tone="open" title="The server was reset">Backup {done} was taken first and is listed under Backups.</Notice>}
      {error && <Notice tone="stop">{error}</Notice>}
      <Sheet tone="danger" title="What is deleted" className="danger-sheet">
        <ul className="bullets">
          <li>Every election, with its schedule, rules and candidates</li>
          <li>Every vote</li>
          <li>Every voter, with their contact details</li>
          <li>The audit log, including any record of this reset</li>
        </ul>
        <CheckField
          checked={keepAdmins}
          onChange={setKeepAdmins}
          label="Keep admin accounts and server settings"
          detail={keepAdmins ? 'You stay signed in.' : 'Everyone is signed out and a new first account is needed.'}
        />
        <p>A full backup is taken first, and a second admin has to approve.</p>
        <Button variant="danger" icon="trash" loading={busy} onClick={() => void reset()}>Reset server</Button>
      </Sheet>
    </>
  )
}
