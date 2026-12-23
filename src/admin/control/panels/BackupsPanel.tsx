/**
 * Backups: how recent the newest one is, and what restoring an old one would lose.
 *
 * Restoring is guarded here by typing the backup's number, and on the server by a
 * second admin, a checksum and a fresh backup of what is about to be replaced.
 */

import { useState } from 'react'
import { controlApi } from '../../../lib/api'
import type { BackupRecord } from '../../../lib/adminTypes'
import { roleHas, type AdminRole } from '../../../lib/rbac'
import { Badge, Button, Dialog, DialogClose, Field, Notice, PageHead, RowMenu, Sheet, Stat, Stats, TextArea, TextInput, toast } from '../../../ui/kit'
import { useConfirm } from '../ConfirmDialog'
import { DataTable, type Column } from '../DataTable'
import { useElevation } from '../elevation'
import { LoadState, formatAge, formatBytes, formatInstant, plural, useControlData } from '../shared'

const KIND_LABELS: Record<BackupRecord['kind'], string> = {
  manual: 'Taken by hand',
  scheduled: 'Scheduled',
  pre_restore: 'Before a restore',
  pre_reset: 'Before a reset',
}

export function BackupsPanel({ role }: { role: AdminRole }) {
  const { run } = useElevation()
  const confirm = useConfirm()
  const loaded = useControlData(() => controlApi.backups())
  const [taking, setTaking] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [restored, setRestored] = useState<string | null>(null)

  const backups = loaded.data?.backups ?? []
  const newest = backups[0] ?? null
  const stale = !newest || Date.now() - Date.parse(newest.created_at) > 86_400_000
  const take = roleHas(role, 'backup.create') && (
    <Button variant="primary" icon="archive" onClick={() => setTaking(true)}>Take a backup</Button>
  )

  const restore = async (backup: BackupRecord) => {
    const answer = await confirm({
      title: `Restore “${backup.label}”?`,
      confirmLabel: 'Restore backup',
      tone: 'danger',
      requireTyped: String(backup.id),
      body: (
        <>
          <p>This server goes back to how it was on <strong>{formatInstant(backup.created_at)}</strong>.</p>
          <p>Everything since then is lost: votes, elections, voter list changes, admin accounts and their audit entries. The current data is backed up first.</p>
        </>
      ),
      footnote: 'A second admin has to approve this.',
    })
    if (!answer) return
    setError(null)
    const outcome = await run(
      {
        permission: 'backup.restore',
        twoPerson: {
          permission: 'backup.restore',
          action: 'backup.restore',
          resource: `backup:${backup.id}`,
          payloadSummary: `Restore “${backup.label}”, taken ${formatInstant(backup.created_at)} (${formatBytes(backup.size_bytes)}). Everything recorded after that is lost.`,
          justification: '',
        },
      },
      (approvalToken) => controlApi.restoreBackup(backup.id, approvalToken),
    )
    if (outcome.status === 'failed') setError(outcome.error)
    if (outcome.status !== 'done') return
    setRestored(`“${backup.label}” is now live. The data it replaced was saved as backup ${outcome.value.safetyBackupId}.`)
    loaded.reload()
  }

  const columns: Column<BackupRecord>[] = [
    { key: 'id', header: 'No.', align: 'right', width: '64px' },
    {
      key: 'label',
      header: 'Backup',
      render: (backup) => (
        <span className="cell-lines">
          <strong>{backup.label}</strong>
          <span className="muted">{backup.note || backup.filename}</span>
        </span>
      ),
    },
    {
      key: 'created_at',
      header: 'Taken',
      render: (backup) => (
        <span className="cell-lines">
          <span className="num">{formatInstant(backup.created_at)}</span>
          <span className="muted">{backup.created_by_label || 'The server'}</span>
        </span>
      ),
    },
    { key: 'kind', header: 'Why', secondary: true, render: (backup) => <Badge>{KIND_LABELS[backup.kind] ?? backup.kind}</Badge> },
    { key: 'vote_count', header: 'Holds', secondary: true, render: (backup) => `${plural(backup.election_count, 'election')}, ${plural(backup.vote_count, 'vote')}` },
    { key: 'size_bytes', header: 'Size', align: 'right', render: (backup) => formatBytes(backup.size_bytes) },
  ]

  return (
    <>
      <PageHead title="Backups" description="Full copies of this server’s data, including votes, voter lists and accounts." actions={take} />
      {restored && (
        <Notice tone="open" title="Backup restored" action={<Button size="sm" onClick={() => window.location.reload()}>Reload</Button>}>{restored}</Notice>
      )}
      {error && <Notice tone="stop">{error}</Notice>}
      <LoadState loaded={loaded} label="Loading backups…" />
      {loaded.data && (
        <>
          <Stats>
            <Stat label="Newest" value={newest ? formatAge(newest.created_at) : 'None'} tone={stale ? 'soon' : undefined} sub={stale ? 'More than a day without one' : 'Up to date'} />
            <Stat label="Kept" value={backups.length} sub="The limit is in Settings" />
            <Stat label="Space used" value={formatBytes(loaded.data.total_size_bytes)} />
          </Stats>
          {stale && (
            <Notice tone="soon">
              {newest ? 'Anything that happened since the newest backup would be lost in a failure.' : 'Nothing on this server could be recovered after a failure.'}
            </Notice>
          )}
          <Sheet flush title="All backups" description={`Stored in ${loaded.data.directory}. They hold voters’ personal details, so keep that folder private.`}>
            <DataTable
              columns={columns}
              rows={backups}
              rowKey={(row) => row.id}
              rowLabel={(row) => row.label}
              caption="Backups"
              searchPlaceholder="Search backups"
              searchKeys={['label', 'filename', 'created_by_label', 'note']}
              emptyTitle="No backups yet"
              emptyBody={<p>Take one before you import voters or change a lot at once.</p>}
              filters={[
                {
                  key: 'kind',
                  label: 'Why',
                  match: (row, value) => row.kind === value,
                  options: Object.entries(KIND_LABELS).map(([value, label]) => ({ value, label })),
                },
              ]}
              rowActions={
                roleHas(role, 'backup.restore')
                  ? (backup) => (
                      <RowMenu
                        label={`Actions for ${backup.label}`}
                        items={[{ label: 'Restore', detail: 'Needs a second admin', icon: 'undo', tone: 'danger', onSelect: () => void restore(backup) }]}
                      />
                    )
                  : undefined
              }
            />
          </Sheet>
        </>
      )}
      {taking && (
        <TakeBackup
          onClose={() => setTaking(false)}
          onTaken={() => {
            setTaking(false)
            loaded.reload()
          }}
        />
      )}
    </>
  )
}

