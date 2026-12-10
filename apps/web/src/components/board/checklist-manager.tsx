'use client'

import React, { useState } from 'react'
import { useTranslations } from 'next-intl'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Checkbox } from '@/components/ui/checkbox'
import { Progress } from '@/components/ui/progress'
import type { ChecklistItem } from '@/types/board'
import { CheckSquare, X, Plus } from 'lucide-react'


interface ChecklistManagerProps {
  items: ChecklistItem[]
  onItemsChange: (items: ChecklistItem[]) => void
  onDelete: () => void
}

export function ChecklistManager({ items, onItemsChange, onDelete }: ChecklistManagerProps) {
  const t = useTranslations('checklist')
  const tCommon = useTranslations('common')
  const [isAddingItem, setIsAddingItem] = useState(false)
  const [newItemText, setNewItemText] = useState('')
  const [hideCompleted, setHideCompleted] = useState(false)

  const completedCount = items.filter(item => item.done).length
  const totalCount = items.length
  const progressPercentage = totalCount > 0 ? Math.round((completedCount / totalCount) * 100) : 0

  const visibleItems = hideCompleted ? items.filter(item => !item.done) : items

  const toggleItem = (id: string) => {
    const updatedItems = items.map(item =>
      item.id === id ? { ...item, done: !item.done } : item
    )
    onItemsChange(updatedItems)
  }

  const addItem = () => {
    if (newItemText.trim()) {
      const newItem: ChecklistItem = {
        id: Date.now().toString(),
        text: newItemText,
        done: false
      }
      onItemsChange([...items, newItem])
      setNewItemText('')
      setIsAddingItem(false)
    }
  }

  const deleteItem = (id: string) => {
    const updatedItems = items.filter(item => item.id !== id)
    onItemsChange(updatedItems)
  }

  const updateItemText = (id: string, text: string) => {
    const updatedItems = items.map(item =>
      item.id === id ? { ...item, text } : item
    )
    onItemsChange(updatedItems)
  }

  return (
    <div className="space-y-3">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div className="flex items-center space-x-3">
          <CheckSquare className="size-4 text-foreground-3" aria-hidden />
          <h3 className="type-title text-foreground">{t('title')}</h3>
          {totalCount > 0 && (
            <span className="type-small tabular-nums text-foreground-3">
              {completedCount}/{totalCount}
            </span>
          )}
        </div>
        <div className="flex items-center space-x-2">
          {totalCount > 0 && (
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setHideCompleted(!hideCompleted)}
              
            >
              {hideCompleted ? t('showChecked') : t('hideChecked')}
            </Button>
          )}
          <Button
            variant="ghost"
            size="sm"
            onClick={onDelete}
            className="text-gray-600 dark:text-gray-400 hover:bg-gray-100 dark:hover:bg-gray-700"
          >
            {t('delete')}
          </Button>
        </div>
      </div>

      {/* Progress Bar */}
      {totalCount > 0 && (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-sm">
            <span className="font-ui font-semibold tabular-nums text-foreground-2">{progressPercentage}%</span>
            <span className="text-foreground-3">
              {t('progress', { done: completedCount, total: totalCount })}
            </span>
          </div>
          <Progress 
            value={progressPercentage} 
            className="h-2 bg-glass-hover" indicatorClassName="bg-gradient-brand"
          />
        </div>
      )}

      {/* Checklist Items */}
      <div className="space-y-2">
        {visibleItems.map((item) => (
          <ChecklistItemComponent
            key={item.id}
            item={item}
            onToggle={() => toggleItem(item.id)}
            onDelete={() => deleteItem(item.id)}
            onUpdateText={(text) => updateItemText(item.id, text)}
          />
        ))}
      </div>

      {/* Add New Item */}
      {isAddingItem ? (
        <div className="space-y-2">
          <Input
            value={newItemText}
            onChange={(e) => setNewItemText(e.target.value)}
            placeholder={t('itemPlaceholder')}
                        onKeyDown={(e) => {
              if (e.key === 'Enter') addItem()
              if (e.key === 'Escape') {
                setIsAddingItem(false)
                setNewItemText('')
              }
            }}
            autoFocus
          />
          <div className="flex space-x-2">
            <Button size="sm" onClick={addItem} disabled={!newItemText.trim()}>
              {tCommon('add')}
            </Button>
            <Button 
              variant="ghost" 
              size="sm" 
              onClick={() => {
                setIsAddingItem(false)
                setNewItemText('')
              }}
            >
              {tCommon('cancel')}
            </Button>
          </div>
        </div>
      ) : (
        <Button
          variant="ghost"
          onClick={() => setIsAddingItem(true)}
          className="w-full justify-start text-foreground-3"
        >
          <Plus className="w-4 h-4 mr-2" />
          {t('addItem')}
        </Button>
      )}
    </div>
  )
}

interface ChecklistItemComponentProps {
  item: ChecklistItem
  onToggle: () => void
  onDelete: () => void
  onUpdateText: (text: string) => void
}

function ChecklistItemComponent({ item, onToggle, onDelete, onUpdateText }: ChecklistItemComponentProps) {
  const t = useTranslations('checklist')
  const [isEditing, setIsEditing] = useState(false)
  const [editText, setEditText] = useState(item.text)

  const saveEdit = () => {
    onUpdateText(editText)
    setIsEditing(false)
  }

  return (
    <div className={`flex items-start space-x-3 p-2 rounded-md hover:bg-glass-hover group ${
      item.done ? 'opacity-75' : ''
    }`}>
      <Checkbox
        checked={item.done}
        onCheckedChange={onToggle}
        className="mt-0.5"
      />
      
      <div className="flex-1 min-w-0">
        {isEditing ? (
          <Input
            value={editText}
            onChange={(e) => setEditText(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') saveEdit()
              if (e.key === 'Escape') {
                setEditText(item.text)
                setIsEditing(false)
              }
            }}
            onBlur={saveEdit}
            className="text-sm h-auto py-1 px-2"
            autoFocus
          />
        ) : (
          <span
            className={`text-sm cursor-pointer block ${
              item.done ? 'line-through text-foreground-3' : 'text-foreground'
            }`}
            onClick={() => setIsEditing(true)}
          >
            {item.text}
          </span>
        )}
        
      </div>

      <div className="flex items-center space-x-1 opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100 max-md:opacity-100">
        <Button
          variant="ghost"
          size="sm"
          onClick={onDelete}
          aria-label={t('removeItem')}
          className="size-6 p-0 text-foreground-3 hover:text-destructive"
        >
          <X className="w-3 h-3" />
        </Button>
      </div>
    </div>
  )
}
