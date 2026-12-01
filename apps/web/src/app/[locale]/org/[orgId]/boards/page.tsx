'use client'

import { useParams } from 'next/navigation'
import { Link, useRouter } from '@/lib/navigation'
import { boardPath } from '@/lib/routes'
import { useEffect, useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Folder, Plus, Calendar, MessageSquare } from 'lucide-react'
import { ThemeSwitcher } from '@/components/theme-switcher'
import { LanguageSwitcher } from '@/components/language-switcher'
import { LiveBoardsProvider, useLiveBoards } from '@/contexts/live-boards-context'

export default function BoardsPage() {
  return (
    <LiveBoardsProvider>
      <BoardsOverview />
    </LiveBoardsProvider>
  )
}

function BoardsOverview() {
  const params = useParams()
  const router = useRouter()
  const orgId = params.orgId as string
  const t = useTranslations()
  const { boards, status, retry } = useLiveBoards()
  const [boardBackgrounds, setBoardBackgrounds] = useState<{[key: string]: string}>({})

  // Load saved backgrounds from localStorage
  useEffect(() => {
    const saved = localStorage.getItem('boardBackgrounds')
    if (saved) {
      setBoardBackgrounds(JSON.parse(saved))
    }
  }, [])

  if (status === 'loading') {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <div className="text-center">
          <div className="w-8 h-8 bg-brand-primary rounded-full animate-spin mx-auto mb-4"></div>
          <p>{t('boards.loading')}</p>
        </div>
      </div>
    )
  }

  if (status === 'no-access' || status === 'error') {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center text-center">
        <p className={status === 'error' ? 'text-red-500 mb-4' : 'text-muted-foreground'}>
          {status === 'no-access' ? t('boards.noAccess') : t('boards.messages.loadFailed')}
        </p>
        {status === 'error' && <Button onClick={retry}>{t('boards.retry')}</Button>}
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-background">
      {/* Header */}
      <header className="border-b border-border bg-card header-background">
        <div className="flex items-center justify-between px-6 py-4">
          <div>
            <h1 className="text-2xl font-bold">{t('boards.workspaceTitle')}</h1>
            <p className="text-sm text-muted-foreground">
              {t('boards.templatesDescription')}
            </p>
          </div>

          <div className="flex items-center space-x-4">
            <LanguageSwitcher />
            <ThemeSwitcher />
            <Button onClick={() => router.push('/dashboard')}>
              <Plus className="w-4 h-4 mr-2" />
              {t('boards.newBoard')}
            </Button>
          </div>
        </div>
      </header>

      {/* Content */}
      <main className="p-6">
        <div className="max-w-7xl mx-auto">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
            {boards.map((board, index) => {
              // Check if board has custom background
              const customBackground = board.backgroundUrl || boardBackgrounds[board.id]
              
              // Beautiful gradient backgrounds like Trello
              const gradients = [
                'bg-gradient-to-br from-blue-400 via-blue-500 to-blue-600',
                'bg-gradient-to-br from-emerald-400 via-emerald-500 to-emerald-600', 
                'bg-gradient-to-br from-purple-400 via-purple-500 to-purple-600',
                'bg-gradient-to-br from-orange-400 via-orange-500 to-orange-600',
                'bg-gradient-to-br from-pink-400 via-pink-500 to-pink-600',
                'bg-gradient-to-br from-indigo-400 via-indigo-500 to-indigo-600',
              ]
              const gradient = gradients[index % gradients.length]
              
              return (
                <Link
                  key={board.id}
                  href={boardPath(orgId, board.id)}
                  className="rounded-lg overflow-hidden shadow-md hover:shadow-xl transition-all duration-300 cursor-pointer transform hover:-translate-y-1 relative block"
                >
                  {/* Cover Image - Large like Trello */}
                  <div className="h-40 relative overflow-hidden">
                    {customBackground ? (
                      <img
                        src={customBackground}
                        alt={board.title}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className={`w-full h-full ${gradient}`} />
                    )}
                    {/* Subtle overlay for text readability */}
                    <div className="absolute inset-0 bg-black/20"></div>
                  </div>
                  {board.contentStatus === 'unavailable' && (
                    <div className="absolute top-2 right-2 z-20 rounded bg-red-600 px-2 py-0.5 text-xs text-white">
                      {t('boards.unavailable')}
                    </div>
                  )}
                  {/* Board Info - Clean white background like Trello */}
                  <div className="bg-white p-4">
                    <h3 className="font-semibold text-lg mb-2 text-gray-800">
                      {board.title}
                    </h3>
                    {board.description && (
                      <p className="text-gray-600 text-sm line-clamp-2 mb-3">
                        {board.description}
                      </p>
                    )}
                  </div>
                  
                  {/* Board Stats - Clean Trello style */}
                  <div className="bg-white border-t border-gray-200 p-3">
                    <div className="flex items-center justify-between text-gray-600 text-sm mb-3">
                      <div className="flex items-center space-x-4">
                        <span className="flex items-center">
                          <Folder className="w-4 h-4 mr-1" />
                          {t('boards.listCount', { count: board.lists.length })}
                        </span>
                        <span className="flex items-center">
                          <Calendar className="w-4 h-4 mr-1" />
                          {t('boards.cardCount', { count: board.lists.reduce((total, list) => total + list.cards.length, 0) })}
                        </span>
                      </div>
                    </div>
                    
                    {/* Team Members */}
                    <div className="flex items-center justify-between">
                      <div className="flex -space-x-2">
                        {board.members.slice(0, 4).map(memberId => (
                          <div
                            key={memberId}
                            className="w-8 h-8 rounded-full border-2 border-white bg-white/20 backdrop-blur-sm flex items-center justify-center text-white font-medium text-xs shadow-sm"
                          />
                        ))}
                        {board.members.length > 4 && (
                          <div className="w-8 h-8 rounded-full border-2 border-white bg-white/30 backdrop-blur-sm flex items-center justify-center text-white font-medium text-xs">
                            +{board.members.length - 4}
                          </div>
                        )}
                      </div>
                      
                      {/* Quick action indicators */}
                      <div className="flex space-x-1">
                        {board.lists.some(list => list.cards.some(card => card.dueDate)) && (
                          <div className="w-6 h-6 rounded bg-white/20 flex items-center justify-center">
                            <Calendar className="w-3 h-3 text-white" />
                          </div>
                        )}
                        <div className="w-6 h-6 rounded bg-white/20 flex items-center justify-center">
                          <MessageSquare className="w-3 h-3 text-white" />
                        </div>
                      </div>
                    </div>
                  </div>
                </Link>
              )
            })}

            {boards.length === 0 && (
              <div className="col-span-full flex flex-col items-center justify-center py-12 text-center">
                <Folder className="w-12 h-12 text-muted-foreground mb-4" />
                <h3 className="text-lg font-medium mb-2">{t('boards.empty.title')}</h3>
                <p className="text-muted-foreground mb-4">
                  {t('boards.empty.description')}
                </p>
                <Button onClick={() => router.push('/dashboard')}>
                  <Folder className="w-4 h-4 mr-2" />
                  {t('boards.createBoard')}
                </Button>
              </div>
            )}
          </div>
        </div>
      </main>
    </div>
  )
}
