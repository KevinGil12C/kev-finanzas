import type { Quincena } from './types'

export const MESES = [
  'Ene',
  'Feb',
  'Mar',
  'Abr',
  'May',
  'Jun',
  'Jul',
  'Ago',
  'Sep',
  'Oct',
  'Nov',
  'Dic',
]

export function esc(value: unknown): string {
  return String(value ?? '').replace(/[&<>"']/g, (char) => {
    switch (char) {
      case '&':
        return '&amp;'
      case '<':
        return '&lt;'
      case '>':
        return '&gt;'
      case '"':
        return '&quot;'
      default:
        return '&#39;'
    }
  })
}

const moneyFormatter = new Intl.NumberFormat('es-MX', {
  style: 'currency',
  currency: 'MXN',
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

export function money(value: number): string {
  return moneyFormatter.format(Number.isFinite(value) ? value : 0)
}

export function moneyAbs(value: number): string {
  return money(Math.abs(value))
}

export function signedMoney(value: number): string {
  const sign = value < 0 ? '\u2212' : '+'
  return `${sign}${money(Math.abs(value))}`
}

export function pct(value: number, digits = 1): string {
  const safe = Number.isFinite(value) ? value : 0
  return `${safe.toFixed(digits)}%`
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export function round2(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100
}

export function parseAmount(value: string): number | null {
  const cleaned = value
    .replace(/\s/g, '')
    .replace(/,/g, '.')
    .replace(/[^\d.-]/g, '')
  if (cleaned === '' || cleaned === '-' || cleaned === '.') return null
  const parsed = Number(cleaned)
  return Number.isFinite(parsed) ? parsed : null
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

export function todayISO(): string {
  const now = new Date()
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`
}

export function periodoFromDate(fecha: string): string {
  const [year, month] = fecha.split('-').map(Number)
  if (!year || !month || month < 1 || month > 12) return ''
  return `${MESES[month - 1]} ${year}`
}

export function quincenaFromDate(fecha: string): Quincena {
  const day = Number(fecha.slice(8, 10))
  return day <= 15 ? 'Quincena 1' : 'Quincena 2'
}

export function periodoActual(): string {
  return periodoFromDate(todayISO())
}

export function dateParts(fecha: string): { day: string; month: string; year: string } {
  const [year = '', month = '', day = ''] = fecha.split('-')
  const monthIndex = Number(month) - 1
  return {
    day: day || '--',
    month: MESES[monthIndex] ?? '---',
    year,
  }
}

export function lastPeriods(count = 12): string[] {
  const now = new Date()
  const result: string[] = []
  for (let i = 0; i < count; i += 1) {
    const date = new Date(now.getFullYear(), now.getMonth() - i, 1)
    result.push(`${MESES[date.getMonth()]} ${date.getFullYear()}`)
  }
  return result
}

export function debounce<A extends unknown[]>(
  fn: (...args: A) => void,
  wait: number,
): (...args: A) => void {
  let timer: number | undefined
  return (...args: A) => {
    if (timer !== undefined) window.clearTimeout(timer)
    timer = window.setTimeout(() => fn(...args), wait)
  }
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1500)
}