function TakeBackup({ onClose, onTaken }: { onClose: () => void; onTaken: () => void }) {
  const { run } = useElevation()
  const [label, setLabel] = useState('')
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async (event: React.FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const outcome = await run({ permission: 'backup.create' }, () => controlApi.createBackup(label.trim() || 'manual', note.trim()))
    setBusy(false)
    if (outcome.status === 'failed') setError(outcome.error)
    if (outcome.status !== 'done') return
    const { backup, pruned } = outcome.value
    toast.success(`Backup taken (${formatBytes(backup.size_bytes)})`, pruned > 0 ? `${plural(pruned, 'old backup')} deleted to stay within the limit` : undefined)
    onTaken()
  }

  return (
    <Dialog
      title="Take a backup"
      onClose={onClose}
      footer={
        <>
          <DialogClose>Cancel</DialogClose>
          <Button type="submit" form="backup-form" variant="primary" loading={busy}>{busy ? 'Backing up…' : 'Take backup'}</Button>
        </>
      }
    >
      <form id="backup-form" className="form" onSubmit={submit}>
        {error && <Notice tone="stop">{error}</Notice>}
        <Field label="Name" optional>
          <TextInput value={label} onChange={(event) => setLabel(event.target.value)} maxLength={80} placeholder="Before importing voters" autoFocus />
        </Field>
        <Field label="Note" optional>
          <TextArea rows={2} value={note} onChange={(event) => setNote(event.target.value)} maxLength={500} />
        </Field>
      </form>
    </Dialog>
  )
}
