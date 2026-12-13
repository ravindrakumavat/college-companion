'use client'

import * as React from 'react'

// Registers the service worker (push + offline fallback, F2) once
// per page load in production. Registration alone does not enable
// push — that still needs the user's explicit opt-in in Settings,
// which reuses this same registration.
export function ServiceWorkerRegister() {
  React.useEffect(() => {
    if (process.env.NODE_ENV !== 'production') return
    if (!('serviceWorker' in navigator)) return
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // Offline fallback is progressive enhancement; a failed
      // registration must never break the app.
    })
  }, [])
  return null
}
