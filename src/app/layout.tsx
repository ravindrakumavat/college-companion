import type { Metadata, Viewport } from 'next'
import { connection } from 'next/server'
import { headers } from 'next/headers'
import { Inter, JetBrains_Mono } from 'next/font/google'
import './globals.css'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { ServiceWorkerRegister } from '@/components/service-worker-register'
import { SITE_URL } from '@/lib/site'

const inter = Inter({
  variable: '--font-sans',
  subsets: ['latin'],
  display: 'swap',
})

const jetbrains = JetBrains_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
  display: 'swap',
  // Mono is used in a handful of places (times, codes) — don't let
  // it compete with Inter for first-paint bandwidth.
  preload: false,
})

// PWA (Phase 6, F2): manifest at src/app/manifest.webmanifest,
// icons in public/icons. themeColor matches the manifest.
export const viewport: Viewport = {
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
  themeColor: '#fafafa',
}

export const metadata: Metadata = {
  manifest: '/manifest.webmanifest',
  appleWebApp: {
    capable: true,
    title: 'Companion',
    statusBarStyle: 'default',
  },
  icons: {
    apple: '/icons/apple-touch-icon.png',
  },
  title: 'College Companion — attendance, assignments, timetable and complaints for your college',
  description:
    'A campus platform for colleges: attendance, assignments, timetable, notes, complaints, notifications and an AI companion. Free pilot: one department, one term.',
  // Derived from APP_URL / NEXT_PUBLIC_APP_URL (src/lib/site.ts) so the
  // real domain attaches by config, not code (Phase 3, C4).
  metadataBase: new URL(SITE_URL),
  openGraph: {
    type: 'website',
    siteName: 'College Companion',
    title: 'College Companion — attendance, assignments, timetable and complaints for your college',
    description:
      'Attendance, assignments, timetable, complaints and an AI companion — flat yearly pricing per college, students never pay.',
    locale: 'en_IN',
  },
  twitter: {
    card: 'summary',
    title: 'College Companion — attendance, assignments, timetable and complaints for your college',
    description:
      'Attendance, assignments, timetable, complaints and an AI companion — flat yearly pricing per college, students never pay.',
  },
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  // Dynamic rendering everywhere (D2): the nonce-based CSP in
  // src/proxy.ts only works when pages render per request — a
  // statically generated page cannot carry the request's nonce and
  // its inline scripts would be blocked. Authed pages already read
  // the session; this opts the public pages in too.
  await connection()
  // CSP nonce minted in src/proxy.ts. next-themes injects an inline
  // theme script that Next does not stamp automatically — without
  // the nonce prop the CSP would block it (theme flash / stuck
  // theme). Verified in the D2 local production check.
  const nonce = (await headers()).get('x-nonce') ?? undefined
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${inter.variable} ${jetbrains.variable} h-full antialiased`}
    >
      <body className="bg-background text-foreground flex min-h-full flex-col">
        <ThemeProvider
          nonce={nonce}
          attribute="class"
          defaultTheme="light"
          enableSystem
          disableTransitionOnChange
        >
          <TooltipProvider delay={150}>
            {/* Keyboard/screen-reader shortcut past the nav (D4 a11y).
                Visually hidden until focused. */}
            <a
              href="#main-content"
              className="bg-primary text-primary-foreground sr-only z-50 rounded-lg px-4 py-2 text-sm font-medium focus:not-sr-only focus:absolute focus:top-3 focus:left-3"
            >
              Skip to content
            </a>
            {children}
            <ServiceWorkerRegister />
            <Toaster closeButton position="top-right" />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
