'use client'

import { useParams } from 'next/navigation'
import { useTranslations } from 'next-intl'
import { Link, usePathname } from '@/lib/navigation'
import { boardPath } from '@/lib/routes'
import { Calendar, MessageSquare, Kanban, Home } from 'lucide-react'
import { boardChannelId } from '@/lib/chat'
import { BoardBackgroundProvider, useBoardBackgroundContext } from '@/contexts/board-background-context'

// Default background for boards
const defaultBackgroundImage = 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=1920&h=1080&fit=crop&crop=center'

function BoardLayoutContent({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const params = useParams()
  const { orgId, boardId } = params
  const t = useTranslations('board.nav')
  const { background } = useBoardBackgroundContext()
  
  const basePath = boardPath(String(orgId), String(boardId))
  
  const navItems = [
    {
      key: 'home',
      name: t('home'),
      href: '/dashboard',
      icon: Home,
      current: false,
    },
    {
      key: 'board',
      name: t('board'),
      href: basePath,
      icon: Kanban,
      current: pathname === basePath,
    },
    {
      key: 'calendar',
      name: t('calendar'),
      href: `${basePath}/calendar`,
      icon: Calendar,
      current: pathname === `${basePath}/calendar`,
    },
    {
      key: 'chat',
      name: t('chat'),
      // Opens the board's channel in the organization chat.
      href: `/org/${orgId}/chat?channel=${encodeURIComponent(boardChannelId(String(boardId)))}`,
      icon: MessageSquare,
      current: false,
    },
  ]

  const backgroundStyle = background || defaultBackgroundImage

  return (
    <div 
      className="min-h-full bg-cover bg-center bg-no-repeat bg-fixed"
      style={{
        backgroundImage: `url(${backgroundStyle})`
      }}
    >
      <div className="flex min-h-full flex-col bg-black/20">
        {children}
        
        {/* Bottom Navigation - Transparent & Elegant */}
        <div className="fixed bottom-4 left-1/2 transform -translate-x-1/2 z-50">
          <div className="bg-black/20 backdrop-blur-md border border-white/10 rounded-2xl px-6 py-3 shadow-2xl">
            <div className="flex items-center space-x-6">
              {navItems.map((item) => {
                const Icon = item.icon
                return (
                  <Link key={item.key} href={item.href}>
                    <div
                      className={`flex flex-col items-center transition-all duration-300 ${
                        item.current 
                          ? 'text-blue-400 scale-110' 
                          : 'text-white/70 hover:text-white hover:scale-105'
                      }`}
                    >
                      <div className={`p-2 rounded-xl transition-all duration-300 ${
                        item.current 
                          ? 'bg-blue-500/30 shadow-lg' 
                          : 'hover:bg-white/10'
                      }`}>
                        <Icon className="w-5 h-5" />
                      </div>
                      <span className="text-xs font-medium mt-1">{item.name}</span>
                    </div>
                  </Link>
                )
              })}
            </div>
          </div>
        </div>
        
        {/* Add bottom padding to prevent content from being hidden behind the fixed nav */}
        <div className="h-20"></div>
      </div>
    </div>
  )
}

export default function BoardLayout({
  children,
}: {
  children: React.ReactNode
}) {
  const params = useParams()
  const boardId = params.boardId as string

  return (
    <BoardBackgroundProvider boardId={boardId}>
      <BoardLayoutContent>{children}</BoardLayoutContent>
    </BoardBackgroundProvider>
  )
}
