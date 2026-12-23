/**
 * Every election on this server, in one table.
 *
 * A row opens the election. Its menu holds the moves that can be made right now,
 * so routine work, such as opening three votes in a row, doesn't mean opening
 * three pages.
 */

import { electionApi } from '../../../lib/api'
import { STATUS_LABELS } from '../../../lib/lifecycle'
import { roleHas, type AdminRole } from '../../../lib/rbac'
import { formatInZoneShort } from '../../../lib/time'
import { ELECTION_STATUSES, ELECTION_TYPE_LABELS, type ElectionSummary } from '../../../lib/types'
import { ElectionName, LinkButton, Notice, PageHead, RowMenu, Share, Sheet, StatusBadge, WindowBar, useClock } from '../../../ui/kit'
import { transitionEntries, useTransitions } from '../../election/transitions'
import { adminHref } from '../../route'
import { DataTable, type Column } from '../DataTable'
import { LoadState, byUrgency, formatPercent, turnoutOf, useControlData } from '../shared'

export function ElectionsPanel({
  role,
  serverOffsetMs,
  onOpenWorkspace,
  onChanged,
}: {
  role: AdminRole
  serverOffsetMs: number
  onOpenWorkspace: (electionId: string) => void
  onChanged: () => void
}) {
  const loaded = useControlData<{ elections: ElectionSummary[] }>(() => electionApi.list(true))
  const now = useClock(serverOffsetMs, 30_000)
  const { request, error } = useTransitions(() => {
    loaded.reload()
    onChanged()
  })
  const create = roleHas(role, 'election.create') && (
    <LinkButton variant="primary" icon="plus" href={adminHref('elections', 'new')}>New election</LinkButton>
  )

  const columns: Column<ElectionSummary>[] = [
    {
      key: 'title',
      header: 'Election',
      width: '32%',
      render: (row) => (
        <a className="cell-link" href={adminHref('elections', row.id)}>
          <ElectionName id={row.id} title={row.title} sub={ELECTION_TYPE_LABELS[row.election_type]} />
        </a>
      ),
    },
    {
      key: 'effective_status',
      header: 'Status',
      value: (row) => ELECTION_STATUSES.indexOf(row.effective_status),
      render: (row) => <StatusBadge status={row.status} effective={row.effective_status} />,
    },
    {
      key: 'starts_at',
      header: 'Voting window',
      secondary: true,
      width: '24%',
      render: (row) => (
        <span className="cell-window">
          <span className="num">{formatInZoneShort(row.starts_at, row.timezone)} to {formatInZoneShort(row.ends_at, row.timezone)}</span>
          <WindowBar startsAt={row.starts_at} endsAt={row.ends_at} now={now} />
        </span>
      ),
    },
    {
      key: 'turnout',
      header: 'Turnout',
      width: '18%',
      value: turnoutOf,
      render: (row) => (
        <span className="cell-turnout">
          <span className="num"><strong>{formatPercent(turnoutOf(row))}</strong> <span className="muted">{row.participant_count} of {row.eligible_count}</span></span>
          <Share value={turnoutOf(row)} label={`Turnout in ${row.title}`} />
        </span>
      ),
    },
  ]

  return (
    <>
      <PageHead title="Elections" actions={create} />
      {error && <Notice tone="stop">{error}</Notice>}
      <LoadState loaded={loaded} label="Loading elections…" />
      {loaded.data && (
        <Sheet flush>
          <DataTable
            columns={columns}
            rows={[...loaded.data.elections].sort(byUrgency)}
            rowKey={(row) => row.id}
            rowLabel={(row) => row.title}
            caption="Elections"
            searchPlaceholder="Search elections"
            searchKeys={['title', 'id', 'description']}
            onRowClick={(row) => onOpenWorkspace(row.id)}
            emptyTitle="No elections yet"
            emptyBody={<>
              <p>Create the first one. It stays private until you publish it.</p>
              {create}
            </>}
            filters={[
              {
                key: 'status',
                label: 'Status',
                match: (row, value) => row.effective_status === value,
                options: ELECTION_STATUSES.map((value) => ({ value, label: STATUS_LABELS[value] })),
              },
              {
                key: 'type',
                label: 'Type',
                match: (row, value) => row.election_type === value,
                options: Object.entries(ELECTION_TYPE_LABELS).map(([value, label]) => ({ value, label })),
              },
            ]}
            rowActions={(row) => (
              <RowMenu
                label={`Actions for ${row.title}`}
                items={[
                  { label: 'Open', icon: 'arrow-right', onSelect: () => onOpenWorkspace(row.id) },
                  ...transitionEntries(row, role, request),
                ]}
              />
            )}
          />
        </Sheet>
      )}
    </>
  )
}
