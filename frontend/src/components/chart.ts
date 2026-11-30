import type { SeriePunto } from '../types'
import { esc, money } from '../utils'

const INCOME = '#14B8A6'
const EXPENSE = '#FB7185'
const SAVING = '#94A3B8'
const SAVING_NEGATIVE = '#F59E0B'

function bar(x: number, y: number, width: number, height: number, color: string, title: string): string {
  const safeHeight = Math.max(height, 1)
  return `<rect x="${x.toFixed(1)}" y="${y.toFixed(1)}" width="${width.toFixed(1)}" height="${safeHeight.toFixed(
    1,
  )}" rx="1.6" fill="${color}"><title>${esc(title)}</title></rect>`
}

export function renderSerieChart(serie: SeriePunto[]): string {
  const hasData = serie.some((point) => point.ingresos > 0 || point.egresos > 0 || point.ahorro !== 0)

  if (!hasData) {
    return `<div class="flex h-44 items-center justify-center rounded-xl border border-dashed border-slate-300 bg-slate-50/60 px-4 text-center text-xs text-slate-400 dark:border-slate-700 dark:bg-slate-900/40">Aún no hay datos suficientes para graficar.</div>`
  }

  const width = 400
  const height = 232
  const left = 8
  const right = 8
  const top = 16
  const bottom = 198
  const innerWidth = width - left - right
  const plotHeight = bottom - top

  const hasNegative = serie.some((point) => point.ahorro < 0)
  const zeroY = hasNegative ? top + plotHeight * 0.7 : bottom
  const positiveHeight = zeroY - top
  const negativeHeight = bottom - zeroY

  const maxPositive = Math.max(
    1,
    ...serie.flatMap((point) => [point.ingresos, point.egresos, Math.max(0, point.ahorro)]),
  )
  const maxNegative = Math.max(1, ...serie.map((point) => Math.max(0, -point.ahorro)))

  const groupWidth = innerWidth / serie.length
  const barWidth = Math.max(3, Math.min(8, groupWidth * 0.2))
  const gap = Math.max(1, groupWidth * 0.035)
  const totalBarsWidth = barWidth * 3 + gap * 2

  const parts: string[] = []

  for (const fraction of [0.25, 0.5, 0.75]) {
    const y = zeroY - positiveHeight * fraction
    parts.push(
      `<line x1="${left}" y1="${y.toFixed(1)}" x2="${width - right}" y2="${y.toFixed(
        1,
      )}" stroke="#94A3B8" stroke-opacity="0.16" stroke-width="1" stroke-dasharray="3 4"/>`,
    )
  }

  parts.push(
    `<line x1="${left}" y1="${zeroY.toFixed(1)}" x2="${width - right}" y2="${zeroY.toFixed(
      1,
    )}" stroke="#94A3B8" stroke-opacity="0.4" stroke-width="1"/>`,
  )

  serie.forEach((point, index) => {
    const label = point.periodo.split(' ')[0] ?? ''
    const groupX = left + index * groupWidth + (groupWidth - totalBarsWidth) / 2
    const incomeX = groupX
    const expenseX = groupX + barWidth + gap
    const savingX = groupX + (barWidth + gap) * 2

    if (point.ingresos > 0) {
      const barHeight = (point.ingresos / maxPositive) * positiveHeight
      parts.push(
        bar(
          incomeX,
          zeroY - barHeight,
          barWidth,
          barHeight,
          INCOME,
          `${point.periodo} · Ingresos ${money(point.ingresos)}`,
        ),
      )
    }

    if (point.egresos > 0) {
      const barHeight = (point.egresos / maxPositive) * positiveHeight
      parts.push(
        bar(
          expenseX,
          zeroY - barHeight,
          barWidth,
          barHeight,
          EXPENSE,
          `${point.periodo} · Egresos ${money(point.egresos)}`,
        ),
      )
    }

    if (point.ahorro >= 0) {
      if (point.ahorro > 0) {
        const barHeight = (point.ahorro / maxPositive) * positiveHeight
        parts.push(
          bar(
            savingX,
            zeroY - barHeight,
            barWidth,
            barHeight,
            SAVING,
            `${point.periodo} · Ahorro ${money(point.ahorro)}`,
          ),
        )
      }
    } else {
      const barHeight = (Math.abs(point.ahorro) / maxNegative) * negativeHeight
      parts.push(
        bar(
          savingX,
          zeroY,
          barWidth,
          barHeight,
          SAVING_NEGATIVE,
          `${point.periodo} · Ahorro negativo ${money(point.ahorro)}`,
        ),
      )
    }

    parts.push(
      `<text x="${(left + index * groupWidth + groupWidth / 2).toFixed(
        1,
      )}" y="${bottom + 15}" text-anchor="middle" font-size="8" fill="#94A3B8">${esc(label)}</text>`,
    )
  })

  return `<svg viewBox="0 0 ${width} ${height}" class="h-auto w-full" role="img" aria-label="Ingresos, egresos y ahorro neto de los últimos 12 meses">${parts.join(
    '',
  )}</svg>`
}
