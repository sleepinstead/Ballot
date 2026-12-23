/**
 * Bulk voter import.
 *
 * The realistic way to build a roll is to paste a list an organisation already
 * has, so the import is a paste rather than a file upload: no upload endpoint, no
 * temporary copies of personal data, and the operator can see exactly what will
 * be sent before sending it.
 *
 * Parsing happens in the browser purely to report problems at the line they
 * occur. The server parses and validates the same batch again, so a hand-crafted
 * request cannot bypass the checks.
 */

import { useMemo, useState } from 'react'
import { electionApi, type RollVoterInput } from '../../lib/api'
import type { ElectionSummary } from '../../lib/types'
import { Button, Dialog, DialogClose, Field, Notice, TextArea } from '../../ui/kit'
import { useElevation } from '../control/elevation'
import { plural } from '../control/shared'

const EXAMPLE = `voter_id, full_name, phone, email, external_ref
STU-2026-0100, Priya Nair, 9876500000, priya@example.com, Computer Science`

/** The server refuses a larger batch, so the limit is caught before sending. */
const MAX_ROWS = 500

type ParseResult = { voters: RollVoterInput[]; problems: string[] }

/**
 * Split a pasted list into roll records.
 *
 * Reports every bad line rather than stopping at the first, so one typo does not
 * hide the rest of the problems in a large file.
 */
function parseCsv(text: string): ParseResult {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0)

  const problems: string[] = []
  if (lines.length === 0) return { voters: [], problems: ['Nothing to import.'] }

  const hasHeader = lines[0].toLowerCase().includes('voter_id')
  const rows = hasHeader ? lines.slice(1) : lines
  if (rows.length === 0) return { voters: [], problems: ['The header row is present but there are no voter rows.'] }

  const voters: RollVoterInput[] = []
  const seen = new Set<string>()

  rows.forEach((line, index) => {
    const lineNumber = index + (hasHeader ? 2 : 1)
    const cells = line.split(',').map((cell) => cell.trim())
    if (cells.length < 2) {
      problems.push(`Line ${lineNumber}: expected at least an identifier and a name.`)
      return
    }
    const voterId = cells[0]
    if (!voterId) {
      problems.push(`Line ${lineNumber}: the identifier is empty.`)
      return
    }
    if (seen.has(voterId.toLowerCase())) {
      problems.push(`Line ${lineNumber}: ${voterId} appears twice in this paste.`)
      return
    }
    seen.add(voterId.toLowerCase())
    voters.push({
      voter_id: voterId,
      full_name: cells[1],
      phone: cells[2] ?? '',
      email: cells[3] ?? '',
      // Trailing columns from an older list are ignored rather than rejected, so
      // an export made before passcodes were removed still imports cleanly.
      external_ref: cells[4] ?? '',
    })
  })

  if (voters.length > MAX_ROWS) {
    problems.push(`${voters.length} rows is over the limit of ${MAX_ROWS}. Import the list in parts.`)
  }
  return { voters, problems }
}

export function RollImport({
  election,
  onCancel,
  onImported,
}: {
  election: ElectionSummary
  onCancel: () => void
  onImported: (added: number, skipped: string[]) => void
}) {
  const { run } = useElevation()
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const parsed = useMemo<ParseResult>(() => (text.trim() ? parseCsv(text) : { voters: [], problems: [] }), [text])
  const ready = parsed.voters.length > 0 && parsed.problems.length === 0

  const submit = async () => {
    if (!ready) return
    setBusy(true)
    setError(null)
    const outcome = await run({ permission: 'voter.import' }, () =>
      electionApi.addVoters(election.id, parsed.voters),
    )
    setBusy(false)
    if (outcome.status === 'failed') {
      setError(outcome.error)
      return
    }
    if (outcome.status === 'cancelled') return
    onImported(outcome.value.added, outcome.value.skipped)
  }

  return (
    <Dialog
      size="lg"
      title="Import voters"
      description={election.title}
      onClose={onCancel}
      footer={
        <>
          <DialogClose>Cancel</DialogClose>
          <Button variant="primary" disabled={!ready} loading={busy} onClick={() => void submit()}>
            {busy ? 'Importing…' : ready ? `Import ${plural(parsed.voters.length, 'voter')}` : 'Import voters'}
          </Button>
        </>
      }
    >
      <p>Paste one voter per line, with commas between the columns. The header row is optional.</p>
      <pre className="example">{EXAMPLE}</pre>
      <Field
        label="Voter list"
        hint={`Up to ${MAX_ROWS} rows at a time. Anyone already on the list is skipped, not overwritten.`}
      >
        <TextArea rows={9} value={text} spellCheck={false} onChange={(event) => setText(event.target.value)} />
      </Field>

      {parsed.problems.length > 0 && (
        <Notice tone="stop" title={`${plural(parsed.problems.length, 'problem')} to fix`}>
          <ul className="bullets">
            {parsed.problems.slice(0, 8).map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
            {parsed.problems.length > 8 && <li>And {parsed.problems.length - 8} more.</li>}
          </ul>
        </Notice>
      )}
      {error && <Notice tone="stop">{error}</Notice>}
      {ready && <Notice tone="open">{plural(parsed.voters.length, 'voter')} ready to import.</Notice>}
      {election.rules.requireOtp && (
        <Notice>This election sends one-time codes. A voter with no phone or email on the list can&rsquo;t receive one, so they won&rsquo;t be able to vote.</Notice>
      )}
    </Dialog>
  )
}
