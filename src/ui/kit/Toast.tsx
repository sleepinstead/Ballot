/**
 * Toasts: the short confirmation that something happened.
 *
 * Only for results the reader does not have to act on. An error that needs an
 * answer belongs beside the thing that failed, so it stays on the page.
 */

import type { ReactNode } from 'react'
import { Toast as BaseToast } from '@base-ui/react/toast'
import { Icon } from '../Icon'

const manager = BaseToast.createToastManager()

export const toast = {
  success: (title: string, description?: string) => {
    manager.add({ title, description, type: 'success' })
  },
  error: (title: string, description?: string) => {
    manager.add({ title, description, type: 'error', timeout: 9000, priority: 'high' })
  },
}

export function ToastProvider({ children }: { children: ReactNode }) {
  return (
    <BaseToast.Provider toastManager={manager} limit={3}>
      {children}
      <BaseToast.Portal>
        <BaseToast.Viewport className="toasts">
          <ToastList />
        </BaseToast.Viewport>
      </BaseToast.Portal>
    </BaseToast.Provider>
  )
}

function ToastList() {
  const { toasts } = BaseToast.useToastManager()
  return toasts.map((item) => (
    <BaseToast.Root key={item.id} toast={item} className="toast" data-tone={item.type}>
      <BaseToast.Content className="toast-content">
        <span className="toast-icon" aria-hidden="true">
          <Icon name={item.type === 'error' ? 'warning' : 'check'} size={16} strokeWidth={2.4} />
        </span>
        <div className="toast-text">
          <BaseToast.Title className="toast-title" />
          <BaseToast.Description className="toast-desc" />
        </div>
        <BaseToast.Close className="btn btn-quiet btn-sm btn-icon" aria-label="Dismiss">
          <Icon name="close" size={16} />
        </BaseToast.Close>
      </BaseToast.Content>
    </BaseToast.Root>
  ))
}
