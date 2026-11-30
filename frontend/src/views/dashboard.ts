import { renderSerieChart } from '../components/chart'
import { MaterialIcon, type MaterialIconName } from '../components/MaterialIcon'
import { openMovimientoModal } from '../components/movimiento-modal'
import { navigate } from '../router'
import { api } from '../services/api'
import { setPeriodo, setQuincena, state } from '../state'
import type { MedioPago, Resumen } from '../types'
import {
  emptyState,
  renderError,
  skeletonCards,
  skeletonPanel,
  toast,
} from '../ui'
import {
  clamp,
  esc,
  money,
  pct,
  periodoActual,
} from '../utils'

const MEDIO_ICONS: Record<MedioPago, MaterialIconName> = {
  'Cuenta Bancaria / Débito': 'account_balance',
  'Billetera / Físico': 'account_balance_wallet',
  'Tarjeta de Crédito': 'credit_card',
}

function periodOptions(periodos: string[]): string {
  const values: string[] = ['all']
  const push = (value: string): void => {
    if (value && value !== 'all' && !values.includes(value)) values.push(value)
  }

  push(periodoActual())
  push(state.periodo)
  for (const periodo of periodos) push(periodo)

  return values
    .map(
      (value) =>
        `<option value="${esc(value)}" ${state.periodo === value ? 'selected' : ''}>${
          value === 'all' ? 'Acumulado total' : esc(value)
        }</option>`,
    )
    .join('')
}

function kpiCell(
  label: string,
  value: string,
  hint: string,
  tone: string,
  iconName: MaterialIconName,
): string {
  return `<div class="p-4 sm:p-5">
    <div class="flex items-center justify-between gap-2">
      <span class="text-xs font-medium text-slate-500 dark:text-slate-400">${label}</span>
      <span class="text-slate-400 dark:text-slate-500">${MaterialIcon(iconName, 'text-[17px]')}</span>
    </div>
    <p class="mt-2 break-words text-xl font-semibold leading-tight tracking-tight num sm:text-2xl ${tone}">${value}</p>
    <p class="mt-1 text-[11px] text-slate-400 dark:text-slate-500">${hint}</p>
  </div>`
}

function dashboardSkeleton(): string {
  return `<div class="space-y-5">
    <div class="h-9 w-44 animate-pulse rounded-lg bg-slate-200 dark:bg-slate-800"></div>
    ${skeletonCards(4)}
    <div class="grid gap-4 lg:grid-cols-3">
      ${skeletonPanel('h-52')}
      ${skeletonPanel('h-52 lg:col-span-2')}
    </div>
    <div class="grid gap-4 lg:grid-cols-2">
      ${skeletonPanel('h-64')}
      ${skeletonPanel('h-64')}
    </div>
  </div>`
}

let dashboardToken = 0

export async function renderDashboard(view: HTMLElement): Promise<void> {
  const token = ++dashboardToken
  view.dataset.route = 'dashboard'
  view.innerHTML = dashboardSkeleton()

  try {
    const resumen = await api.resumen(state.periodo, state.quincena)
    if (token !== dashboardToken || view.dataset.route !== 'dashboard') return
    view.innerHTML = dashboardHtml(resumen)
    bindDashboard(view)
  } catch (error) {
    if (token !== dashboardToken || view.dataset.route !== 'dashboard') return
    renderError(view, error instanceof Error ? error.message : 'Error desconocido.')
  }
}

