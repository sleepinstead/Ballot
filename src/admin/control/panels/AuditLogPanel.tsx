/**
 * The audit log: who did what, when, and whether it was allowed.
 *
 * Search, filters and paging run on the server. Refused actions are listed like
 * any other, so repeated attempts at something forbidden are easy to find.
 */

import { useCallback, useEffect, useMemo, useState } from 'react'
import { controlApi, type AuditQueryResult } from '../../../lib/api'
import type { AuditEvent, AuditResult } from '../../../lib/adminTypes'
import type { ElectionSummary } from '../../../lib/types'
import { ElectionName, Facts, Loading, Notice, PageHead, Sheet, SidePanel } from '../../../ui/kit'
import { RESULT_LABELS, ResultBadge, actionLabel, actorKind, actorName } from '../audit'
import { DataTable, type Column, type FilterDef } from '../DataTable'
import { formatInstant } from '../shared'

const PAGE_SIZE = 50
const EMPTY = { search: '', election: '', actor: '', action: '', result: '' }

export function AuditLogPanel({ elections }: { elections: ElectionSummary[] }) {
  const [query, setQuery] = useState(EMPTY)
  const [page, setPage] = useState(0)
  const [data, setData] = useState<AuditQueryResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [open, setOpen] = useState<AuditEvent | null>(null)

  // Waits for typing to stop, and drops a slow answer to an older question.
  useEffect(() => {
    let cancelled = false
    const timer = setTimeout(async () => {
      setLoading(true)
      const result = await controlApi.audit({
        search: query.search || undefined,
        electionId: query.election || undefined,
        actor: query.actor || undefined,
        action: query.action || undefined,
        result: (query.result || undefined) as AuditResult | undefined,
        limit: PAGE_SIZE,
        offset: page * PAGE_SIZE,
      })
      if (cancelled) return
      setLoading(false)
      setError(result.ok ? null : result.error)
      if (result.ok) setData(result.value)
    }, 220)
    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, page])

  const onQueryChange = useCallback((next: { search: string; filters: Record<string, string> }) => {
    setPage(0)
    setQuery({ ...EMPTY, ...next.filters, search: next.search })
  }, [])

  const titles = useMemo(() => new Map(elections.map((item) => [item.id, item.title])), [elections])
  const electionCell = (id: string | null) =>
    id ? <ElectionName id={id} title={titles.get(id) ?? id} /> : <span className="muted">Whole server</span>

  const columns: Column<AuditEvent>[] = [
    { key: 'created_at', header: 'When', width: '180px', render: (event) => <span className="num nowrap">{formatInstant(event.created_at)}</span> },
    {
      key: 'actor_label',
      header: 'Who',
      width: '150px',
      render: (event) => (
        <span className="cell-lines">
          <strong>{actorName(event)}</strong>
          <span className="muted">{actorKind(event)}</span>
        </span>
      ),
    },
    {
      key: 'summary',
      header: 'What',
      render: (event) => (
        <button type="button" className="cell-button" onClick={() => setOpen(event)}>
          <strong>{actionLabel(event.action)}</strong>
          <span className="muted">{event.summary}</span>
        </button>
      ),
    },
    { key: 'election_id', header: 'Election', secondary: true, width: '20%', render: (event) => electionCell(event.election_id) },
    { key: 'result', header: 'Outcome', width: '110px', render: (event) => (event.result === 'success' ? <span className="muted">Succeeded</span> : <ResultBadge result={event.result} />) },
  ]

  // The server applies these. `match` is only used by tables that filter in the page.
  const match = () => true
  const filters: FilterDef<AuditEvent>[] = [
    { key: 'result', label: 'Outcome', match, options: Object.entries(RESULT_LABELS).map(([value, label]) => ({ value, label })) },
    { key: 'election', label: 'Election', match, options: elections.map((item) => ({ value: item.id, label: item.title })) },
    { key: 'actor', label: 'Who', match, options: [{ value: 'admin', label: 'Admins' }, { value: 'system', label: 'The server' }, { value: 'voter', label: 'Voters' }] },
    { key: 'action', label: 'Action', match, options: (data?.actions ?? []).map((value) => ({ value, label: actionLabel(value) })) },
  ]

  return (
    <>
      <PageHead title="Audit log" description="Everything done on this server, including what was refused. Entries can’t be edited." />
      {error && <Notice tone="stop">{error}</Notice>}
      {!data && !error && <Loading label="Loading the audit log…" />}
      {data && (
        <Sheet flush>
          <DataTable
            columns={columns}
            rows={data.rows}
            rowKey={(row) => row.id}
            caption="Audit log"
            searchPlaceholder="Search what happened, or a request ID"
            emptyTitle="Nothing recorded yet"
            filters={filters}
            onRowClick={setOpen}
            server={{ total: data.total, page, pageSize: PAGE_SIZE, loading, onPageChange: setPage, onQueryChange }}
          />
        </Sheet>
      )}
      {open && (
        <SidePanel title={actionLabel(open.action)} description={open.summary} onClose={() => setOpen(null)}>
          <Facts
            columns={1}
            items={[
              { label: 'When', value: formatInstant(open.created_at) },
              { label: 'Who', value: `${actorName(open)} (${actorKind(open)})` },
              { label: 'Outcome', value: <ResultBadge result={open.result} /> },
              { label: 'Election', value: electionCell(open.election_id) },
              Boolean(open.from_status && open.to_status) && { label: 'Change', value: `${open.from_status} to ${open.to_status}` },
              { label: 'Resource', value: open.resource || '–' },
              { label: 'Action code', value: open.action },
              { label: 'Request ID', value: open.request_id || '–' },
              { label: 'Network address', value: open.ip ?? '–' },
            ]}
          />
        </SidePanel>
      )}
    </>
  )
}
