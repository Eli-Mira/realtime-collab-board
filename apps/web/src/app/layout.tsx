import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = {
  title: 'Realtime Collab Board',
  description:
    'Offline-first collaborative kanban with workspace RBAC, optimistic concurrency and live WebSocket sync.',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
