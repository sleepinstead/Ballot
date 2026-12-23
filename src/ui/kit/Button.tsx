/**
 * Buttons.
 *
 * Four weights and no more: `primary` for the one thing a screen is for,
 * `secondary` for its alternatives, `quiet` for tools that should not compete,
 * and `danger` for actions that destroy or stop something. Every clickable
 * control in the product is one of these, a menu item, a tab or a link.
 */

import type { ComponentProps, ReactNode, Ref } from 'react'
import { Button as BaseButton } from '@base-ui/react/button'
import { Tooltip } from '@base-ui/react/tooltip'
import { Icon, type IconName } from '../Icon'

export type ButtonVariant = 'primary' | 'secondary' | 'quiet' | 'danger'
export type ButtonSize = 'sm' | 'md' | 'lg'

type Common = {
  variant?: ButtonVariant
  size?: ButtonSize
  icon?: IconName
  /** Trailing icon, for a control that opens something or moves on. */
  iconEnd?: IconName
  block?: boolean
}

function classes({ variant = 'secondary', size = 'md', block }: Common, extra?: string) {
  return ['btn', `btn-${variant}`, `btn-${size}`, block && 'btn-block', extra].filter(Boolean).join(' ')
}

export type ButtonProps = Common &
  Omit<ComponentProps<'button'>, 'ref'> & {
    ref?: Ref<HTMLElement>
    /** Shows a spinner and refuses clicks, while keeping keyboard focus where it was. */
    loading?: boolean
  }

export function Button({
  variant,
  size,
  icon,
  iconEnd,
  block,
  loading,
  disabled,
  className,
  children,
  type = 'button',
  ...rest
}: ButtonProps) {
  return (
    <BaseButton
      {...rest}
      type={type}
      disabled={disabled || loading}
      focusableWhenDisabled={loading}
      aria-busy={loading || undefined}
      className={classes({ variant, size, block }, className)}
    >
      {loading ? <span className="spin" aria-hidden="true" /> : icon && <Icon name={icon} />}
      {children && <span className="btn-text">{children}</span>}
      {iconEnd && <Icon name={iconEnd} />}
    </BaseButton>
  )
}

/** A link that looks like a button, for moves between pages. */
export function LinkButton({
  variant,
  size,
  icon,
  iconEnd,
  block,
  className,
  children,
  ...rest
}: Common & ComponentProps<'a'>) {
  return (
    <a {...rest} className={classes({ variant, size, block }, className)}>
      {icon && <Icon name={icon} />}
      <span className="btn-text">{children}</span>
      {iconEnd && <Icon name={iconEnd} />}
    </a>
  )
}

/** Text that acts. For small actions inside a sentence or beside a heading. */
export function TextButton({ className, type = 'button', ...rest }: ComponentProps<'button'>) {
  return <button {...rest} type={type} className={['text-btn', className].filter(Boolean).join(' ')} />
}

/** An icon on its own. The label is required and doubles as the tooltip. */
export function IconButton({
  icon,
  label,
  variant = 'quiet',
  size = 'md',
  tip,
  side = 'bottom',
  className,
  children,
  ...rest
}: Omit<ComponentProps<'button'>, 'ref'> & {
  ref?: Ref<HTMLElement>
  icon: IconName
  label: string
  variant?: ButtonVariant
  size?: ButtonSize
  /** Shorter tooltip text, when the accessible label is a full sentence. */
  tip?: string
  side?: 'top' | 'bottom' | 'left' | 'right'
}) {
  return (
    <Tip label={tip ?? label} side={side}>
      <BaseButton {...rest} type="button" aria-label={label} className={classes({ variant, size }, `btn-icon ${className ?? ''}`)}>
        <Icon name={icon} />
        {children}
      </BaseButton>
    </Tip>
  )
}

/** A short label on hover and on keyboard focus. Never the only place a fact appears. */
export function Tip({
  label,
  side = 'top',
  children,
}: {
  label: ReactNode
  side?: 'top' | 'bottom' | 'left' | 'right'
  children: React.ReactElement
}) {
  return (
    <Tooltip.Root>
      <Tooltip.Trigger render={children as React.ReactElement<Record<string, unknown>>} />
      <Tooltip.Portal>
        <Tooltip.Positioner side={side} sideOffset={8} className="layer-tip">
          <Tooltip.Popup className="tip">{label}</Tooltip.Popup>
        </Tooltip.Positioner>
      </Tooltip.Portal>
    </Tooltip.Root>
  )
}
