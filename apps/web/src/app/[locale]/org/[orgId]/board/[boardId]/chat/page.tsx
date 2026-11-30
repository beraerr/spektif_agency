'use client'

import { MessageSquare } from 'lucide-react'
import { useTranslations } from 'next-intl'
import { Card, CardContent } from '@/components/ui/card'

export default function BoardChatPage() {
  const t = useTranslations('chat')

  return (
    <div className="flex items-center justify-center p-8">
      <Card className="max-w-md bg-background/90">
        <CardContent className="flex flex-col items-center gap-3 p-8 text-center">
          <MessageSquare className="h-10 w-10 text-brand-primary" />
          <h2 className="text-lg font-semibold">{t('title')}</h2>
          <p className="text-sm text-muted-foreground">{t('comingSoon')}</p>
        </CardContent>
      </Card>
    </div>
  )
}
