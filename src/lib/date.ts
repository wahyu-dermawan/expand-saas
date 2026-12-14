import type { Locale } from '../types/models'
import { COPY } from './i18n'

/**
 * Returns local YYYY-MM-DD (WIB/device timezone safe — avoids toISOString UTC bug).
 */
export function getLocalDateStr(date: Date = new Date()): string {
  const y = date.getFullYear()
  const m = String(date.getMonth() + 1).padStart(2, '0')
  const d = String(date.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function getMonthKey(year: number, monthIndex: number): string {
  return `${year}-${String(monthIndex + 1).padStart(2, '0')}`
}

export function getLocalMonthKey(date: Date = new Date()): string {
  return getLocalDateStr(date).slice(0, 7)
}

export function getDaysInMonth(year: number, monthIndex: number): number {
  return new Date(year, monthIndex + 1, 0).getDate()
}

export function shiftMonthKey(monthKey: string, deltaMonths: number): string {
  const year = Number(monthKey.slice(0, 4))
  const monthIndex = Number(monthKey.slice(5, 7)) - 1
  const totalMonths = year * 12 + monthIndex + deltaMonths
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12
  return getMonthKey(targetYear, targetMonthIndex)
}

export function getPaydayCycleKey(dateOrStr: Date | string = new Date()): string {
  const dateStr = typeof dateOrStr === 'string' ? dateOrStr : getLocalDateStr(dateOrStr)
  const day = Number(dateStr.slice(8, 10))
  const monthKey = dateStr.slice(0, 7)
  if (day === 1) {
    return shiftMonthKey(monthKey, -1)
  }
  return monthKey
}

export function addMonthsToDateStr(dateStr: string, months: number): string {
  const year = Number(dateStr.slice(0, 4))
  const monthIndex = Number(dateStr.slice(5, 7)) - 1
  const day = Number(dateStr.slice(8, 10))
  const totalMonths = year * 12 + monthIndex + months
  const targetYear = Math.floor(totalMonths / 12)
  const targetMonthIndex = ((totalMonths % 12) + 12) % 12
  const maxDay = getDaysInMonth(targetYear, targetMonthIndex)
  const clampedDay = Math.min(Math.max(1, day), maxDay)
  return `${targetYear}-${String(targetMonthIndex + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`
}

export function formatMonthLabel(year: number, monthIndex: number, locale: Locale): string {
  const d = new Date(year, monthIndex, 1)
  return d.toLocaleDateString(locale === 'en' ? 'en-US' : 'id-ID', {
    month: 'long',
    year: 'numeric',
  })
}

export function formatDateGroupLabel(dateStr: string, locale: Locale): string {
  const today = getLocalDateStr()
  const yestDate = new Date()
  yestDate.setDate(yestDate.getDate() - 1)
  const yesterday = getLocalDateStr(yestDate)

  if (dateStr === today) return COPY[locale].today
  if (dateStr === yesterday) return COPY[locale].yesterday

  return new Date(`${dateStr}T12:00:00`).toLocaleDateString(
    locale === 'en' ? 'en-US' : 'id-ID',
    { weekday: 'short', day: 'numeric', month: 'short' },
  )
}
