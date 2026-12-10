'use client'

import React, { useState } from 'react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { UserPlus, X, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { apiClient } from '@/lib/api'
import { useTranslations } from 'next-intl'
import { useErrorMessage } from '@/hooks/use-error-message'
import { useSession } from 'next-auth/react'
import { canAccessAccounting } from '@/lib/permissions'
import { SalaryFields, formToSalary, type SalaryForm } from '@/components/employee/salary-fields'
import { DEFAULT_CURRENCY } from '@/types/board'
import { USERNAME_MAX_LENGTH, USERNAME_MIN_LENGTH, USERNAME_PATTERN } from '@/lib/username'
import { DEFAULT_EMPLOYEE_LEVEL, EMPLOYEE_LEVELS, type EmployeeLevel } from '@/types/user'

interface CreateEmployeeModalProps {
  isOpen: boolean
  onClose: () => void
  onEmployeeCreated: () => void
}

interface CreateEmployeeData {
  email: string
  username: string
  name: string
  surname: string
  position: string
  phone: string
  role: string
  level: EmployeeLevel
}

export function CreateEmployeeModal({ 
  isOpen, 
  onClose, 
  onEmployeeCreated
}: CreateEmployeeModalProps) {
  const [formData, setFormData] = useState<CreateEmployeeData>({
    email: '',
    username: '',
    name: '',
    surname: '',
    position: '',
    phone: '',
    role: 'EMPLOYEE',
    level: DEFAULT_EMPLOYEE_LEVEL,
  })
  const tLevel = useTranslations('employeeLevel')
  const tSalary = useTranslations('accounting.salary')
  const tAccounts = useTranslations('accounts')
  const t = useTranslations('employees')
  const tRole = useTranslations('organization.roles')
  const tCommon = useTranslations('common')
  const errorMessage = useErrorMessage()
  const { data: session } = useSession()
  // Salaries are only for administrators and accountants (the backend refuses everyone else).
  const mayEditSalary = canAccessAccounting(session?.user)
  const [salary, setSalary] = useState<SalaryForm>({ amount: '', currency: DEFAULT_CURRENCY })
  const [isLoading, setIsLoading] = useState(false)

  const handleInputChange = (field: keyof CreateEmployeeData, value: string) => {
    setFormData(prev => ({
      ...prev,
      [field]: value
    }))
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault()
    
    // Basic validation
    if (!formData.email || !formData.name || !formData.surname || !formData.position || !formData.phone) {
      toast.error(t('messages.fillAll'))
      return
    }

    if (!formData.email.includes('@')) {
      toast.error(t('messages.invalidEmail'))
      return
    }

    let employeeSalary
    try {
      employeeSalary = mayEditSalary ? formToSalary(salary, false) : undefined
    } catch (salaryError) {
      console.error('Invalid salary:', salaryError)
      toast.error(tSalary('invalid'))
      return
    }

    setIsLoading(true)

    try {
      const result = await apiClient.createEmployee({
        ...formData,
        ...(employeeSalary ? { salary: employeeSalary } : {})
      })
      
      toast.success(tAccounts('employeeCreated', { password: result.tempPassword }), { duration: 30000 })
      onEmployeeCreated()
      onClose()
      
      // Reset form
      setFormData({
        email: '',
        username: '',
        name: '',
        surname: '',
        position: '',
        phone: '',
        role: 'EMPLOYEE',
        level: DEFAULT_EMPLOYEE_LEVEL,
          })
      setSalary({ amount: '', currency: DEFAULT_CURRENCY })
    } catch (error) {
      console.error('Employee creation error:', error)
      toast.error(errorMessage(error))
    } finally {
      setIsLoading(false)
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-md p-0 bg-background border-border">
        <DialogHeader className="p-6 border-b border-border">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-foreground flex items-center">
              <UserPlus className="w-5 h-5 mr-2" />
              {t('createTitle')}
            </DialogTitle>
            <Button variant="ghost" size="sm" onClick={onClose} className="text-muted-foreground hover:text-foreground">
              <X className="w-4 h-4" />
            </Button>
          </div>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {/* Email */}
          <div className="space-y-2">
            <Label htmlFor="email">{t('email')} *</Label>
            <Input
              id="email"
              type="email"
              placeholder={tCommon('emailPlaceholder')}
              value={formData.email}
              onChange={(e) => handleInputChange('email', e.target.value)}
              required
              className="bg-background border-input"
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

          {/* Name and Surname */}
          <div className="grid grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="name">{t('firstName')} *</Label>
              <Input
                id="name"
                placeholder={t('firstNamePlaceholder')}
                value={formData.name}
                onChange={(e) => handleInputChange('name', e.target.value)}
                required
                className="bg-background border-input"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="surname">{t('lastName')} *</Label>
              <Input
                id="surname"
                placeholder={t('lastNamePlaceholder')}
                value={formData.surname}
                onChange={(e) => handleInputChange('surname', e.target.value)}
                required
                className="bg-background border-input"
              />
            </div>
          </div>

          {/* Position */}
          <div className="space-y-2">
            <Label htmlFor="position">{t('position')} *</Label>
            <Input
              id="position"
              placeholder={t('positionPlaceholder')}
              value={formData.position}
              onChange={(e) => handleInputChange('position', e.target.value)}
              required
              className="bg-background border-input"
            />
          </div>

          {/* Phone */}
          <div className="space-y-2">
            <Label htmlFor="phone">{t('phone')} *</Label>
            <Input
              id="phone"
              placeholder={t('phonePlaceholder')}
              value={formData.phone}
              onChange={(e) => handleInputChange('phone', e.target.value)}
              required
              className="bg-background border-input"
            />
          </div>

          {/* Role */}
          <div className="space-y-2">
            <Label htmlFor="role">{t('role')}</Label>
            <Select value={formData.role} onValueChange={(value) => handleInputChange('role', value)}>
              <SelectTrigger className="bg-background border-input">
                <SelectValue placeholder={t('rolePlaceholder')} />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="EMPLOYEE">{tRole('employee')}</SelectItem>
                <SelectItem value="ADMIN">{tRole('admin')}</SelectItem>
                <SelectItem value="ACCOUNTANT">{tRole('accountant')}</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {/* Level */}
          <div className="space-y-2">
            <Label htmlFor="level">{tLevel('label')}</Label>
            <Select value={formData.level} onValueChange={(value) => handleInputChange('level', value)}>
              <SelectTrigger id="level" className="bg-background border-input">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                {EMPLOYEE_LEVELS.map(level => (
                  <SelectItem key={level} value={level}>{tLevel(level)}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          {/* Monthly salary (administrators and accountants only) */}
          {mayEditSalary && (
            <div className="space-y-2">
              <Label htmlFor="salary">{tSalary('label')}</Label>
              <SalaryFields id="salary" value={salary} onChange={setSalary} className="bg-background border-input" />
            </div>
          )}

          {/* Action Buttons */}
          <div className="flex space-x-3 pt-4">
            <Button
              type="submit"
              disabled={isLoading}
              className="flex-1 bg-brand-primary hover:bg-brand-accent text-black"
            >
              {isLoading ? (
                <>
                  <Loader2 className="w-4 h-4 mr-2 animate-spin" />
                  {t('creating')}
                </>
              ) : (
                <>
                  <UserPlus className="w-4 h-4 mr-2" />
                  {t('create')}
                </>
              )}
            </Button>
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              disabled={isLoading}
              className="px-6"
            >
              {tCommon('cancel')}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  )
}
