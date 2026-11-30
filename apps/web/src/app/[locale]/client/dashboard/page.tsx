'use client'

import { useSession } from 'next-auth/react'
import { useRouter } from 'next/navigation'
import { useEffect, useState } from 'react'
import Link from 'next/link'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { 
  Building2,
  LogOut,
  FileText,
  CheckCircle2,
  TrendingUp,
  Calendar,
  MessageSquare,
  Folder,
  Paperclip
} from 'lucide-react'
import { signOut } from 'next-auth/react'
import { apiClient } from '@/lib/api'
import { toast } from 'sonner'
import { useTranslations } from 'next-intl'
import type { ClientCard } from '@/types/api'

function isDoneListTitle(title: string): boolean {
  const normalized = title.toLowerCase()
  return normalized.includes('tamamlan') || normalized.includes('done')
}

export default function ClientDashboardPage() {
  const { data: session, status } = useSession()
  const router = useRouter()
  const t = useTranslations('dashboard')
  const [projects, setProjects] = useState<ClientCard[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/tr/auth/login')
    }
  }, [status, router])

  useEffect(() => {
    // Load the cards this client is a member of
    const loadData = async () => {
      try {
        const user = session?.user
        if (!user?.id || !user.organizationId) {
          setLoading(false)
          return
        }

        setProjects(await apiClient.getClientCards(user.organizationId, user.id))
      } catch (error) {
        console.error('Error loading data:', error)
        toast.error('Veriler yuklenirken hata olustu')
      } finally {
        setLoading(false)
      }
    }

    if (session) {
      loadData()
      
      // Set up polling for real-time updates every 10 seconds
      const interval = setInterval(loadData, 10000)
      return () => clearInterval(interval)
    }
  }, [session])

  if (status === 'loading' || loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-purple-900 to-indigo-900">
        <div className="text-center">
          <div className="w-12 h-12 border-4 border-purple-500 border-t-transparent rounded-full animate-spin mx-auto mb-4"></div>
          <p className="text-white">Yukleniyor...</p>
        </div>
      </div>
    )
  }

  const user = session?.user as any
  const completedProjects = projects.filter(p => isDoneListTitle(p.listTitle)).length
  const activeProjects = projects.length - completedProjects

  return (
    <div className="min-h-screen bg-gradient-to-br from-purple-900 to-indigo-900">
      {/* Header */}
      <header className="bg-purple-800/50 border-b border-purple-700 px-6 py-4">
        <div className="max-w-7xl mx-auto flex items-center justify-between">
          <div className="flex items-center space-x-4">
            <div className="w-10 h-10 bg-purple-500 rounded-full flex items-center justify-center">
              <Building2 className="w-6 h-6 text-white" />
            </div>
            <div>
              <h1 className="text-xl font-bold text-white">
                Merhaba, {user?.name || user?.company}
              </h1>
              <p className="text-sm text-purple-300">Musteri Paneli</p>
            </div>
          </div>
          <Button 
            variant="ghost" 
            className="text-purple-300 hover:text-white"
            onClick={() => signOut({ callbackUrl: '/tr/auth/login' })}
          >
            <LogOut className="w-4 h-4 mr-2" />
            Cikis Yap
          </Button>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-8">
        {/* Stats */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 mb-8">
          <Card className="bg-purple-800/50 border-purple-700">
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-purple-300">Aktif Projeler</p>
                  <p className="text-3xl font-bold text-white">{activeProjects}</p>
                </div>
                <TrendingUp className="w-10 h-10 text-purple-400" />
              </div>
            </CardContent>
          </Card>
          
          <Card className="bg-purple-800/50 border-purple-700">
            <CardContent className="p-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-purple-300">Tamamlanan</p>
                  <p className="text-3xl font-bold text-green-400">{completedProjects}</p>
                </div>
                <CheckCircle2 className="w-10 h-10 text-green-400/50" />
              </div>
            </CardContent>
          </Card>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {/* Projects */}
          <Card className="bg-purple-800/50 border-purple-700">
            <CardHeader>
              <CardTitle className="text-white flex items-center">
                <Folder className="w-5 h-5 mr-2" />
                Projelerim ({projects.length})
              </CardTitle>
            </CardHeader>
            <CardContent>
              {projects.length === 0 ? (
                <p className="text-purple-300 text-center py-4">Henuz atanan proje yok</p>
              ) : (
                <div className="space-y-4">
                  {projects.map((project) => (
                    <div
                      key={project.cardId}
                      className="p-4 bg-purple-700/50 rounded-lg"
                    >
                      <div className="flex items-center justify-between mb-2">
                        <h3 className="text-white font-medium">{project.title}</h3>
                        <Badge className={
                          isDoneListTitle(project.listTitle)
                            ? 'bg-green-500/20 text-green-400'
                            : 'bg-blue-500/20 text-blue-400'
                        }>
                          {project.listTitle}
                        </Badge>
                      </div>
                      {project.description && (
                        <p className="text-sm text-purple-300 mb-2">{project.description}</p>
                      )}
                      <div className="flex items-center justify-between text-sm text-purple-300">
                        <span>{project.boardTitle}</span>
                        <div className="flex items-center space-x-3">
                          {project.attachmentCount > 0 && (
                            <span className="flex items-center">
                              <Paperclip className="w-4 h-4 mr-1" />
                              {project.attachmentCount}
                            </span>
                          )}
                          {project.dueDate && (
                            <span className="flex items-center">
                              <Calendar className="w-4 h-4 mr-1" />
                              Teslim: {new Date(project.dueDate).toLocaleDateString('tr-TR')}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </CardContent>
          </Card>

          {/* Invoices */}
          <Card className="bg-purple-800/50 border-purple-700">
            <CardHeader>
              <CardTitle className="text-white flex items-center">
                <FileText className="w-5 h-5 mr-2" />
                Faturalarim
              </CardTitle>
            </CardHeader>
            <CardContent>
              <p className="text-purple-300 text-center py-4">{t('noInvoices')}</p>
            </CardContent>
          </Card>
        </div>

        {/* Quick Actions */}
        <div className="mt-8 grid grid-cols-1 md:grid-cols-2 gap-4">
          <Button className="bg-purple-600 hover:bg-purple-700 text-white h-16">
            <MessageSquare className="w-5 h-5 mr-2" />
            Destek Talebi Olustur
          </Button>
          <Button variant="outline" className="border-purple-500 text-purple-300 hover:bg-purple-800 h-16">
            <FileText className="w-5 h-5 mr-2" />
            Tum Faturalari Gor
          </Button>
        </div>
      </main>
    </div>
  )
}
