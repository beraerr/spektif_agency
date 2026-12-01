'use client'

import React, { useState } from 'react'
import { useTranslations } from 'next-intl'
import { X } from 'lucide-react'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { useFormat } from '@/hooks/use-format'
import { WEEK_STARTS_ON, isSameDay } from '@/lib/format'

interface DatePickerModalProps {
  isOpen: boolean
  onClose: () => void
  onSave: (date: Date) => void
  currentDate?: Date
}

const pad = (value: number) => String(value).padStart(2, '0')
const toDateInputValue = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
const toTimeInputValue = (date: Date) => `${pad(date.getHours())}:${pad(date.getMinutes())}`

export function DatePickerModal({ isOpen, onClose, onSave, currentDate }: DatePickerModalProps) {
  const t = useTranslations('datePicker')
  const tCommon = useTranslations('common')
  const format = useFormat()
  const [initial] = useState(() => currentDate ?? new Date())
  const [selectedDate, setSelectedDate] = useState(initial)
  const [selectedTime, setSelectedTime] = useState(toTimeInputValue(initial))

  const currentMonth = selectedDate.getMonth()
  const currentYear = selectedDate.getFullYear()
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate()
  // Number of cells before the 1st of the month: weeks start on Monday (WEEK_STARTS_ON).
  const leadingDays = (new Date(currentYear, currentMonth, 1).getDay() - WEEK_STARTS_ON + 7) % 7
  const weekdayNames = format.shortWeekdayNames()
  const today = new Date()

  const showMonth = (monthOffset: number, day: number) => {
    setSelectedDate(new Date(currentYear, currentMonth + monthOffset, day))
  }

  const handleSave = () => {
    const [hours, minutes] = selectedTime.split(':').map(Number)
    const finalDate = new Date(selectedDate)
    finalDate.setHours(hours ?? 0, minutes ?? 0, 0, 0)
    onSave(finalDate)
    onClose()
  }

  const renderCalendar = () => {
    const cells: React.ReactNode[] = []
    const previousMonthDays = new Date(currentYear, currentMonth, 0).getDate()

    for (let i = leadingDays - 1; i >= 0; i--) {
      const day = previousMonthDays - i
      cells.push(
        <button
          key={`prev-${day}`}
          className="w-8 h-8 text-gray-400 hover:bg-gray-700 rounded text-sm"
          onClick={() => showMonth(-1, day)}
        >
          {day}
        </button>
      )
    }

    for (let day = 1; day <= daysInMonth; day++) {
      const isSelected = day === selectedDate.getDate()
      const isToday = isSameDay(new Date(currentYear, currentMonth, day), today)
      cells.push(
        <button
          key={day}
          className={`w-8 h-8 rounded text-sm ${
            isSelected
              ? 'bg-blue-600 text-white'
              : isToday
                ? 'bg-blue-100 text-blue-600 font-semibold'
                : 'hover:bg-gray-700'
          }`}
          onClick={() => showMonth(0, day)}
        >
          {day}
        </button>
      )
    }

    const remainingSlots = 42 - cells.length
    for (let day = 1; day <= remainingSlots; day++) {
      cells.push(
        <button
          key={`next-${day}`}
          className="w-8 h-8 text-gray-400 hover:bg-gray-700 rounded text-sm"
          onClick={() => showMonth(1, day)}
        >
          {day}
        </button>
      )
    }

    return cells
  }

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-md p-0 bg-gray-800 text-white border-gray-700">
        <DialogHeader className="p-4 border-b border-gray-700">
          <div className="flex items-center justify-between">
            <DialogTitle className="text-white">{t('title')}</DialogTitle>
            <Button
              variant="ghost"
              size="sm"
              onClick={onClose}
              aria-label={tCommon('close')}
              className="text-white hover:bg-gray-700"
            >
              <X className="w-4 h-4" />
            </Button>
          </div>
        </DialogHeader>

        <div className="p-4">
          <div className="flex items-center justify-between mb-4">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => showMonth(-1, 1)}
              aria-label={t('previousMonth')}
              className="text-white hover:bg-gray-700"
            >
              ←
            </Button>
            <h3 className="font-semibold">{format.monthYear(selectedDate)}</h3>
            <Button
              variant="ghost"
              size="sm"
              onClick={() => showMonth(1, 1)}
              aria-label={t('nextMonth')}
              className="text-white hover:bg-gray-700"
            >
              →
            </Button>
          </div>

          <div className="grid grid-cols-7 gap-1 mb-2">
            {weekdayNames.map(name => (
              <div key={name} className="text-center text-xs text-gray-400 py-1">
                {name}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1 mb-4">{renderCalendar()}</div>

          <div className="mb-6">
            <label className="text-sm text-gray-300 block mb-2">{t('dueDate')}</label>
            <div className="flex space-x-2">
              <Input
                type="date"
                value={toDateInputValue(selectedDate)}
                onChange={(e) => {
                  const [year, month, day] = e.target.value.split('-').map(Number)
                  if (year && month && day) setSelectedDate(new Date(year, month - 1, day))
                }}
                className="bg-gray-700 border-gray-600 text-white flex-1"
              />
              <Input
                type="time"
                value={selectedTime}
                onChange={(e) => setSelectedTime(e.target.value)}
                className="bg-gray-700 border-gray-600 text-white w-24"
              />
            </div>
          </div>

          <div className="flex space-x-2">
            <Button onClick={handleSave} className="bg-blue-600 hover:bg-blue-700 text-white flex-1">
              {tCommon('save')}
            </Button>
            <Button variant="ghost" onClick={onClose} className="text-gray-300 hover:bg-gray-700">
              {tCommon('cancel')}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
