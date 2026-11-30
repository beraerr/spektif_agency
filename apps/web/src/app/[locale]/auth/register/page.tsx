import Link from 'next/link'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'

/** Public sign-up is out of scope for the demo: accounts are created by an administrator. */
export default function RegisterPage() {
  const t = useTranslations('auth')

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-background to-muted/50 p-4">
      <Card className="w-full max-w-md border-brand-primary/20 card-shadow">
        <CardHeader className="space-y-1">
          <CardTitle className="text-2xl font-bold text-center">{t('registrationClosedTitle')}</CardTitle>
          <CardDescription className="text-center">{t('registrationClosedDescription')}</CardDescription>
        </CardHeader>
        <CardContent>
          <Button asChild className="w-full bg-brand-primary text-black hover:bg-brand-accent">
            <Link href="/auth/login">{t('backToLogin')}</Link>
          </Button>
        </CardContent>
      </Card>
    </div>
  )
}
