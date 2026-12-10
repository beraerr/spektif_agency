'use client'

import type { Session } from 'next-auth'
import { useEffect, useMemo, useState } from 'react'
import { useTranslations } from 'next-intl'
import { EMPLOYEE_LEVELS, DEFAULT_EMPLOYEE_LEVEL, type EmployeeLevel } from '@/types/user'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Calendar, MessageSquare, Users, BarChart3, Home, UserCheck, Building2, LogOut, Sparkles, Folder, Wallet, MoreVertical, Image, Upload, X, Loader2, Edit, Save, Trash2, Pin, PinOff } from 'lucide-react'
import { apiClient } from '@/lib/api'
import { toast } from 'sonner'
import { SalaryFields, formToSalary, salaryToForm, type SalaryForm } from '@/components/employee/salary-fields'
import { DEFAULT_CURRENCY } from '@/types/board'
import type { Salary } from '@/types/user'
import { CreateEmployeeModal } from '@/components/employee/create-employee-modal'
import { CreateClientModal } from '@/components/client/create-client-modal'
import { LiveBoardsProvider, useLiveBoards } from '@/contexts/live-boards-context'
import { useFormat } from '@/hooks/use-format'
import { useErrorMessage } from '@/hooks/use-error-message'
import { boardPath, loginPath } from '@/lib/routes'
import { initialsOf } from '@/lib/people'
import { BoardMemberAvatars } from '@/components/board/board-member-avatars'
import { usePeople } from '@/hooks/use-people'
import type { ClientSummary, StaffSummary } from '@/lib/api'

interface Member {
  id: string
  name: string
  surname: string
  email: string
  username: string
  position: string
  phone: string
  role: string
  level?: EmployeeLevel
  /** Only present when the viewer is an administrator or accountant. */
  salary?: Salary
  avatar: string
  joinDate: string
}

function toMember(employee: StaffSummary): Member {
  const level = EMPLOYEE_LEVELS.find(candidate => candidate === employee.level) ?? DEFAULT_EMPLOYEE_LEVEL
  return {
    id: employee.id,
    name: employee.name,
    surname: employee.surname || '',
    email: employee.email || '',
    username: employee.username || '',
    position: employee.position || '',
    phone: employee.phone || '',
    role: employee.role,
    level,
    salary: employee.salary,
    avatar: employee.avatar || '',
    joinDate: ''
  }
}

