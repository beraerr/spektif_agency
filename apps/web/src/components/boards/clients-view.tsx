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

interface ClientEditForm {
  name?: string
  email?: string
  username?: string
  phone?: string
  company?: string
  address?: string
  notes?: string
  status?: string
  password?: string
}

export function ClientsView({ session }: { session: Session }) {
  const tClientStatus = useTranslations('clientStatus')
  const t = useTranslations('clients')
  const tCommon = useTranslations('common')
  const errorMessage = useErrorMessage()
  const [isCreateModalOpen, setIsCreateModalOpen] = useState(false)
  const [editingClient, setEditingClient] = useState<string | null>(null)
  const [editForm, setEditForm] = useState<ClientEditForm>({})
  const organizationId: string = session.user?.organizationId
  const { clients, loading: isLoading, reload: loadClients } = usePeople({
    enabled: Boolean(organizationId),
    errorToast: 'clients.messages.loadFailed'
  })

  const handleClientCreated = () => {
    void loadClients()
  }

  const handleEditClient = (client: ClientSummary) => {
    setEditingClient(client.id)
    setEditForm({
      name: client.name,
      email: client.email,
      username: client.username ?? '',
      phone: client.phone,
      company: client.company,
      address: client.address,
      notes: client.notes
    })
  }

  const handleSaveClientEdit = async (clientId: string) => {
    try {
      // Only send password if it's provided (not empty)
      const updateData = { ...editForm }
      if (!updateData.password || updateData.password.trim() === '') {
        delete updateData.password
      }
      
      await apiClient.updateClient(clientId, updateData)
      
      // Reload clients to get fresh data from backend
      await loadClients()
      
      setEditingClient(null)
      setEditForm({})
      toast.success(t('messages.updated'))
    } catch (error) {
      console.error('Error updating client:', error)
      toast.error(errorMessage(error))
    }
  }

  const handleCancelClientEdit = () => {
    setEditingClient(null)
    setEditForm({})
  }

  const handleDeleteClient = async (clientId: string) => {
    if (!confirm(t('messages.deleteConfirm'))) return
    
    try {
      console.log('Deleting client:', { organizationId, clientId })
      const result = await apiClient.deleteClient(clientId)
      console.log('Delete client result:', result)
      // Reload clients to get fresh data from backend
      await loadClients()
      toast.success(t('messages.deleted'))
    } catch (error) {
      console.error('Error deleting client:', error)
      toast.error(errorMessage(error))
    }
  }

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="text-center">
          <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary mx-auto"></div>
          <p className="mt-2 text-sm text-muted-foreground">{t('loading')}</p>
        </div>
      </div>
    )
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
          <Building2 className="w-4 h-4 mr-2" />
          {t('add')}
        </Button>
      </div>

      {clients.length === 0 ? (
        <div className="text-center py-12">
          <Building2 className="w-12 h-12 text-muted-foreground mx-auto mb-4" />
          <h3 className="text-lg font-semibold mb-2">{t('emptyTitle')}</h3>
          <p className="text-muted-foreground mb-4">{t('emptyDescription')}</p>
          <Button onClick={() => setIsCreateModalOpen(true)}>
            <Building2 className="w-4 h-4 mr-2" />
            {t('addFirst')}
          </Button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {clients.map((client) => (
            <Card key={client.id} className="relative">
              {/* Edit Button */}
              <div className="absolute top-3 right-3 flex space-x-1">
                {editingClient === client.id ? (
                  <>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-green-100 hover:text-green-600"
                      onClick={() => handleSaveClientEdit(client.id)}
                    >
                      <Save className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-gray-100"
                      onClick={handleCancelClientEdit}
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
                      onClick={() => handleEditClient(client)}
                    >
                      <Edit className="w-4 h-4" />
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      className="h-8 w-8 p-0 hover:bg-red-100 hover:text-red-600"
                      onClick={() => handleDeleteClient(client.id)}
                    >
                      <Trash2 className="w-4 h-4" />
                    </Button>
                  </>
                )}
              </div>

              <CardHeader className="pb-3 pr-16">
                <div className="flex items-center space-x-3">
                  <div className="w-10 h-10 bg-blue-100 dark:bg-blue-900 rounded-full flex items-center justify-center">
                    <Building2 className="w-5 h-5 text-blue-600 dark:text-blue-400" />
                  </div>
                  <div className="flex-1">
                    {editingClient === client.id ? (
                      <div className="space-y-2">
                        <Input
                          value={editForm.name || ''}
                          onChange={(e) => setEditForm({...editForm, name: e.target.value})}
                          placeholder={t('namePlaceholder')}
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
                        <CardTitle className="text-base">{client.name}</CardTitle>
                        <p className="text-sm text-muted-foreground">{client.email}</p>
                        {client.username ? (
                          <p className="text-xs text-muted-foreground">@{client.username}</p>
                        ) : null}
                      </>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('company')}:</span>
                    {editingClient === client.id ? (
                      <Input
                        value={editForm.company || ''}
                        onChange={(e) => setEditForm({...editForm, company: e.target.value})}
                        placeholder={t('company')}
                        className="h-6 text-xs w-24"
                      />
                    ) : (
                      <span className="text-sm font-medium">{client.company || tCommon('notSpecified')}</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('phone')}:</span>
                    {editingClient === client.id ? (
                      <Input
                        value={editForm.phone || ''}
                        onChange={(e) => setEditForm({...editForm, phone: e.target.value})}
                        placeholder={t('phone')}
                        className="h-6 text-xs w-24"
                      />
                    ) : (
                      <span className="text-sm">{client.phone || '-'}</span>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('status')}:</span>
                    {editingClient === client.id ? (
                      <select
                        value={editForm.status || client.status || 'active'}
                        onChange={(e) => setEditForm({...editForm, status: e.target.value})}
                        className="h-6 text-xs w-24 border rounded px-1"
                      >
                        <option value="active">{tClientStatus('active')}</option>
                        <option value="inactive">{tClientStatus('inactive')}</option>
                      </select>
                    ) : (
                      <span className={`text-sm px-2 py-1 rounded-full ${
                        client.status === 'active' 
                          ? 'bg-green-100 text-green-800 dark:bg-green-900 dark:text-green-200' 
                          : 'bg-gray-100 text-gray-800 dark:bg-gray-900 dark:text-gray-200'
                      }`}>
                        {client.status === 'active' || client.status === 'inactive' ? tClientStatus(client.status) : client.status}
                      </span>
                    )}
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('projects')}:</span>
                    <span className="text-sm font-medium">{client.projects}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-sm text-muted-foreground">{t('password')}:</span>
                    {editingClient === client.id ? (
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

      {/* Create Client Modal */}
      {organizationId && (
        <CreateClientModal
          isOpen={isCreateModalOpen}
          onClose={() => setIsCreateModalOpen(false)}
          onClientCreated={handleClientCreated}
        />
      )}
    </div>
  )
}

