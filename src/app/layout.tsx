import type { Metadata } from 'next'
import { Barlow_Condensed, Plus_Jakarta_Sans, JetBrains_Mono } from 'next/font/google'
import './globals.css'
import { ThemeProvider } from '@/components/theme-provider'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'

const jakarta = Plus_Jakarta_Sans({
  variable: '--font-sans',
  subsets: ['latin'],
  display: 'swap',
})

// Big condensed editorial headings (Barlow Condensed, as in FlexShala).
const barlowCondensed = Barlow_Condensed({
  variable: '--font-display',
  weight: ['500', '600', '700'],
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
  // No metadataBase: no production domain is confirmed yet (see src/lib/site.ts).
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
      className={`${jakarta.variable} ${barlowCondensed.variable} ${jetbrains.variable} h-full antialiased`}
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
            <Toaster closeButton position="top-right" />
          </TooltipProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