function dashboardHtml(resumen: Resumen): string {
  const periodLabel = state.periodo === 'all' ? 'Acumulado total' : state.periodo
  const hasData = resumen.totales.ingresos !== 0 || resumen.totales.egresos !== 0
  const hasNegativeSaving = resumen.serie.some((point) => point.ahorro < 0)
  const balanceTone =
    resumen.totales.balance >= 0
      ? 'text-teal-700 dark:text-teal-300'
      : 'text-rose-600 dark:text-rose-400'
  const savingTone =
    resumen.totales.tasa_ahorro >= 0
      ? 'text-teal-700 dark:text-teal-300'
      : 'text-rose-600 dark:text-rose-400'

  const medios = resumen.medios
    .map(
      (medio) => `<div>
        <div class="flex items-baseline justify-between gap-3">
          <p class="flex min-w-0 items-center gap-2 text-sm font-medium">
            <span class="text-slate-400 dark:text-slate-500">${MaterialIcon(
              MEDIO_ICONS[medio.medio_pago] ?? 'payments',
              'text-[18px]',
            )}</span>
            <span class="truncate">${esc(medio.medio_pago)}</span>
          </p>
          <p class="shrink-0 text-sm font-semibold num ${
            medio.balance >= 0 ? 'text-teal-700 dark:text-teal-300' : 'text-rose-600 dark:text-rose-400'
          }">${money(medio.balance)}</p>
        </div>
        <div class="mt-1 flex flex-wrap justify-between gap-x-3 gap-y-0.5 text-[11px] text-slate-500 dark:text-slate-400">
          <span class="num">Ingresos ${money(medio.ingresos)}</span>
          <span class="num">Egresos ${money(medio.egresos)}</span>
          <span class="num font-medium text-slate-600 dark:text-slate-300">${pct(medio.pct_gasto)} del gasto</span>
        </div>
        <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div class="h-full rounded-full" style="width:${clamp(medio.pct_gasto, 0, 100)}%; background-color: var(--accent-color)"></div>
        </div>
      </div>`,
    )
    .join('')

  const categorias = resumen.categorias
    .map((categoria) => {
      const clickable = categoria.id !== null
      const budget = categoria.presupuesto_mensual ?? null
      const budgetPct = budget && budget > 0 ? Math.round((categoria.total / budget) * 100) : null
      const budgetBadge =
        budgetPct !== null
          ? `<span class="rounded-full px-2 py-0.5 text-[10px] font-semibold ${
              budgetPct >= 100
                ? 'bg-rose-100 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300'
                : budgetPct >= 80
                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                  : 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300'
            }">${budgetPct}% de ${money(budget!)}</span>`
          : ''

      return `<div ${
        clickable ? `data-cat-nav="${categoria.id}" role="button" tabindex="0"` : ''
      } class="${
        clickable
          ? 'cursor-pointer rounded-xl p-1.5 -mx-1.5 transition hover:bg-slate-50 dark:hover:bg-slate-800/60'
          : ''
      }">
        <div class="flex items-baseline justify-between gap-2">
          <p class="flex min-w-0 flex-wrap items-center gap-1.5 text-sm">
            <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-lg text-white" style="background-color: ${esc(
              categoria.color || '#64748B',
            )}">${MaterialIcon(categoria.icono || 'category', 'text-[14px]')}</span>
            <span class="truncate font-medium">${esc(categoria.nombre)}</span>
            ${categoria.es_gasto_hormiga ? '<span class="badge-teal shrink-0">Hormiga</span>' : ''}
            ${budgetBadge}
          </p>
          <p class="shrink-0 text-sm font-medium num">${money(categoria.total)}</p>
        </div>
        <div class="mt-1.5 flex items-center gap-2">
          <div class="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
            <div class="h-full rounded-full" style="width:${clamp(
              budgetPct !== null ? budgetPct : categoria.pct,
              0,
              100,
            )}%; background-color: ${
        budgetPct !== null && budgetPct >= 100
          ? '#e11d48'
          : budgetPct !== null && budgetPct >= 80
            ? '#d97706'
            : esc(categoria.color || 'var(--accent-color)')
      }"></div>
          </div>
          <span class="w-12 text-right text-[11px] num text-slate-500 dark:text-slate-400">${pct(categoria.pct)}</span>
        </div>
      </div>`
    })
    .join('')

  return `<section class="space-y-5">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p class="label">Panel financiero</p>
        <h1 class="mt-1 text-2xl font-semibold tracking-tight">Resumen</h1>
        <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">${esc(periodLabel)}${
    state.quincena !== 'all' ? ` · ${esc(state.quincena)}` : ''
  }</p>
      </div>
      <div class="flex flex-wrap items-center gap-2">
        <select id="periodo-select" class="input h-10 w-full sm:w-44">
          ${periodOptions(resumen.periodos)}
        </select>
        <select id="quincena-select" class="input h-10 w-full sm:w-36">
          <option value="all" ${state.quincena === 'all' ? 'selected' : ''}>Mes completo</option>
          <option value="Quincena 1" ${state.quincena === 'Quincena 1' ? 'selected' : ''}>Quincena 1</option>
          <option value="Quincena 2" ${state.quincena === 'Quincena 2' ? 'selected' : ''}>Quincena 2</option>
        </select>
      </div>
    </div>

    ${
      hasData
        ? ''
        : `<div class="card flex flex-col items-start gap-3 p-5 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <p class="text-sm font-semibold">Aún no hay movimientos en este periodo</p>
              <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">Registra tu primer ingreso o egreso para activar el panel.</p>
            </div>
            <button type="button" data-action="new" class="btn-primary shrink-0">${MaterialIcon(
              'add',
              'text-[18px]',
            )} Nuevo movimiento</button>
          </div>`
    }

    <div class="card grid grid-cols-2 divide-x divide-y divide-slate-200/80 overflow-hidden dark:divide-slate-800/80 lg:grid-cols-4 lg:divide-y-0">
      ${kpiCell('Balance neto', money(resumen.totales.balance), 'Disponible del periodo', balanceTone, 'account_balance_wallet')}
      ${kpiCell('Ingresos', money(resumen.totales.ingresos), 'Total capturado', 'text-teal-700 dark:text-teal-300', 'trending_up')}
      ${kpiCell('Egresos', money(resumen.totales.egresos), 'Total de gastos', 'text-rose-600 dark:text-rose-400', 'receipt_long')}
      ${kpiCell('Tasa de ahorro', pct(resumen.totales.tasa_ahorro), 'Ingreso retenido', savingTone, 'savings')}
    </div>

    <div class="grid gap-4 lg:grid-cols-3">
      <div class="card p-5">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="label flex items-center gap-1">${MaterialIcon('bug_report', 'text-[14px]')} Gastos hormiga</p>
            <p class="mt-2 text-2xl font-semibold tracking-tight num">${money(resumen.hormiga.monto)}</p>
          </div>
          <span class="badge-teal">${pct(resumen.hormiga.pct_egresos)} de egresos</span>
        </div>
        <div class="mt-4 h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div class="h-full rounded-full" style="width:${clamp(resumen.hormiga.pct_egresos, 0, 100)}%; background-color: var(--accent-color)"></div>
        </div>
        <div class="mt-2 flex items-center justify-between gap-3 text-[11px] text-slate-500 dark:text-slate-400">
          <span class="num">${pct(resumen.hormiga.pct_egresos)} de los egresos</span>
          <span class="num">${pct(resumen.hormiga.pct_ingresos)} de los ingresos</span>
        </div>
        <p class="mt-3 text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
          Solo considera categorías marcadas como gasto hormiga.
        </p>
      </div>

      <div class="card p-5 lg:col-span-2">
        <div class="flex items-center justify-between gap-3">
          <div>
            <p class="label">Últimos 12 meses</p>
            <p class="mt-1 text-sm font-medium">Ingresos vs. egresos vs. ahorro</p>
          </div>
        </div>
        <div class="mt-3">${renderSerieChart(resumen.serie)}</div>
        <div class="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-[11px] text-slate-500 dark:text-slate-400">
          <span class="flex items-center gap-1.5"><span class="h-2 w-2 rounded-full bg-teal-500"></span>Ingresos</span>
          <span class="flex items-center gap-1.5"><span class="h-2 w-2 rounded-full bg-rose-400"></span>Egresos</span>
          <span class="flex items-center gap-1.5"><span class="h-2 w-2 rounded-full bg-slate-400"></span>Ahorro neto</span>
          ${
            hasNegativeSaving
              ? '<span class="flex items-center gap-1.5"><span class="h-2 w-2 rounded-full bg-amber-500"></span>Ahorro negativo</span>'
              : ''
          }
        </div>
      </div>
    </div>

    <div class="grid gap-4 lg:grid-cols-2">
      <div class="card p-5">
        <p class="label">Medios de pago</p>
        <div class="mt-4 space-y-4">${medios}</div>
      </div>

      <div class="card p-5">
        <div class="flex items-center justify-between gap-3">
          <p class="label">Egresos por categoría</p>
          <span class="text-[11px] text-slate-400">${resumen.categorias.length}</span>
        </div>
        <div class="mt-4">
          ${
            resumen.categorias.length > 0
              ? `<div class="space-y-3">${categorias}</div>`
              : emptyState('Sin egresos en el periodo', 'Registra un gasto para ver el desglose por categoría.', 'category')
          }
        </div>
      </div>
    </div>
  </section>`
}

function bindDashboard(view: HTMLElement): void {
  view.querySelector<HTMLSelectElement>('#periodo-select')?.addEventListener('change', (event) => {
    const select = event.currentTarget as HTMLSelectElement
    setPeriodo(select.value)
    window.dispatchEvent(new Event('kf:reload'))
  })

  view.querySelector<HTMLSelectElement>('#quincena-select')?.addEventListener('change', (event) => {
    const select = event.currentTarget as HTMLSelectElement
    setQuincena(select.value)
    window.dispatchEvent(new Event('kf:reload'))
  })

  view.querySelectorAll<HTMLElement>('[data-action="new"]').forEach((button) => {
    button.addEventListener('click', () => {
      void openMovimientoModal().catch((error) => {
        toast(error instanceof Error ? error.message : 'No se pudo abrir el formulario.', 'error')
      })
    })
  })

  view.querySelectorAll<HTMLElement>('[data-cat-nav]').forEach((row) => {
    const go = (): void => {
      const id = Number(row.dataset.catNav)
      if (id > 0) navigate(`categorias/${id}`)
    }
    row.addEventListener('click', go)
    row.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault()
        go()
      }
    })
  })
}
