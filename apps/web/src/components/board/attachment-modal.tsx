'use client'

import { apiClient } from '@/lib/api'
import React, { useState, useRef } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { X, Upload } from 'lucide-react'

interface AttachmentModalProps {
  isOpen: boolean
  onClose: () => void
  onUpload: (file: File, displayText?: string) => void
  onAddLink: (url: string, displayText?: string) => void
  boardId?: string
  cardId?: string
}

const MAX_FILE_SIZE_MB = 10

export function AttachmentModal({ isOpen, onClose, onUpload, onAddLink, boardId, cardId }: AttachmentModalProps) {
  const t = useTranslations('attachments')
  const tCommon = useTranslations('common')
  const [activeTab, setActiveTab] = useState<'upload' | 'link'>('upload')
  const [linkUrl, setLinkUrl] = useState('')
  const [displayText, setDisplayText] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const fileInputRef = useRef<HTMLInputElement>(null)

  const handleFileSelect = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file && boardId && cardId) {
      try {
        setUploading(true)
        setUploadProgress(0)

        if (file.size > MAX_FILE_SIZE_MB * 1024 * 1024) {
          toast.error(t('tooLarge', { max: MAX_FILE_SIZE_MB }))
          setUploading(false)
          return
        }

        // File type validation
        const allowedTypes = [
          'image/jpeg', 'image/png', 'image/gif', 'image/webp',
          'application/pdf', 'text/plain', 'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.ms-excel',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
        ]
        
        if (!allowedTypes.includes(file.type)) {
          toast.error(t('unsupportedType'))
          setUploading(false)
          return
        }

        // The progress bar is a coarse indicator: the upload is a single request.
        setUploadProgress(50)
        const result = await apiClient.uploadFile(boardId, cardId, file)
        setUploadProgress(100)
        onUpload(file, displayText || result.fileName)
        onClose()
      } catch (error) {
        console.error('File upload error:', error)
        toast.error(t('uploadFailed'))
      } finally {
        setUploading(false)
        setUploadProgress(0)
      }
    }
  }

  const handleDrop = (event: React.DragEvent) => {
    event.preventDefault()
    setDragOver(false)
    const file = event.dataTransfer.files[0]
    if (file) {
      onUpload(file, displayText)
      onClose()
    }
  }

  const handleDragOver = (event: React.DragEvent) => {
    event.preventDefault()
    setDragOver(true)
  }

  const handleDragLeave = () => {
    setDragOver(false)
  }

  const handleAddLink = () => {
    if (linkUrl.trim()) {
      onAddLink(linkUrl, displayText)
      onClose()
    }
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-md p-0 bg-gray-800 text-white border-gray-700">
        <DialogHeader className="p-4 border-b border-gray-700">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-white">{t('title')}</DialogTitle>
            <Button variant="ghost" size="sm" onClick={onClose} aria-label={tCommon('close')} className="text-white hover:bg-gray-700">
              <X className="w-4 h-4" />
            </Button>
          </div>
        </DialogHeader>

        <div className="p-4">
          {/* Upload Section */}
          <div className="mb-6">
            <h3 className="font-medium mb-2">{t('fileTitle')}</h3>
            <p className="text-sm text-gray-400 mb-3">{t('fileHint')}</p>
            
            <div
              className={`border-2 border-dashed rounded-lg p-6 text-center transition-colors ${
                dragOver 
                  ? 'border-blue-500 bg-blue-500/10' 
                  : 'border-gray-600 hover:border-gray-500'
              }`}
              onDrop={handleDrop}
              onDragOver={handleDragOver}
              onDragLeave={handleDragLeave}
            >
              {uploading ? (
                <div className="space-y-3">
                  <div className="w-8 h-8 mx-auto mb-2">
                    <div className="animate-spin rounded-full h-8 w-8 border-b-2 border-blue-500"></div>
                  </div>
                  <p className="text-sm text-gray-400">{t('uploading', { progress: uploadProgress })}</p>
                  <div className="w-full bg-gray-700 rounded-full h-2">
                    <div 
                      className="bg-blue-600 h-2 rounded-full transition-all duration-300"
                      style={{ width: `${uploadProgress}%` }}
                    ></div>
                  </div>
                </div>
              ) : (
                <>
                  <Upload className="w-8 h-8 mx-auto mb-2 text-gray-400" />
                  <Button 
                    onClick={() => fileInputRef.current?.click()}
                    className="bg-blue-600 hover:bg-blue-700 text-white"
                    disabled={uploading}
                  >
                    {t('chooseFile')}
                  </Button>
                </>
              )}
              <input
                ref={fileInputRef}
                type="file"
                onChange={handleFileSelect}
                className="hidden"
                accept="image/*,video/*,audio/*,.pdf,.doc,.docx,.txt,.csv,.xlsx"
                disabled={uploading}
              />
            </div>
          </div>

          {/* Link Section */}
          <div className="mb-6">
            <h3 className="font-medium mb-2">{t('linkTitle')}</h3>
            <Input
              placeholder={t('linkPlaceholder')}
              value={linkUrl}
              onChange={(e) => setLinkUrl(e.target.value)}
              className="bg-gray-700 border-gray-600 text-white placeholder:text-gray-400 mb-2"
            />
            <Input
              placeholder={t('displayTextPlaceholder')}
              value={displayText}
              onChange={(e) => setDisplayText(e.target.value)}
              className="bg-gray-700 border-gray-600 text-white placeholder:text-gray-400"
            />
          </div>

          {/* Action Buttons */}
          <div className="flex space-x-2">
            <Button 
              onClick={handleAddLink} 
              disabled={!linkUrl.trim()}
              className="bg-blue-600 hover:bg-blue-700 text-white flex-1"
            >
              {t('insert')}
            </Button>
            <Button 
              variant="ghost" 
              onClick={onClose}
              className="text-gray-300 hover:bg-gray-700"
            >
              {tCommon('cancel')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}







