import type { Metadata } from 'next'
import { Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google'
import './globals.css'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'
import { SITE_URL } from '@/lib/site'

const jakarta = Plus_Jakarta_Sans({
  variable: '--font-sans',
  subsets: ['latin'],
  display: 'swap',
})

const jetbrains = JetBrains_Mono({
  variable: '--font-geist-mono',
  subsets: ['latin'],
  display: 'swap',
})

export const metadata: Metadata = {
  title: 'College Companion — Your campus, beautifully organised',
  description:
    'A modern student companion: attendance, assignments, notes, complaints, timetable and more — built for students.',
  // Derived from APP_URL / NEXT_PUBLIC_APP_URL (src/lib/site.ts) so the
  // real domain attaches by config, not code (Phase 3, C4).
  metadataBase: new URL(SITE_URL),
  openGraph: {
    type: 'website',
    siteName: 'College Companion',
    title: 'College Companion — Your campus, beautifully organised',
    description:
      'Attendance, assignments, notes, complaints, timetable and more — every part of student life in one calm, modern workspace.',
    locale: 'en_IN',
  },
  twitter: {
    card: 'summary',
    title: 'College Companion — Your campus, beautifully organised',
    description:
      'Attendance, assignments, notes, complaints, timetable and more — every part of student life in one calm, modern workspace.',
  },
}

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode
}>) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${jakarta.variable} ${jetbrains.variable} h-full antialiased`}
    >
      <body className="bg-background text-foreground flex min-h-full flex-col">
        <ThemeProvider
          attribute="class"
          defaultTheme="system"
          enableSystem
          disableTransitionOnChange
        >
          <TooltipProvider delay={150}>
            {children}
            <Toaster richColors closeButton position="top-right" />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
