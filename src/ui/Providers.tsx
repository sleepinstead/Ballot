/**
 * What every screen needs around it.
 *
 * `disableStyleElements` matters in production: the content security policy
 * refuses inline <style> tags, so the few rules Base UI would inject are in
 * `styles/base.css` instead.
 */

import type { ReactNode } from 'react'
import { CSPProvider } from '@base-ui/react/csp-provider'
import { Tooltip } from '@base-ui/react/tooltip'
import { MotionConfig } from 'motion/react'
import { ToastProvider } from './kit/Toast'

export function Providers({ children }: { children: ReactNode }) {
  return (
    <CSPProvider disableStyleElements>
      <MotionConfig reducedMotion="user">
        <Tooltip.Provider delay={350}>
          <ToastProvider>{children}</ToastProvider>
        </Tooltip.Provider>
      </MotionConfig>
    </CSPProvider>
  )
}
