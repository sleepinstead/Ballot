/**
 * Searchable, filterable, sortable tables.
 *
 * The administration interface is mostly tables, and an operator's first
 * question about any of them is "where is the thing I want". So the same
 * toolbar, paging and empty state are implemented once here rather than per
 * screen, and each screen only describes its own columns.
 *
 * Two paging modes, because the platform has both kinds of data:
 *
 * - `client`  the server returned the whole set (an election's roll, the
 *             candidate list). Search and paging happen in the browser.
 * - `server`  the endpoint pages and filters itself (the audit trail, the
 *             security log). Search and paging are sent as parameters and the
 *             row count comes from the response.
 *
 * Selecting rows and per-row actions are optional, because a log is read-only
 * and a roll is not.
 */

import { useMemo, useState, type ReactNode } from 'react'
import { Icon } from '../../ui/Icon'
import { Button, Empty, IconButton, MarkBox, Select, TextButton } from '../../ui/kit'

export type Column<T> = {
  key: string
  header: ReactNode
  /** Cell body. Defaults to the raw value for that key. */
  render?: (row: T) => ReactNode
  align?: 'left' | 'right'
  width?: string
  /** Value used for sorting and searching. Defaults to the raw value. */
  value?: (row: T) => string | number
  /** Hidden below this width to keep dense tables readable on a laptop. */
  secondary?: boolean
  sortable?: boolean
}

export type FilterDef<T> = {
  key: string
  label: string
  /** Applies when a filter is active. */
  match: (row: T, value: string) => boolean
  options: { value: string; label: string }[]
}

export type SortState = { key: string; direction: 'asc' | 'desc' } | null

export type DataTableProps<T> = {
  columns: Column<T>[]
  rows: T[]
  rowKey: (row: T) => string | number
  /** Shown in the toolbar as the placeholder and used for free-text search. */
  searchPlaceholder?: string
  /** Columns whose values free-text search covers. Defaults to every column. */
  searchKeys?: string[]
  filters?: FilterDef<T>[]
  /** Extra controls rendered on the right of the toolbar. */
  toolbar?: ReactNode
  emptyTitle?: string
  emptyBody?: ReactNode
  pageSize?: number
  /** Enables the row checkbox column. */
  selectable?: boolean
  selected?: number[]
  onSelectedChange?: (ids: number[]) => void
  rowActions?: (row: T) => ReactNode
  /** Names a row for its checkbox and its menu. */
  rowLabel?: (row: T) => string
  /**
   * Makes the whole row a pointer target. The row must also hold a real link or
   * button that does the same thing, because this is not reachable by keyboard.
   */
  onRowClick?: (row: T) => void
  /** Bulk actions, shown in a bar while rows are selected. */
  selectionActions?: ReactNode
  caption: string
  /**
   * Present when the endpoint filters and pages itself. Local filtering and
   * paging are then skipped, and toolbar changes are reported upward instead.
   */
  server?: {
    total: number
    page: number
    pageSize: number
    loading?: boolean
    onPageChange: (page: number) => void
    onQueryChange: (query: { search: string; filters: Record<string, string> }) => void
  }
}

/** The filter value that means no filter. */
const ALL = 'all'

