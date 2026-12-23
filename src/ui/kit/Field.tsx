/**
 * Form controls.
 *
 * `Field` owns the label, the hint and the error, and wires all three to
 * whichever control sits inside it, so no form has to invent ids. The controls
 * share one height, one border and one focus ring.
 */

import { useId, useMemo, useState, type ComponentProps, type ReactNode } from 'react'
import { Checkbox } from '@base-ui/react/checkbox'
import { Combobox } from '@base-ui/react/combobox'
import { Field as BaseField } from '@base-ui/react/field'
import { NumberField } from '@base-ui/react/number-field'
import { OTPField } from '@base-ui/react/otp-field'
import { Radio } from '@base-ui/react/radio'
import { RadioGroup } from '@base-ui/react/radio-group'
import { Select as BaseSelect } from '@base-ui/react/select'
import { Switch as BaseSwitch } from '@base-ui/react/switch'
import { Icon } from '../Icon'
import { Mark } from './Paper'

export function Field({
  label,
  hint,
  error,
  optional,
  aside,
  className,
  children,
}: {
  label: ReactNode
  hint?: ReactNode
  error?: string | null
  optional?: boolean
  /** A small action on the label's line, such as "Forgot password?". */
  aside?: ReactNode
  className?: string
  children: ReactNode
}) {
  return (
    <BaseField.Root className={['field', className].filter(Boolean).join(' ')} invalid={Boolean(error)}>
      <div className="field-top">
        <BaseField.Label className="field-label">
          {label}
          {optional && <span className="field-optional"> (optional)</span>}
        </BaseField.Label>
        {aside}
      </div>
      {children}
      {hint && !error && <BaseField.Description className="field-hint">{hint}</BaseField.Description>}
      {error && (
        <BaseField.Error match className="field-error" role="alert">
          {error}
        </BaseField.Error>
      )}
    </BaseField.Root>
  )
}

/** Fields side by side, folding to one column when they run out of room. */
export function FieldRow({ children }: { children: ReactNode }) {
  return <div className="field-row">{children}</div>
}

export function TextInput({ className, ...rest }: ComponentProps<typeof BaseField.Control>) {
  return <BaseField.Control {...rest} className={['input', className].filter(Boolean).join(' ')} />
}

export function TextArea({ rows = 3, ...rest }: Omit<ComponentProps<'textarea'>, 'ref'>) {
  return (
    <BaseField.Control
      {...(rest as ComponentProps<typeof BaseField.Control>)}
      render={<textarea rows={rows} />}
      className="input input-area"
    />
  )
}

/** A password with a reveal button and a Caps Lock warning. */
export function PasswordInput({ onKeyDown, onKeyUp, onBlur, ...rest }: ComponentProps<typeof BaseField.Control>) {
  const [shown, setShown] = useState(false)
  const [caps, setCaps] = useState(false)
  const track = (event: { getModifierState?: (key: 'CapsLock') => boolean }) =>
    setCaps(event.getModifierState?.('CapsLock') ?? false)
  return (
    <>
      <div className="input-group">
        <BaseField.Control
          {...rest}
          type={shown ? 'text' : 'password'}
          onKeyDown={(event) => {
            track(event)
            onKeyDown?.(event)
          }}
          onKeyUp={(event) => {
            track(event)
            onKeyUp?.(event)
          }}
          onBlur={(event) => {
            setCaps(false)
            onBlur?.(event)
          }}
          className="input"
        />
        <button
          type="button"
          className="input-tool"
          aria-label={shown ? 'Hide password' : 'Show password'}
          aria-pressed={shown}
          onClick={() => setShown((value) => !value)}
        >
          <Icon name={shown ? 'eye-off' : 'eye'} />
        </button>
      </div>
      {caps && <p className="field-hint field-caps">Caps Lock is on.</p>}
    </>
  )
}

export function NumberInput({
  value,
  onChange,
  min,
  max,
  step = 1,
  suffix,
  disabled,
  id,
}: {
  value: number
  onChange: (value: number) => void
  min?: number
  max?: number
  step?: number
  suffix?: string
  disabled?: boolean
  id?: string
}) {
  return (
    <NumberField.Root
      id={id}
      value={value}
      min={min}
      max={max}
      step={step}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null) onChange(next)
      }}
    >
      <NumberField.Group className="number">
        <NumberField.Decrement className="number-step" aria-label="Decrease">
          <Icon name="minus" size={15} />
        </NumberField.Decrement>
        <NumberField.Input className="number-input" />
        {suffix && <span className="number-suffix">{suffix}</span>}
        <NumberField.Increment className="number-step" aria-label="Increase">
          <Icon name="plus" size={15} />
        </NumberField.Increment>
      </NumberField.Group>
    </NumberField.Root>
  )
}

