'use client'

import { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { apiClient } from '@/lib/api'
import { toast } from 'sonner'
import { useTranslations } from 'next-intl'
import { useErrorMessage } from '@/hooks/use-error-message'
import { USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH, USERNAME_PATTERN } from '@/lib/username'

interface CreateClientData {
  name: string
  email: string
  username: string
  phone?: string
  company?: string
  address?: string
  notes?: string
}

interface CreateClientModalProps {
  isOpen: boolean
  onClose: () => void
  onClientCreated: () => void
}

export function CreateClientModal({ 
  isOpen, 
  onClose, 
  onClientCreated
}: CreateClientModalProps) {
  const tAccounts = useTranslations('accounts')
  const t = useTranslations('clients')
  const tCommon = useTranslations('common')
  const errorMessage = useErrorMessage()
  const [formData, setFormData] = useState<CreateClientData>({
    name: '',
    email: '',
    username: '',
    phone: '',
    company: '',
    address: '',
    notes: ''
  })
  const [isSubmitting, setIsSubmitting] = useState(false)

  const handleInputChange = (field: keyof CreateClientData, value: string) => {
    setFormData(prev => ({ ...prev, [field]: value }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    if (!formData.name || !formData.email) {
      toast.error(t('messages.nameAndEmailRequired'))
      return
    }

    try {
      setIsSubmitting(true)
      const created = await apiClient.createClient({
        name: formData.name,
        email: formData.email,
        username: formData.username || undefined,
        phone: formData.phone || undefined,
        company: formData.company || undefined,
        address: formData.address || undefined,
        notes: formData.notes || undefined
      })
      
      toast.success(tAccounts('clientCreated', { password: created.tempPassword }), { duration: 30000 })
      setFormData({
        name: '',
        email: '',
        username: '',
        phone: '',
        company: '',
        address: '',
        notes: ''
      })
      onClientCreated()
      onClose()
    } catch (error) {
      console.error('Error creating client:', error)
      toast.error(errorMessage(error))
    } finally {
      setIsSubmitting(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-md p-0 bg-background border-border">
        <DialogHeader className="px-6 pt-6 pb-4 border-b border-border">
          <DialogTitle>{t('createTitle')}</DialogTitle>
        </DialogHeader>
        
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Name */}
          <div className="space-y-2">
            <Label htmlFor="name">{t('name')} *</Label>
            <Input
              id="name"
              placeholder={t('namePlaceholder')}
              value={formData.name}
              onChange={(e) => handleInputChange('name', e.target.value)}
              className="bg-background border-input"
              required
            />
          </div>

          {/* Email */}
          <div className="space-y-2">
            <Label htmlFor="email">{t('email')} *</Label>
            <Input
              id="email"
              type="email"
              placeholder={tCommon('emailPlaceholder')}
              value={formData.email}
              onChange={(e) => handleInputChange('email', e.target.value)}
              className="bg-background border-input"
              required
            />
          </div>

          {/* Username (optional second way to sign in) */}
          <div className="space-y-2">
            <Label htmlFor="username">{t('username')}</Label>
            <Input
              id="username"
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              minLength={USERNAME_MIN_LENGTH}
              maxLength={USERNAME_MAX_LENGTH}
              pattern={USERNAME_PATTERN.source}
              placeholder={t('usernamePlaceholder')}
              value={formData.username}
              onChange={(e) => handleInputChange('username', e.target.value.toLowerCase())}
              className="bg-background border-input"
            />
            <p className="text-xs text-muted-foreground">{t('usernameHint')}</p>
          </div>

          {/* Phone */}
          <div className="space-y-2">
            <Label htmlFor="phone">{t('phone')}</Label>
            <Input
              id="phone"
              placeholder={t('phonePlaceholder')}
              value={formData.phone}
              onChange={(e) => handleInputChange('phone', e.target.value)}
              className="bg-background border-input"
            />
          </div>

          {/* Company */}
          <div className="space-y-2">
            <Label htmlFor="company">{t('company')}</Label>
            <Input
              id="company"
              placeholder={t('companyPlaceholder')}
              value={formData.company}
              onChange={(e) => handleInputChange('company', e.target.value)}
              className="bg-background border-input"
            />
          </div>

          {/* Address */}
          <div className="space-y-2">
            <Label htmlFor="address">{t('address')}</Label>
            <Input
              id="address"
              placeholder={t('addressPlaceholder')}
              value={formData.address}
              onChange={(e) => handleInputChange('address', e.target.value)}
              className="bg-background border-input"
            />
          </div>

          {/* Notes */}
          <div className="space-y-2">
            <Label htmlFor="notes">{t('notes')}</Label>
            <Input
              id="notes"
              placeholder={t('notesPlaceholder')}
              value={formData.notes}
              onChange={(e) => handleInputChange('notes', e.target.value)}
              className="bg-background border-input"
            />
          </div>

          {/* Actions */}
          <div className="flex justify-end space-x-2 pt-4 border-t border-border">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isSubmitting}
            >
              {tCommon('cancel')}
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
            >
              {isSubmitting ? t('creating') : t('create')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}