export function DataTable<T>({
  columns,
  rows,
  rowKey,
  searchPlaceholder = 'Search…',
  searchKeys,
  filters = [],
  toolbar,
  emptyTitle = 'Nothing to show',
  emptyBody,
  pageSize = 25,
  selectable = false,
  selected = [],
  onSelectedChange,
  rowActions,
  rowLabel,
  onRowClick,
  selectionActions,
  caption,
  server,
}: DataTableProps<T>) {
  const [search, setSearch] = useState('')
  const [active, setActive] = useState<Record<string, string>>({})
  const [sort, setSort] = useState<SortState>(null)
  const [page, setPage] = useState(0)

  const valueOf = (row: T, column: Column<T>): string | number => {
    if (column.value) return column.value(row)
    const raw = (row as Record<string, unknown>)[column.key]
    return raw === null || raw === undefined ? '' : (raw as string | number)
  }

  // In server mode the rows are already filtered, sorted and paged, so the
  // local pass is skipped entirely rather than re-applied to a page of results.
  const local = useMemo(() => {
    const needle = search.trim().toLowerCase()
    const searched = needle
      ? rows.filter((row) => {
          const keys = searchKeys ?? columns.map((column) => column.key)
          return keys.some((key) => {
            const column = columns.find((item) => item.key === key)
            return column ? String(valueOf(row, column)).toLowerCase().includes(needle) : false
          })
        })
      : rows
    const withFilters = Object.entries(active).reduce(
      (accumulator, [key, value]) => {
        const filter = filters.find((item) => item.key === key)
        return filter && value ? accumulator.filter((row) => filter.match(row, value)) : accumulator
      },
      searched,
    )
    if (!sort) return withFilters
    const column = columns.find((item) => item.key === sort.key)
    if (!column) return withFilters
    const direction = sort.direction === 'asc' ? 1 : -1
    return [...withFilters].sort((left, right) => {
      const a = valueOf(left, column)
      const b = valueOf(right, column)
      if (typeof a === 'number' && typeof b === 'number') return (a - b) * direction
      return String(a).localeCompare(String(b), undefined, { numeric: true }) * direction
    })
  }, [rows, search, active, sort, columns, searchKeys, filters])

  const filtered = server ? rows : local
  const total = server ? server.total : local.length
  const size = server ? server.pageSize : pageSize
  const currentPage = server ? server.page : Math.min(page, Math.max(0, Math.ceil(filtered.length / pageSize) - 1))
  const pageCount = Math.max(1, Math.ceil(total / size))
  const visible = server ? filtered : filtered.slice(currentPage * pageSize, currentPage * pageSize + pageSize)

  const reportQuery = (nextSearch: string, nextActive: Record<string, string>) => {
    server?.onQueryChange({ search: nextSearch, filters: nextActive })
  }

  const toggleSort = (key: string) => {
    setSort((current) =>
      current?.key === key ? { key, direction: current.direction === 'asc' ? 'desc' : 'asc' } : { key, direction: 'asc' },
    )
  }

  const changePage = (next: number) => {
    const bounded = Math.max(0, Math.min(pageCount - 1, next))
    if (server) server.onPageChange(bounded)
    else setPage(bounded)
  }

  const toggleRow = (id: number) => {
    onSelectedChange?.(selected.includes(id) ? selected.filter((item) => item !== id) : [...selected, id])
  }

  const allVisibleSelected = visible.length > 0 && visible.every((row) => selected.includes(Number(rowKey(row))))
  const searching = search.trim().length > 0 || Object.values(active).some(Boolean)

  const labelOf = (row: T) => rowLabel?.(row) ?? String(rowKey(row))
  const clear = () => {
    setSearch('')
    setActive({})
    setPage(0)
    if (server) reportQuery('', {})
  }

  return (
    <div className="table-block">
      {(searchPlaceholder || filters.length > 0 || toolbar) && (
        <div className="table-tools">
          {searchPlaceholder && (
            <div className="search">
              <Icon name="search" />
              <input
                type="search"
                value={search}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                onChange={(event) => {
                  setSearch(event.target.value)
                  if (server) reportQuery(event.target.value, active)
                  else setPage(0)
                }}
              />
            </div>
          )}
          {filters.map((filter) => (
            <Select
              key={filter.key}
              label={filter.label}
              className="table-filter"
              value={active[filter.key] || ALL}
              options={[{ value: ALL, label: `${filter.label}: all` }, ...filter.options]}
              onChange={(value) => {
                const next = { ...active, [filter.key]: value === ALL ? '' : value }
                setActive(next)
                if (server) reportQuery(search, next)
                else setPage(0)
              }}
            />
          ))}
          <p className="table-count" role="status">
            {searching ? `${total.toLocaleString('en-US')} found ` : ''}
            {searching && <TextButton onClick={clear}>Clear</TextButton>}
          </p>
          {toolbar && <div className="table-tools-end">{toolbar}</div>}
        </div>
      )}

      {filtered.length === 0 ? (
        rows.length === 0 && !searching ? (
          <Empty title={emptyTitle} compact>
            {emptyBody}
          </Empty>
        ) : (
          <Empty title="No matches" compact action={<Button onClick={clear}>Clear search and filters</Button>}>
            <p>Nothing here fits that search.</p>
          </Empty>
        )
      ) : (
        <div className="table-scroll">
          <table className="table">
            <caption className="sr-only">{caption}</caption>
            <thead>
              <tr>
                {selectable && (
                  <th className="col-check">
                    <MarkBox
                      checked={allVisibleSelected}
                      indeterminate={!allVisibleSelected && visible.some((row) => selected.includes(Number(rowKey(row))))}
                      aria-label="Select every row on this page"
                      onCheckedChange={() => {
                        const ids = visible.map((row) => Number(rowKey(row)))
                        onSelectedChange?.(
                          allVisibleSelected
                            ? selected.filter((id) => !ids.includes(id))
                            : [...new Set([...selected, ...ids])],
                        )
                      }}
                    />
                  </th>
                )}
                {columns.map((column) => (
                  <th
                    key={column.key}
                    data-align={column.align}
                    data-secondary={column.secondary || undefined}
                    style={column.width ? { width: column.width } : undefined}
                    aria-sort={sort?.key === column.key ? (sort.direction === 'asc' ? 'ascending' : 'descending') : undefined}
                  >
                    {column.sortable === false || server ? (
                      column.header
                    ) : (
                      <button type="button" className="table-sort" onClick={() => toggleSort(column.key)}>
                        {column.header}
                        <Icon name={sort?.key === column.key ? (sort.direction === 'asc' ? 'sort-asc' : 'sort-desc') : 'chevrons'} size={14} />
                      </button>
                    )}
                  </th>
                ))}
                {rowActions && (
                  <th className="col-actions">
                    <span className="sr-only">Actions</span>
                  </th>
                )}
              </tr>
            </thead>
            <tbody>
              {visible.map((row) => {
                const id = Number(rowKey(row))
                const isSelected = selectable && selected.includes(id)
                return (
                  <tr
                    key={String(rowKey(row))}
                    data-selected={isSelected || undefined}
                    data-clickable={onRowClick ? true : undefined}
                    onClick={
                      onRowClick
                        ? (event) => {
                            // A press on a control inside the row belongs to that control.
                            if ((event.target as HTMLElement).closest('a, button, label, [role="menu"]')) return
                            onRowClick(row)
                          }
                        : undefined
                    }
                  >
                    {selectable && (
                      <td className="col-check">
                        <MarkBox checked={isSelected} aria-label={`Select ${labelOf(row)}`} onCheckedChange={() => toggleRow(id)} />
                      </td>
                    )}
                    {columns.map((column) => (
                      <td
                        key={column.key}
                        data-align={column.align}
                        data-secondary={column.secondary || undefined}
                        data-label={typeof column.header === 'string' ? column.header : undefined}
                      >
                        {column.render ? column.render(row) : String(valueOf(row, column)) || '–'}
                      </td>
                    ))}
                    {rowActions && <td className="col-actions">{rowActions(row)}</td>}
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      )}

      {pageCount > 1 && (
        <nav className="table-pager" aria-label={`Pages of ${caption}`}>
          <span className="num">
            {(currentPage * size + 1).toLocaleString('en-US')} to {Math.min(total, (currentPage + 1) * size).toLocaleString('en-US')} of{' '}
            {total.toLocaleString('en-US')}
          </span>
          <span className="table-pager-steps">
            <IconButton icon="chevron-left" label="Previous page" variant="secondary" side="top" disabled={currentPage === 0} onClick={() => changePage(currentPage - 1)} />
            <span className="num">
              Page {currentPage + 1} of {pageCount}
            </span>
            <IconButton icon="chevron-right" label="Next page" variant="secondary" side="top" disabled={currentPage >= pageCount - 1} onClick={() => changePage(currentPage + 1)} />
          </span>
        </nav>
      )}

      {selectable && selected.length > 0 && (
        <div className="selection-bar" role="region" aria-label="Selected rows">
          <strong className="num">{selected.length.toLocaleString('en-US')} selected</strong>
          <div className="selection-bar-actions">
            {selectionActions}
            <Button variant="quiet" onClick={() => onSelectedChange?.([])}>
              Clear
            </Button>
          </div>
        </div>
      )}
    </div>
  )
}
