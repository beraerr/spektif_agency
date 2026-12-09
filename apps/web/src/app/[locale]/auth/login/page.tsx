'use client'

import { useEffect, useState } from 'react'
import { getSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { Link, useRouter } from '@/lib/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ActionCard } from '@/components/brand/action-card'
import { Eyebrow } from '@/components/brand/eyebrow'
import { GlassNav } from '@/components/brand/glass-nav'
import { GridBackdrop } from '@/components/brand/grid-backdrop'
import { LogoMark } from '@/components/brand/logo-mark'
import { InvalidCredentialsError, signInWithCredentials } from '@/lib/auth-client'
import { config } from '@/lib/config'
import { DEMO_ACCOUNTS } from '@/lib/demo-accounts'
import { homePath } from '@/lib/routes'

export default function LoginPage() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const router = useRouter()
  const t = useTranslations()

  useEffect(() => {
    if (window.location.hash !== '#demo') return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    document.getElementById('demo')?.scrollIntoView({
      behavior: reduceMotion ? 'auto' : 'smooth',
      block: 'start',
    })
  }, [])

  const login = async (loginEmail: string, loginPassword: string) => {
    setIsLoading(true)
    setError('')

    try {
      await signInWithCredentials(loginEmail, loginPassword)
      const session = await getSession()
      if (!session) {
        throw new Error('Signed in, but NextAuth returned no session')
      }
      router.push(homePath(session.user.role))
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

  const demoDescriptions = {
    admin: t('auth.demoAdminHint'),
    employee: t('auth.demoEmployeeHint'),
    accountant: t('auth.demoAccountantHint'),
    client: t('auth.demoClientHint'),
  }

  return (
    <div className="relative flex min-h-screen items-center justify-center overflow-hidden p-4 pb-16 pt-28">
      <GridBackdrop />
      <GlassNav
        items={[
          { id: 'features', label: t('nav.features'), href: '/#features' },
          { id: 'login', label: t('auth.login'), href: '/auth/login' },
        ]}
        activeId="login"
      />

      <div className="relative z-10 w-full max-w-md">
        <div className="mb-8 flex flex-col items-center text-center">
          <Link href="/" className="inline-flex flex-col items-center">
            <LogoMark size={80} variant="badge" showWordmark />
          </Link>
        </div>

        <div className="rounded-card border border-glass-ring bg-glass-fill p-6 shadow-brand backdrop-blur-xl md:p-8">
          <div className="mb-6 space-y-2 text-center">
            <Eyebrow>{t('auth.eyebrow')}</Eyebrow>
            <h1 className="font-display text-2xl font-semibold tracking-tight text-foreground">
              {t('auth.welcome')}
            </h1>
            <p className="text-sm text-foreground-2">
              {t('auth.loginDescription', { productName: config.productName })}
            </p>
          </div>

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="email">{t('auth.email')}</Label>
              <Input
                id="email"
                type="email"
                placeholder={t('common.emailPlaceholder')}
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
                className="bg-surface-sunk/60"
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
                className="bg-surface-sunk/60"
              />
            </div>

            {error ? (
              <div className="text-center text-sm text-destructive" role="alert">
                {error}
              </div>
            ) : null}

            <Button
              type="submit"
              className="w-full bg-primary text-primary-foreground hover:bg-primary-hover"
              disabled={isLoading}
            >
              {isLoading ? t('common.loading') : t('auth.login')}
            </Button>
          </form>
        </div>

        {config.demoMode ? (
          <div id="demo" className="mt-6 scroll-mt-24 space-y-3">
            <p className="text-center text-sm font-medium text-foreground-2">{t('auth.demoTitle')}</p>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {DEMO_ACCOUNTS.map((account) => (
                <ActionCard
                  key={account.role}
                  eyebrow={t('auth.demoEyebrow')}
                  title={demoLabels[account.role]}
                  description={demoDescriptions[account.role]}
                  disabled={isLoading}
                  onClick={() => {
                    setEmail(account.email)
                    setPassword(account.password)
                    void login(account.email, account.password)
                  }}
                  className="p-4"
                />
              ))}
            </div>
          </div>
        ) : null}
      </div>
    </div>
  )
}
