import type { Metadata } from 'next'
import { NextIntlClientProvider } from 'next-intl'
import { getMessages, getTranslations } from 'next-intl/server'
import { notFound } from 'next/navigation'
import '../globals.css'
import { ThemeProvider } from '@/components/providers/theme-provider'
import { NextAuthProvider } from '@/components/providers/session-provider'
import { isLocale, locales } from '@/lib/locales'
import { config } from '@/lib/config'
import { Toaster } from 'sonner'
import { fontVariableClasses } from '@/fonts'
import { MotionProvider } from '@/components/providers/motion-provider'
import { NavTimingReporter } from '@/components/dev/nav-timing-reporter'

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
      <body className={`${fontVariableClasses} font-body`}>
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
                  <NavTimingReporter />
                </div>
              </MotionProvider>
            </NextIntlClientProvider>
          </NextAuthProvider>
        </ThemeProvider>
      </body>
    </html>
  )
}
