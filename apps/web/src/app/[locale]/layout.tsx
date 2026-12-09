import type { Metadata } from 'next'
import { IBM_Plex_Sans, Instrument_Sans, Unbounded } from 'next/font/google'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages, getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import '../globals.css'
import { ThemeProvider } from '@/components/providers/theme-provider'
import { NextAuthProvider } from '@/components/providers/session-provider'
import { isLocale, locales } from '@/lib/locales'
import { config } from '@/lib/config'
import { Toaster } from 'sonner'
import { MotionProvider } from '@/components/providers/motion-provider'

const ibmPlexSans = IBM_Plex_Sans({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-body',
  display: 'swap',
})

const instrumentSans = Instrument_Sans({
  subsets: ['latin', 'latin-ext'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-ui',
  display: 'swap',
})

const unbounded = Unbounded({
  subsets: ['latin', 'latin-ext'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
})

export async function generateMetadata({ params: { locale } }: { params: { locale: string } }): Promise<Metadata> {
  const t = await getTranslations({ locale, namespace: 'metadata' })
  return {
    title: {
      default: t('title', { productName: config.productName }),
      template: t('titleTemplate', { productName: config.productName }),
    },
    description: t('description', { productName: config.productName }),
  }
}

export function generateStaticParams() {
  return locales.map((locale) => ({ locale }))
}

export default async function LocaleLayout({
  children,
  params: { locale }
}: {
  children: React.ReactNode
  params: { locale: string }
}) {
  if (!isLocale(locale)) {
    notFound()
  }

  const messages = await getMessages()

  return (
    <html lang={locale} suppressHydrationWarning>
      <body
        className={`${ibmPlexSans.variable} ${instrumentSans.variable} ${unbounded.variable} font-body`}
      >
        <ThemeProvider
          attribute="class"
          defaultTheme="dark"
          enableSystem
          disableTransitionOnChange
        >
          <NextAuthProvider>
            <NextIntlClientProvider messages={messages}>
              <MotionProvider>
                <div className="min-h-screen bg-background text-foreground">
                  {children}
                  <Toaster richColors />
                </div>
              </MotionProvider>
            </NextIntlClientProvider>
          </NextAuthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