/** A one-time code, one box per digit. Pasting the whole code fills every box. */
export function CodeInput({
  id,
  length,
  value,
  onChange,
  autoFocus,
  disabled,
  label,
}: {
  id: string
  length: number
  value: string
  onChange: (value: string) => void
  autoFocus?: boolean
  disabled?: boolean
  /** Names every box after the first, which takes the visible label. */
  label: string
}) {
  return (
    <OTPField.Root
      id={id}
      length={length}
      value={value}
      disabled={disabled}
      required
      onValueChange={(next) => onChange(next)}
      className="code-input"
    >
      {Array.from({ length }, (_, index) => (
        <OTPField.Input
          key={index}
          className="code-box"
          autoFocus={autoFocus && index === 0}
          aria-label={index === 0 ? undefined : `${label}, digit ${index + 1}`}
        />
      ))}
    </OTPField.Root>
  )
}

export type Option<V extends string = string> = { value: V; label: string; detail?: string }

export function Select<V extends string>({
  value,
  onChange,
  options,
  placeholder = 'Choose…',
  disabled,
  label,
  id,
  size = 'md',
  className,
}: {
  value: V | null
  onChange: (value: V) => void
  options: readonly Option<V>[]
  placeholder?: string
  disabled?: boolean
  /** Accessible name, when there is no Field around it. */
  label?: string
  id?: string
  size?: 'sm' | 'md'
  className?: string
}) {
  return (
    <BaseSelect.Root
      id={id}
      items={options as unknown as Option[]}
      value={value}
      disabled={disabled}
      onValueChange={(next) => {
        if (next !== null) onChange(next as V)
      }}
    >
      <BaseSelect.Trigger aria-label={label} className={['input', 'select', `select-${size}`, className].filter(Boolean).join(' ')}>
        <BaseSelect.Value className="select-value" placeholder={placeholder} />
        <BaseSelect.Icon className="select-icon">
          <Icon name="chevrons" size={15} />
        </BaseSelect.Icon>
      </BaseSelect.Trigger>
      <BaseSelect.Portal>
        <BaseSelect.Positioner className="layer-pop" sideOffset={6} alignItemWithTrigger={false}>
          <BaseSelect.Popup className="pop select-pop">
            <BaseSelect.List>
              {options.map((option) => (
                <BaseSelect.Item key={option.value} value={option.value} className="option">
                  <span className="option-text">
                    <BaseSelect.ItemText>{option.label}</BaseSelect.ItemText>
                    {option.detail && <span className="option-detail">{option.detail}</span>}
                  </span>
                  <BaseSelect.ItemIndicator className="option-tick">
                    <Icon name="check" size={16} strokeWidth={2.4} />
                  </BaseSelect.ItemIndicator>
                </BaseSelect.Item>
              ))}
            </BaseSelect.List>
          </BaseSelect.Popup>
        </BaseSelect.Positioner>
      </BaseSelect.Portal>
    </BaseSelect.Root>
  )
}

