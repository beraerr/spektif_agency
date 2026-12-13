'use client'

import { useState } from 'react'
import { getSession } from 'next-auth/react'
import { useTranslations } from 'next-intl'
import { useRouter } from '@/lib/navigation'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { AuthPageShell } from '@/components/brand/auth-page-shell'
import { Eyebrow } from '@/components/brand/eyebrow'
import { InvalidCredentialsError, RateLimitedError, signInWithCredentials } from '@/lib/auth-client'
import { config } from '@/lib/config'
import { homePath } from '@/lib/routes'

/** The sign-in page: only the form. The public demo has its own page (`/demo`). */
export default function LoginPage() {
  const [identifier, setIdentifier] = useState('')
  const [password, setPassword] = useState('')
  const [isLoading, setIsLoading] = useState(false)
  const [error, setError] = useState('')
  const router = useRouter()
  const t = useTranslations()

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    setIsLoading(true)
    setError('')

    try {
      await signInWithCredentials(identifier, password)
      const session = await getSession()
      if (!session) {
        throw new Error('Signed in, but NextAuth returned no session')
      }
      router.push(homePath(session.user.role))
    } catch (error) {
      if (error instanceof InvalidCredentialsError) {
        setError(t('auth.invalidCredentials'))
      } else if (error instanceof RateLimitedError) {
        setError(t('auth.rateLimited', { seconds: error.retryAfterSeconds }))
      } else {
        console.error('Login failed:', error)
        setError(t('auth.loginFailed'))
      }
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <AuthPageShell activeId="login">
      <div className="rounded-card border border-glass-ring bg-glass-fill p-6 shadow-brand backdrop-blur-xl md:p-8">
        <div className="mb-6 space-y-2 text-center">
          <Eyebrow>{t('auth.eyebrow')}</Eyebrow>
          <h1 className="font-display text-2xl font-bold leading-[1.12] tracking-[-0.01em] text-foreground">
            {t('auth.welcome')}
          </h1>
          <p className="text-sm text-foreground-2">
            {t('auth.loginDescription', { productName: config.productName })}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="identifier">{t('auth.identifier')}</Label>
            <Input
              id="identifier"
              name="identifier"
              type="text"
              autoComplete="username"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              placeholder={t('auth.identifierPlaceholder')}
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              required
              className="bg-surface-sunk/60"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="password">{t('auth.password')}</Label>
            <Input
              id="password"
              name="password"
              type="password"
              autoComplete="current-password"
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
    </AuthPageShell>
  )
}
