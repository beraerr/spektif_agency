'use client'

import { useState } from 'react'
import { getSession } from 'next-auth/react'
import { useParams, useRouter } from 'next/navigation'
import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { ThemeSwitcher } from '@/components/theme-switcher'
import { LanguageSwitcher } from '@/components/language-switcher'
import { InvalidCredentialsError, signInWithCredentials } from '@/lib/auth-client'
import { config } from '@/lib/config'
import { DEMO_ACCOUNTS } from '@/lib/demo-accounts'
import { homePath } from '@/lib/routes'
import type { Locale } from '@/lib/locales'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const router = useRouter()
  const t = useTranslations()

  const locale = useParams().locale as Locale

  const login = async (loginEmail: string, loginPassword: string) => {
    setIsLoading(true)
    setError('')

    try {
      await signInWithCredentials(loginEmail, loginPassword)
      const session = await getSession()
      if (!session) {
        throw new Error('Signed in, but NextAuth returned no session')
      }
      router.push(homePath(session.user.role, locale))
    } catch (error) {
      if (error instanceof InvalidCredentialsError) {
        setError(t('auth.invalidCredentials'))
      } else {
        console.error('Login failed:', error)
        setError(t('auth.loginFailed'))
      }
    } finally {
      setIsLoading(false)
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    await login(email, password)
  }

  const demoLabels = {
    admin: t('auth.demoAdmin'),
    employee: t('auth.demoEmployee'),
    accountant: t('auth.demoAccountant'),
    client: t('auth.demoClient'),
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background to-muted/50 p-4">
      <div className="w-full max-w-md">
        {/* Logo */}
        <div className="text-center mb-8">
          <Link href="/" className="inline-flex items-center space-x-2">
            <div className="w-10 h-10 bg-brand-primary rounded-lg flex items-center justify-center">
              <span className="text-black font-bold text-xl">S</span>
            </div>
            <div className="text-left">
              <div className="text-2xl font-bold text-brand-primary">spektif</div>
              <div className="text-sm text-muted-foreground">Digital Strategies</div>
            </div>
          </Link>
        </div>

        {/* Language and Theme Switchers */}
        <div className="flex justify-center space-x-2 mb-6">
          <LanguageSwitcher />
          <ThemeSwitcher />
        </div>

        <Card className="border-brand-primary/20 card-shadow">
          <CardHeader className="space-y-1">
            <CardTitle className="text-2xl font-bold text-center">
              {t('auth.welcome')}
            </CardTitle>
            <CardDescription className="text-center">
              {t('auth.loginDescription')}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">{t('auth.email')}</Label>
                <Input
                  id="email"
                  type="email"
                  placeholder="ornek@spektif.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">{t('auth.password')}</Label>
                <Input
                  id="password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </div>

              {error && (
                <div className="text-sm text-destructive text-center">
                  {error}
                </div>
              )}

              <Button
                type="submit"
                className="w-full bg-brand-primary text-black hover:bg-brand-accent"
                disabled={isLoading}
              >
                {isLoading ? t('common.loading') : t('auth.login')}
              </Button>
            </form>

            <div className="text-center">
              <Link
                href="/auth/forgot-password"
                className="text-sm text-muted-foreground hover:text-brand-primary transition-colors"
              >
                {t('auth.forgotPassword')}
              </Link>
            </div>
          </CardContent>
        </Card>

        {config.demoMode && (
          <div className="mt-4 p-4 bg-muted/50 rounded-lg space-y-3">
            <p className="text-sm text-muted-foreground text-center font-medium">{t('auth.demoTitle')}</p>
            <div className="grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map(account => (
                <Button
                  key={account.role}
                  type="button"
                  variant="outline"
                  disabled={isLoading}
                  onClick={() => {
                    setEmail(account.email)
                    setPassword(account.password)
                    void login(account.email, account.password)
                  }}
                >
                  {demoLabels[account.role]}
                </Button>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