export function EmployeesView({ session }: { session: Session }) {
  const tLevel = useTranslations('employeeLevel')
  const tSalary = useTranslations('accounting.salary')
  const t = useTranslations('employees')
  const tRole = useTranslations('organization.roles')
  const tCommon = useTranslations('common')
  const format = useFormat()
  const errorMessage = useErrorMessage()
  const [salaryForm, setSalaryForm] = useState<SalaryForm>({ amount: '', currency: DEFAULT_CURRENCY })
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [editingMember, setEditingMember] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<Partial<Member & { password?: string }>>({})

  const organizationId: string = session.user?.organizationId
  const { employees, loading: isLoading, reload: loadMembers } = usePeople({
    includeClients: false,
    enabled: Boolean(organizationId),
    errorToast: 'employees.messages.loadFailed'
  })
  const members = useMemo(
    () => employees
      .filter(user => {
        const role = String(user.role || '').toUpperCase().trim()
        return role === 'EMPLOYEE' || role === 'ACCOUNTANT' || role === 'ADMIN'
      })
      .map(toMember),
    [employees]
  )

  const handleEmployeeCreated = async () => {
    await loadMembers()
  }

  const handleEditMember = (member: Member) => {
    setEditingMember(member.id)
    setEditForm({
      name: member.name,
      surname: member.surname,
      email: member.email,
      username: member.username,
      position: member.position,
      role: member.role,
      level: member.level ?? DEFAULT_EMPLOYEE_LEVEL
    })
    setSalaryForm(salaryToForm(member.salary, DEFAULT_CURRENCY))
  }

  const handleSaveEdit = async (memberId: string) => {
    try {
      // Only send password if it's provided (not empty)
      const { salary: _ignoredSalary, ...updateData } = editForm
      if (!updateData.password || updateData.password.trim() === '') {
        delete updateData.password
      }

      let salary: Salary | null | undefined
      try {
        salary = formToSalary(salaryForm, members.find(member => member.id === memberId)?.salary !== undefined)
      } catch (salaryError) {
        console.error('Invalid salary:', salaryError)
        toast.error(tSalary('invalid'))
        return
      }
      
      // API call to update member
      await apiClient.updateEmployee(memberId, {
        ...updateData,
        ...(salary !== undefined ? { salary } : {})
      })
      
      // Reload members to get fresh data from backend
      await loadMembers()
      
      setEditingMember(null)
      setEditForm({})
      toast.success(t('messages.updated'))
    } catch (error) {
      console.error('Error updating member:', error)
      toast.error(errorMessage(error))
    }
  }

  const handleCancelEdit = () => {
    setEditingMember(null)
    setEditForm({})
  }

  const handleDeleteMember = async (memberId: string) => {
    if (!confirm(t('messages.deleteConfirm'))) return
    
    try {
      console.log('Deleting employee:', { organizationId, memberId })
      const result = await apiClient.deleteEmployee(memberId)
      console.log('Delete employee result:', result)
      // Reload members to get fresh data from backend
      await loadMembers()
      toast.success(t('messages.deleted'))
    } catch (error) {
      console.error('Error deleting employee:', error)
      toast.error(errorMessage(error))
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-lg font-medium">{t('title')}</h3>
          <p className="text-sm text-muted-foreground">
            {t('description')}
          </p>
        </div>
        <Button onClick={() => setIsCreateModalOpen(true)}>
          <UserCheck className="w-4 h-4 mr-2" />
          {t('add')}
        </Button>
      </div>

      {isLoading ? (
        <div className="flex items-center justify-center py-8">
          <div className="flex items-center space-x-2">
            <Loader2 className="w-5 h-5 animate-spin" />
            <span>{t('loading')}</span>
          </div>
        </div>
      ) : members.length === 0 ? (
        <div className="text-center py-8">
          <UserCheck className="w-12 h-12 mx-auto text-muted-foreground mb-4" />
          <h3 className="text-lg font-medium mb-2">{t('emptyTitle')}</h3>
          <p className="text-muted-foreground mb-4">
            {t('emptyDescription')}
          </p>
          <Button onClick={() => setIsCreateModalOpen(true)}>
            <UserCheck className="w-4 h-4 mr-2" />
            {t('addFirst')}
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {members.map((member) => (
            <Card key={member.id} className="relative">
              {/* Edit Button */}
              <div className="absolute top-3 right-3 flex space-x-1">
                {editingMember === member.id ? (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-green-100 hover:text-green-600"
                      onClick={() => handleSaveEdit(member.id)}
                    >
                      <Save className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-gray-100"
                      onClick={handleCancelEdit}
                    >
                      <X className="w-4 h-4" />
                    </Button>
                  </>
                ) : (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-blue-100 hover:text-blue-600"
                      onClick={() => handleEditMember(member)}
                    >
                      <Edit className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-red-100 hover:text-red-600"
                      onClick={() => handleDeleteMember(member.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </>
                )}
              </div>

              <CardHeader className="pb-3 pr-16">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 bg-brand-primary/10 rounded-full flex items-center justify-center">
                    <span className="text-brand-primary font-medium">
                      {member.name?.charAt(0) ?? ''}
                    </span>
                  </div>
                  <div className="flex-1">
                    {editingMember === member.id ? (
                      <div className="space-y-2">
                        <Input
                          value={editForm.name || ''}
                          onChange={(e) => setEditForm({...editForm, name: e.target.value})}
                          placeholder={t('firstName')}
                          className="h-8 text-sm"
                        />
                        <Input
                          value={editForm.surname || ''}
                          onChange={(e) => setEditForm({...editForm, surname: e.target.value})}
                          placeholder={t('lastName')}
                          className="h-8 text-sm"
                        />
                        <Input
                          value={editForm.email || ''}
                          onChange={(e) => setEditForm({...editForm, email: e.target.value})}
                          placeholder={t('email')}
                          className="h-8 text-sm"
                        />
                        <Input
                          value={editForm.username || ''}
                          onChange={(e) => setEditForm({...editForm, username: e.target.value.toLowerCase()})}
                          placeholder={t('username')}
                          aria-label={t('username')}
                          autoCapitalize="none"
                          spellCheck={false}
                          className="h-8 text-sm"
                        />
                      </div>
                    ) : (
                      <>
                        <CardTitle className="text-base">
                          {member.name} {member.surname}
                        </CardTitle>
                        <p className="text-sm text-muted-foreground">{member.email}</p>
                        {member.username ? (
                          <p className="text-xs text-muted-foreground">@{member.username}</p>
                        ) : null}
                      </>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('position')}:</span>
                    {editingMember === member.id ? (
                      <Input
                        value={editForm.position || ''}
                        onChange={(e) => setEditForm({...editForm, position: e.target.value})}
                        placeholder={t('position')}
                        className="h-6 text-xs w-24"
                      />
                    ) : (
                      <span className="text-sm font-medium">{member.position || tCommon('notSpecified')}</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('role')}:</span>
                    {editingMember === member.id ? (
                      <select
                        value={editForm.role || member.role}
                        onChange={(e) => setEditForm({...editForm, role: e.target.value})}
                        className="h-6 text-xs w-20 border rounded px-1"
                      >
                        <option value="EMPLOYEE">{tRole('employee')}</option>
                        <option value="ACCOUNTANT">{tRole('accountant')}</option>
                        <option value="ADMIN">{tRole('admin')}</option>
                      </select>
                    ) : (
                      <span className={`text-sm px-2 py-1 rounded-full ${
                        member.role === 'ADMIN' 
                          ? 'bg-red-100 text-red-800 dark:bg-red-900 dark:text-red-200'
                          : member.role === 'ACCOUNTANT'
                          ? 'bg-blue-100 text-blue-800 dark:bg-blue-900 dark:text-blue-200'
                          : 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200'
                      }`}>
                        {member.role === 'ADMIN' ? tRole('admin') :
                         member.role === 'ACCOUNTANT' ? tRole('accountant') : tRole('employee')}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{tLevel('label')}:</span>
                    {editingMember === member.id ? (
                      <select
                        value={editForm.level ?? member.level ?? DEFAULT_EMPLOYEE_LEVEL}
                        onChange={(e) => setEditForm({...editForm, level: e.target.value as EmployeeLevel})}
                        className="h-6 text-xs w-24 border rounded px-1"
                      >
                        {EMPLOYEE_LEVELS.map(level => (
                          <option key={level} value={level}>{tLevel(level)}</option>
                        ))}
                      </select>
                    ) : (
                      <span className="text-sm">{tLevel(member.level ?? DEFAULT_EMPLOYEE_LEVEL)}</span>
                    )}
                  </div>
                  {(editingMember === member.id || member.salary) && (
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-muted-foreground">{tSalary('label')}:</span>
                      {editingMember === member.id ? (
                        <SalaryFields id={`salary-${member.id}`} value={salaryForm} onChange={setSalaryForm} className="h-6 text-xs w-24" />
                      ) : member.salary && (
                        <span className="text-sm">
                          {format.currency(member.salary.amount, member.salary.currency)}
                        </span>
                      )}
                    </div>
                  )}
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('joinDate')}:</span>
                    <span className="text-sm">
                      {member.joinDate ? format.date(member.joinDate) : tCommon('notSpecified')}
                    </span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('password')}:</span>
                    {editingMember === member.id ? (
                      <Input
                        type="password"
                        value={editForm.password || ''}
                        onChange={(e) => setEditForm({...editForm, password: e.target.value})}
                        placeholder={t('newPasswordPlaceholder')}
                        className="h-6 text-xs w-40"
                      />
                    ) : (
                      <span className="text-sm text-muted-foreground">••••••••</span>
                    )}
                  </div>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create Employee Modal */}
      {organizationId && (
        <CreateEmployeeModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onEmployeeCreated={handleEmployeeCreated}
        />
      )}
    </div>
  )
}