/** A select you can type into, for lists too long to scan: time zones, elections. */
export function SearchSelect({
  value,
  onChange,
  options,
  placeholder = 'Search…',
  empty = 'No matches.',
  disabled,
  label,
  id,
}: {
  value: string | null
  onChange: (value: string) => void
  options: readonly Option[]
  placeholder?: string
  empty?: string
  disabled?: boolean
  label?: string
  id?: string
}) {
  const selected = useMemo(() => options.find((option) => option.value === value) ?? null, [options, value])
  return (
    <Combobox.Root
      items={options as Option[]}
      value={selected}
      disabled={disabled}
      isItemEqualToValue={(a: Option, b: Option) => a.value === b.value}
      onValueChange={(next: Option | null) => {
        if (next) onChange(next.value)
      }}
    >
      <Combobox.Trigger id={id} aria-label={label} className="input select">
        <span className="select-value">{selected?.label ?? <span className="select-empty">Choose…</span>}</span>
        <Icon name="chevrons" size={15} className="select-icon" />
      </Combobox.Trigger>
      <Combobox.Portal>
        <Combobox.Positioner className="layer-pop" sideOffset={6} align="start">
          <Combobox.Popup className="pop select-pop" aria-label={label ?? placeholder}>
            <div className="pop-search">
              <Icon name="search" size={16} />
              <Combobox.Input placeholder={placeholder} aria-label={placeholder} />
            </div>
            <Combobox.Empty className="pop-empty">{empty}</Combobox.Empty>
            <Combobox.List className="pop-list">
              {(option: Option) => (
                <Combobox.Item key={option.value} value={option} className="option">
                  <span className="option-text">
                    {option.label}
                    {option.detail && <span className="option-detail">{option.detail}</span>}
                  </span>
                  <Combobox.ItemIndicator className="option-tick">
                    <Icon name="check" size={16} strokeWidth={2.4} />
                  </Combobox.ItemIndicator>
                </Combobox.Item>
              )}
            </Combobox.List>
          </Combobox.Popup>
        </Combobox.Positioner>
      </Combobox.Portal>
    </Combobox.Root>
  )
}

/** The square box you mark. Drawn, not ticked: the stroke is a pen stroke. */
export function MarkBox(props: ComponentProps<typeof Checkbox.Root>) {
  return (
    <Checkbox.Root {...props} className={['mark-box', props.className].filter(Boolean).join(' ')}>
      {props.indeterminate ? <span className="mark-box-some" /> : <Mark />}
    </Checkbox.Root>
  )
}

export function CheckField({
  checked,
  onChange,
  label,
  detail,
  disabled,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: ReactNode
  detail?: ReactNode
  disabled?: boolean
}) {
  const id = useId()
  return (
    <label className="choice" data-disabled={disabled || undefined}>
      <MarkBox
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onChange(next)}
        aria-labelledby={`${id}-label`}
        aria-describedby={detail ? `${id}-detail` : undefined}
      />
      <span className="choice-text">
        <span className="choice-label" id={`${id}-label`}>{label}</span>
        {detail && <span className="choice-detail" id={`${id}-detail`}>{detail}</span>}
      </span>
    </label>
  )
}

/** An on or off setting that takes effect as itself, rather than as part of a list. */
export function SwitchField({
  checked,
  onChange,
  label,
  detail,
  disabled,
}: {
  checked: boolean
  onChange: (value: boolean) => void
  label: ReactNode
  detail?: ReactNode
  disabled?: boolean
}) {
  const id = useId()
  return (
    <label className="choice choice-switch" data-disabled={disabled || undefined}>
      <span className="choice-text">
        <span className="choice-label" id={`${id}-label`}>{label}</span>
        {detail && <span className="choice-detail" id={`${id}-detail`}>{detail}</span>}
      </span>
      <BaseSwitch.Root
        checked={checked}
        disabled={disabled}
        onCheckedChange={(next) => onChange(next)}
        aria-labelledby={`${id}-label`}
        aria-describedby={detail ? `${id}-detail` : undefined}
        className="switch"
      >
        <BaseSwitch.Thumb className="switch-thumb" />
      </BaseSwitch.Root>
    </label>
  )
}

/** One choice from a few, each with room to say what it means. */
export function RadioCards<V extends string>({
  value,
  onChange,
  options,
  label,
  disabled,
}: {
  value: V
  onChange: (value: V) => void
  options: readonly Option<V>[]
  label: string
  disabled?: boolean
}) {
  const id = useId()
  return (
    <RadioGroup
      value={value}
      disabled={disabled}
      onValueChange={(next) => onChange(next as V)}
      aria-label={label}
      className="radio-cards"
    >
      {options.map((option) => (
        <label key={option.value} className="radio-card" data-checked={option.value === value || undefined} data-disabled={disabled || undefined}>
          <Radio.Root
            value={option.value}
            className="radio"
            aria-labelledby={`${id}-${option.value}`}
            aria-describedby={option.detail ? `${id}-${option.value}-d` : undefined}
          >
            <Radio.Indicator className="radio-dot" />
          </Radio.Root>
          <span className="choice-text">
            <span className="choice-label" id={`${id}-${option.value}`}>{option.label}</span>
            {option.detail && <span className="choice-detail" id={`${id}-${option.value}-d`}>{option.detail}</span>}
          </span>
        </label>
      ))}
    </RadioGroup>
  )
}
