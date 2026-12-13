'use client'

import { useRef, useState } from 'react'
import { useTranslations } from 'next-intl'
import { toast } from 'sonner'
import { Trash2, Upload } from 'lucide-react'
import { MAX_BOARD_BACKGROUND_BYTES } from '@spektif/shared/limits'
import { Button } from '@/components/ui/button'
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle,
} from '@/components/ui/dialog'
import { useErrorMessage } from '@/hooks/use-error-message'
import { apiClient } from '@/lib/api'
import {
  BOARD_BACKGROUND_GRADIENTS, BOARD_BACKGROUND_PRESETS,
} from '@/lib/board-backgrounds'
import { gradientOf } from '@/lib/palette'
import { uploadBoardBackground, type BoardBackgroundUploadError } from '@/lib/upload-board-background'
import { cn } from '@/lib/utils'

interface BoardBackgroundDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  boardId: string
  /** Current stored value, for highlighting the active choice. */
  current: string | null | undefined
  onSaved: (backgroundUrl: string | null) => void
}

/** Glass dialog to pick a preset photo, a palette gradient, upload an image, or clear the cover. */
export function BoardBackgroundDialog({
  open, onOpenChange, boardId, current, onSaved,
}: BoardBackgroundDialogProps) {
  const t = useTranslations('boards.background')
  const errorMessage = useErrorMessage()
  const inputRef = useRef<HTMLInputElement>(null)
  const [saving, setSaving] = useState(false)
  const [progress, setProgress] = useState<number | null>(null)

  const save = async (backgroundUrl: string | null) => {
    setSaving(true)
    try {
      await apiClient.updateBoardBackground(boardId, backgroundUrl)
      onSaved(backgroundUrl)
      toast.success(t('saved'))
      onOpenChange(false)
    } catch (error) {
      console.error(`[backgrounds] Could not save cover of board ${boardId}:`, error)
      toast.error(errorMessage(error))
    } finally {
      setSaving(false)
      setProgress(null)
    }
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setSaving(true)
    setProgress(0)
    try {
      const url = await uploadBoardBackground(boardId, file, setProgress)
      await apiClient.updateBoardBackground(boardId, url)
      onSaved(url)
      toast.success(t('saved'))
      onOpenChange(false)
    } catch (error) {
      const uploadError = error as BoardBackgroundUploadError
      if (uploadError && typeof uploadError === 'object' && 'code' in uploadError) {
        if (uploadError.code === 'tooLarge') {
          toast.error(t('tooLarge', { maxMb: Math.round(MAX_BOARD_BACKGROUND_BYTES / (1024 * 1024)) }))
        } else if (uploadError.code === 'badType') {
          toast.error(t('badType'))
        } else {
          toast.error(errorMessage(error))
        }
      } else {
        console.error(`[backgrounds] Upload for board ${boardId} failed:`, error)
        toast.error(errorMessage(error))
      }
    } finally {
      setSaving(false)
      setProgress(null)
      if (inputRef.current) inputRef.current.value = ''
    }
  }

  const active = current ?? null

  return (
    <Dialog open={open} onOpenChange={(next) => { if (!saving) onOpenChange(next) }}>
      <DialogContent className="glass-blur max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{t('title')}</DialogTitle>
          <DialogDescription>{t('description')}</DialogDescription>
        </DialogHeader>

        <section aria-labelledby="bg-presets-title" className="space-y-2">
          <h3 id="bg-presets-title" className="type-small font-semibold text-foreground-2">{t('presetHeading')}</h3>
          <ul className="grid grid-cols-3 gap-2">
            {BOARD_BACKGROUND_PRESETS.map((preset) => {
              const selected = active === preset.value
              return (
                <li key={preset.id}>
                  <button
                    type="button"
                    disabled={saving}
                    aria-pressed={selected}
                    aria-label={t(`presetLabels.${preset.id}`)}
                    onClick={() => void save(preset.value)}
                    className={cn(
                      'relative block aspect-video w-full overflow-hidden rounded-inner border-2 bg-cover bg-center transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected ? 'border-ring shadow-brand' : 'border-transparent hover:border-hairline'
                    )}
                    style={{ backgroundImage: `url(${preset.src})` }}
                  >
                    <span className="sr-only">{t(`presetLabels.${preset.id}`)}</span>
                  </button>
                  <p className="type-small mt-1 truncate text-center text-foreground-3">{t(`presetLabels.${preset.id}`)}</p>
                </li>
              )
            })}
          </ul>
        </section>

        <section aria-labelledby="bg-gradients-title" className="space-y-2">
          <h3 id="bg-gradients-title" className="type-small font-semibold text-foreground-2">{t('gradientHeading')}</h3>
          <ul className="grid grid-cols-4 gap-2">
            {BOARD_BACKGROUND_GRADIENTS.map((entry) => {
              const selected = active === entry.value
              return (
                <li key={entry.id}>
                  <button
                    type="button"
                    disabled={saving}
                    aria-pressed={selected}
                    aria-label={t(`gradientLabels.${entry.id}`)}
                    onClick={() => void save(entry.value)}
                    className={cn(
                      'block aspect-video w-full rounded-inner border-2 transition-shadow focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                      selected ? 'border-ring shadow-brand' : 'border-transparent hover:border-hairline'
                    )}
                    style={{ background: gradientOf(entry.pair) }}
                  />
                </li>
              )
            })}
          </ul>
        </section>

        <section aria-labelledby="bg-upload-title" className="space-y-2">
          <h3 id="bg-upload-title" className="type-small font-semibold text-foreground-2">{t('upload')}</h3>
          <input
            ref={inputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="sr-only"
            onChange={(event) => void onFile(event.target.files?.[0])}
          />
          <Button
            type="button"
            variant="outline"
            disabled={saving}
            className="w-full"
            onClick={() => inputRef.current?.click()}
          >
            <Upload aria-hidden className="size-4" />
            {progress !== null ? t('uploading', { progress }) : t('uploadButton')}
          </Button>
          {progress !== null ? (
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={progress}
              aria-label={t('uploading', { progress })}
              className="h-1.5 overflow-hidden rounded-full bg-glass-hover"
            >
              <div className="h-full bg-gradient-brand transition-[width]" style={{ width: `${progress}%` }} />
            </div>
          ) : null}
          <p className="type-small text-foreground-3">
            {t('uploadHint', { maxMb: Math.round(MAX_BOARD_BACKGROUND_BYTES / (1024 * 1024)) })}
          </p>
        </section>

        <DialogFooter className="gap-2 sm:justify-between">
          <Button
            type="button"
            variant="outline"
            disabled={saving || !active}
            onClick={() => void save(null)}
          >
            <Trash2 aria-hidden className="size-4" />
            {t('remove')}
          </Button>
          <Button type="button" variant="ghost" disabled={saving} onClick={() => onOpenChange(false)}>
            {t('close')}
          </Button>
        </DialogFooter>

      </DialogContent>
    </Dialog>
  )
}
