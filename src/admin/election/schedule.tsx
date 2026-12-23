/** The opening and closing time of an election, entered in the election's own zone. */

import { commonTimeZones, formatInZone } from '../../lib/time'
import { ELECTION_TYPES, ELECTION_TYPE_LABELS, type ElectionType } from '../../lib/types'
import { Field, FieldRow, TextInput, type Option } from '../../ui/kit'

export const TYPE_OPTIONS: readonly Option<ElectionType>[] = ELECTION_TYPES.map((value) => ({
  value,
  label: ELECTION_TYPE_LABELS[value],
}))

export function zoneOptions(current: string): Option[] {
  const zones = commonTimeZones()
  return (zones.includes(current) ? zones : [current, ...zones]).map((zone) => ({ value: zone, label: zone.replace(/_/g, ' ') }))
}

export function ScheduleFields({
  startsAt,
  endsAt,
  onStart,
  onEnd,
  startInstant,
  endInstant,
  timezone,
  disabled,
}: {
  startsAt: string
  endsAt: string
  onStart: (value: string) => void
  onEnd: (value: string) => void
  startInstant: string | null
  endInstant: string | null
  timezone: string
  disabled?: boolean
}) {
  const ordered = Boolean(startInstant && endInstant && Date.parse(endInstant) > Date.parse(startInstant))
  return (
    <>
      <FieldRow>
        <Field label="Voting opens">
          <TextInput type="datetime-local" value={startsAt} onChange={(event) => onStart(event.target.value)} disabled={disabled} required />
        </Field>
        <Field label="Voting closes" error={ordered ? null : 'The closing time has to be after the opening time.'}>
          <TextInput type="datetime-local" value={endsAt} onChange={(event) => onEnd(event.target.value)} disabled={disabled} required />
        </Field>
      </FieldRow>
      {ordered && startInstant && endInstant && timezone !== 'UTC' && (
        <p className="field-hint">
          In UTC: {formatInZone(startInstant, 'UTC')} to {formatInZone(endInstant, 'UTC')}.
        </p>
      )}
    </>
  )
}
