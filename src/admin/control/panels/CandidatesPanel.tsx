/** Candidates across every election, for finding one person or one status quickly. */

import { useMemo, useState } from 'react'
import { electionApi } from '../../../lib/api'
import { roleHas, type AdminRole } from '../../../lib/rbac'
import { CANDIDATE_STATUSES, type CandidateWithTally, type ElectionSummary } from '../../../lib/types'
import { Button, Dialog, DialogClose, ElectionName, Empty, Field, Notice, PageHead, RowMenu, SearchSelect, Select, Sheet } from '../../../ui/kit'
import { CandidateEditor, useCandidateActions } from '../../election/candidates'
import { adminHref } from '../../route'
import { DataTable, type Column } from '../DataTable'
import { CANDIDATE_STATUS_LABELS, CandidateBadge, LoadState, useControlData } from '../shared'

type Row = CandidateWithTally & { election: ElectionSummary; electionTitle: string }
const ALL = 'all'

export function CandidatesPanel({
  role,
  elections,
  selectedElectionId,
  onSelectElection,
  onChanged,
}: {
  role: AdminRole
  elections: ElectionSummary[]
  selectedElectionId: string | null
  onSelectElection: (id: string | null) => void
  onChanged: () => void
}) {
  const canManage = roleHas(role, 'candidate.manage')
  const focus = elections.find((item) => item.id === selectedElectionId) ?? null
  const editable = elections.filter((item) => item.edits_allowed)

  // The API serves one ballot at a time, so only elections that have one are asked.
  const wanted = (focus ? [focus] : elections).filter((item) => item.candidate_count > 0)
  const loaded = useControlData<(CandidateWithTally & { electionId: string })[]>(
    async () => {
      const results = await Promise.all(wanted.map((item) => electionApi.get(item.id)))
      const failed = results.find((result) => !result.ok)
      if (failed && !failed.ok) return failed
      return {
        ok: true as const,
        value: results.flatMap((result, index) =>
          result.ok ? result.value.candidates.map((candidate) => ({ ...candidate, electionId: wanted[index].id })) : [],
        ),
      }
    },
    [wanted.map((item) => `${item.id}:${item.updated_at}:${item.candidate_count}`).join()],
  )
  const rows = useMemo<Row[]>(
    () =>
      (loaded.data ?? []).flatMap((candidate) => {
        const election = elections.find((item) => item.id === candidate.electionId)
        return election ? [{ ...candidate, election, electionTitle: election.title }] : []
      }),
    [loaded.data, elections],
  )

  const refresh = () => {
    loaded.reload()
    onChanged()
  }
  const { entries, error } = useCandidateActions(refresh)
  const [editing, setEditing] = useState<{ election: ElectionSummary; candidate: Row | null } | null>(null)
  const [choosing, setChoosing] = useState(false)

  const columns: Column<Row>[] = [
    {
      key: 'name',
      header: 'Candidate',
      render: (row) => (
        <span className="cell-lines">
          <strong>{row.name}</strong>
          {row.organization && <span className="muted">{row.organization}</span>}
        </span>
      ),
    },
    ...(focus
      ? []
      : [
          {
            key: 'electionTitle',
            header: 'Election',
            render: (row: Row) => (
              <a className="cell-link" href={adminHref('elections', row.election.id, 'candidates')}>
                <ElectionName id={row.election.id} title={row.electionTitle} />
              </a>
            ),
          },
        ]),
    { key: 'position', header: 'Place', align: 'right', secondary: true },
    { key: 'status', header: 'Status', render: (row) => <CandidateBadge status={row.status} /> },
    { key: 'vote_count', header: 'Votes', align: 'right', render: (row) => row.vote_count.toLocaleString('en-US') },
  ]

  if (elections.length === 0) {
    return (
      <>
        <PageHead title="Candidates" />
        <Sheet><Empty title="No elections yet"><p>Create an election first, then add its candidates.</p></Empty></Sheet>
      </>
    )
  }

  return (
    <>
      <PageHead
        title="Candidates"
        actions={
          <>
            <Select
              className="head-select"
              label="Election"
              value={focus?.id ?? ALL}
              options={[{ value: ALL, label: 'All elections' }, ...elections.map((item) => ({ value: item.id, label: item.title }))]}
              onChange={(value) => onSelectElection(value === ALL ? null : value)}
            />
            {canManage && editable.length > 0 && (!focus || focus.edits_allowed) && (
              <Button variant="primary" icon="plus" onClick={() => (focus ? setEditing({ election: focus, candidate: null }) : setChoosing(true))}>
                Add candidate
              </Button>
            )}
          </>
        }
      />
      {error && <Notice tone="stop">{error}</Notice>}
      {canManage && focus && !focus.edits_allowed && (
        <Notice tone="soon">
          The ballot for {focus.title} is fixed. {focus.status_changes_allowed ? 'You can withdraw or disqualify candidates while voting is paused.' : 'Candidates can’t be added or changed.'}
        </Notice>
      )}
      <LoadState loaded={loaded} label="Loading candidates…" />
      {loaded.data && (
        <Sheet flush>
          <DataTable
            columns={columns}
            rows={rows}
            rowKey={(row) => `${row.election.id}:${row.id}`}
            rowLabel={(row) => row.name}
            caption="Candidates"
            searchPlaceholder="Search candidates"
            searchKeys={['name', 'organization', 'electionTitle']}
            emptyTitle="No candidates yet"
            emptyBody={<p>An election needs at least two approved candidates before it can be published.</p>}
            filters={[
              {
                key: 'status',
                label: 'Status',
                match: (row, value) => row.status === value,
                options: CANDIDATE_STATUSES.map((value) => ({ value, label: CANDIDATE_STATUS_LABELS[value] })),
              },
            ]}
            rowActions={
              canManage
                ? (row) => <RowMenu label={`Actions for ${row.name}`} items={entries(row.election, row, () => setEditing({ election: row.election, candidate: row }))} />
                : undefined
            }
          />
        </Sheet>
      )}
      {choosing && (
        <ChooseElection
          elections={editable}
          onClose={() => setChoosing(false)}
          onChoose={(election) => {
            setChoosing(false)
            setEditing({ election, candidate: null })
          }}
        />
      )}
      {editing && (
        <CandidateEditor
          election={editing.election}
          candidate={editing.candidate}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            refresh()
          }}
        />
      )}
    </>
  )
}

function ChooseElection({ elections, onClose, onChoose }: { elections: ElectionSummary[]; onClose: () => void; onChoose: (election: ElectionSummary) => void }) {
  const [id, setId] = useState(elections[0]?.id ?? null)
  const chosen = elections.find((item) => item.id === id)
  return (
    <Dialog
      size="sm"
      title="Which election?"
      onClose={onClose}
      footer={
        <>
          <DialogClose>Cancel</DialogClose>
          <Button variant="primary" onClick={() => chosen && onChoose(chosen)}>Continue</Button>
        </>
      }
    >
      <Field label="Add a candidate to" hint="Only elections that haven’t started voting are listed.">
        <SearchSelect value={id} onChange={setId} options={elections.map((item) => ({ value: item.id, label: item.title }))} placeholder="Search elections" />
      </Field>
    </Dialog>
  )
}
