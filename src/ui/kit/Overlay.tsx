/**
 * Everything that opens over the page: dialogs, side panels, menus and popovers.
 *
 * Base UI supplies the behaviour that is easy to get wrong by hand: focus moves
 * in, stays in, and returns to the control that opened it; Escape closes the top
 * layer only; the page behind stops scrolling and is hidden from screen readers.
 */

import { useState, type ReactElement, type ReactNode, type RefObject } from 'react'
import { Dialog as BaseDialog } from '@base-ui/react/dialog'
import { Drawer } from '@base-ui/react/drawer'
import { Menu as BaseMenu } from '@base-ui/react/menu'
import { Popover as BasePopover } from '@base-ui/react/popover'
import { Icon, type IconName } from '../Icon'
import { Button, type ButtonProps } from './Button'

/**
 * A dialog, mounted while it is needed.
 *
 * `onClose` runs after the closing animation, so a caller can keep the plain
 * `{open && <Dialog/>}` shape and still get an exit.
 */
export function Dialog({
  title,
  description,
  onClose,
  children,
  footer,
  size = 'md',
  initialFocus,
  dismissable = true,
}: {
  title: ReactNode
  description?: ReactNode
  onClose: () => void
  children?: ReactNode
  footer?: ReactNode
  size?: 'sm' | 'md' | 'lg'
  initialFocus?: RefObject<HTMLElement | null>
  dismissable?: boolean
}) {
  const [open, setOpen] = useState(true)
  return (
    <BaseDialog.Root
      open={open}
      disablePointerDismissal={!dismissable}
      onOpenChange={(next) => setOpen(next)}
      onOpenChangeComplete={(next) => {
        if (!next) onClose()
      }}
    >
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="scrim" />
        <BaseDialog.Viewport className="dialog-viewport">
          <BaseDialog.Popup className={`dialog dialog-${size}`} initialFocus={initialFocus}>
            <header className="dialog-head">
              <BaseDialog.Title className="dialog-title">{title}</BaseDialog.Title>
              <BaseDialog.Close className="btn btn-quiet btn-md btn-icon" aria-label="Close">
                <Icon name="close" />
              </BaseDialog.Close>
            </header>
            <div className="dialog-body">
              {description && <BaseDialog.Description className="dialog-desc">{description}</BaseDialog.Description>}
              {children}
            </div>
            {footer && <footer className="dialog-foot">{footer}</footer>}
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}

/** Closes the dialog it is inside. */
export function DialogClose({ children = 'Cancel', ...rest }: ButtonProps) {
  return <BaseDialog.Close render={<Button {...rest}>{children}</Button>} />
}

/** A panel that slides in from an edge and can be swiped away. */
export function SidePanel({
  title,
  description,
  onClose,
  side = 'right',
  children,
  footer,
  label,
}: {
  title?: ReactNode
  description?: ReactNode
  onClose: () => void
  side?: 'left' | 'right'
  children: ReactNode
  footer?: ReactNode
  /** Accessible name when there is no visible title. */
  label?: string
}) {
  const [open, setOpen] = useState(true)
  return (
    <Drawer.Root
      open={open}
      swipeDirection={side}
      onOpenChange={(next) => setOpen(next)}
      onOpenChangeComplete={(next) => {
        if (!next) onClose()
      }}
    >
      <Drawer.Portal>
        <Drawer.Backdrop className="scrim" />
        <Drawer.Viewport className="panel-viewport" data-side={side}>
          <Drawer.Popup className="panel" data-side={side} aria-label={title ? undefined : label}>
            {title && (
              <header className="dialog-head">
                <div>
                  <Drawer.Title className="dialog-title">{title}</Drawer.Title>
                  {description && <Drawer.Description className="dialog-desc">{description}</Drawer.Description>}
                </div>
                <Drawer.Close className="btn btn-quiet btn-md btn-icon" aria-label="Close">
                  <Icon name="close" />
                </Drawer.Close>
              </header>
            )}
            <Drawer.Content className={title ? 'panel-body' : 'panel-bare'}>{children}</Drawer.Content>
            {footer && <footer className="dialog-foot">{footer}</footer>}
          </Drawer.Popup>
        </Drawer.Viewport>
      </Drawer.Portal>
    </Drawer.Root>
  )
}

export function SidePanelClose({ children = 'Cancel', ...rest }: ButtonProps) {
  return <Drawer.Close render={<Button {...rest}>{children}</Button>} />
}

export type MenuEntry =
  | {
      label: string
      detail?: string
      icon?: IconName
      onSelect: () => void
      disabled?: boolean
      tone?: 'danger'
    }
  | 'rule'
  | false
  | null
  | undefined

export function Menu({
  trigger,
  items,
  header,
  align = 'end',
  side = 'bottom',
}: {
  trigger: ReactElement
  items: MenuEntry[]
  header?: ReactNode
  align?: 'start' | 'center' | 'end'
  side?: 'top' | 'bottom' | 'right'
}) {
  const entries = items.filter(Boolean) as Exclude<MenuEntry, false | null | undefined>[]
  return (
    <BaseMenu.Root>
      <BaseMenu.Trigger render={trigger as ReactElement<Record<string, unknown>>} />
      <BaseMenu.Portal>
        <BaseMenu.Positioner className="layer-pop" align={align} side={side} sideOffset={6}>
          <BaseMenu.Popup className="pop menu">
            {header && <div className="menu-head">{header}</div>}
            {entries.map((item, index) =>
              item === 'rule' ? (
                <BaseMenu.Separator key={`rule-${index}`} className="menu-rule" />
              ) : (
                <BaseMenu.Item
                  key={item.label}
                  className="option menu-item"
                  data-tone={item.tone}
                  disabled={item.disabled}
                  onClick={item.onSelect}
                >
                  {item.icon && <Icon name={item.icon} size={17} />}
                  <span className="option-text">
                    {item.label}
                    {item.detail && <span className="option-detail">{item.detail}</span>}
                  </span>
                </BaseMenu.Item>
              ),
            )}
          </BaseMenu.Popup>
        </BaseMenu.Positioner>
      </BaseMenu.Portal>
    </BaseMenu.Root>
  )
}

/** The three-dot menu at the end of a row. */
export function RowMenu({ label, items }: { label: string; items: MenuEntry[] }) {
  if (!items.some(Boolean)) return null
  return (
    <Menu
      items={items}
      trigger={
        <button type="button" className="btn btn-quiet btn-sm btn-icon" aria-label={label}>
          <Icon name="more" />
        </button>
      }
    />
  )
}

export function Popover({
  trigger,
  title,
  children,
  align = 'end',
}: {
  trigger: ReactElement
  title?: ReactNode
  children: ReactNode
  align?: 'start' | 'center' | 'end'
}) {
  return (
    <BasePopover.Root>
      <BasePopover.Trigger render={trigger as ReactElement<Record<string, unknown>>} />
      <BasePopover.Portal>
        <BasePopover.Positioner className="layer-pop" align={align} sideOffset={8}>
          <BasePopover.Popup className="pop popover">
            {title && <BasePopover.Title className="popover-title">{title}</BasePopover.Title>}
            {children}
          </BasePopover.Popup>
        </BasePopover.Positioner>
      </BasePopover.Portal>
    </BasePopover.Root>
  )
}
