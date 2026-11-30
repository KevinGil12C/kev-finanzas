import { MaterialIcon } from '../components/MaterialIcon'
import { openMovimientoModal } from '../components/movimiento-modal'
import { navigate } from '../router'
import { api } from '../services/api'
import { loadCategorias } from '../state'
import type { Categoria, Movimiento, Tipo } from '../types'
import { MEDIOS } from '../types'
import { emptyState, renderError, skeletonPanel } from '../ui'
import {
  dateParts,
  debounce,
  esc,
  money,
  periodoActual,
  signedMoney,
} from '../utils'
import { confirmAction, showToast } from '../utils/alerts'

const filtros = {
  q: '',
  periodo: 'all',
  quincena: '',
  tipo: '',
  categoria_id: '',
  medio_pago: '',
}

type FilterKey = keyof typeof filtros

let currentMovs: Movimiento[] = []
let nextCursor: string | null = null
let hasMoreMovs = false
let reloadToken = 0
let viewToken = 0

function periodoOptions(periodos: string[], selected: string): string {
  const values: string[] = ['all']
  const push = (value: string): void => {
    if (value && value !== 'all' && !values.includes(value)) values.push(value)
  }

  push(periodoActual())
  push(selected)
  for (const periodo of periodos) push(periodo)

  return values
    .map(
      (value) =>
        `<option value="${esc(value)}" ${value === selected ? 'selected' : ''}>${
          value === 'all' ? 'Todos los periodos' : esc(value)
        }</option>`,
    )
    .join('')
}

function categoriaOptions(categorias: Categoria[], selected: string): string {
  const grupos: Record<Tipo, Categoria[]> = { ingreso: [], egreso: [] }
  for (const categoria of categorias) grupos[categoria.tipo].push(categoria)

  const block = (tipo: Tipo, label: string): string => {
    const items = grupos[tipo]
    if (items.length === 0) return ''
    return `<optgroup label="${label}">${items
      .map(
        (categoria) =>
          `<option value="${categoria.id}" ${selected === String(categoria.id) ? 'selected' : ''}>${esc(
            categoria.nombre,
          )}</option>`,
      )
      .join('')}</optgroup>`
  }

  return `<option value="">Todas</option>${block('ingreso', 'Ingresos')}${block('egreso', 'Egresos')}`
}

function movimientosHtml(categorias: Categoria[], periodos: string[]): string {
  return `<section class="space-y-4">
    <div>
      <p class="label">Historial</p>
      <h1 class="mt-1 text-2xl font-semibold tracking-tight">Movimientos</h1>
    </div>

    <div class="card p-3 sm:p-4">
      <div class="relative">
        <span class="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400">${MaterialIcon(
          'search',
          'text-[18px]',
        )}</span>
        <input
          id="f-q"
          type="search"
          placeholder="Buscar por nota o categoría"
          class="input pl-9"
          autocomplete="off"
          value="${esc(filtros.q)}"
        />
      </div>

      <div class="mt-3 grid grid-cols-1 gap-2 sm:grid-cols-3 lg:grid-cols-5">
        <label class="block min-w-0">
          <span class="label mb-1 block">Periodo</span>
          <select id="f-periodo" class="input h-10 min-w-0 py-0">${periodoOptions(periodos, filtros.periodo)}</select>
        </label>
        <label class="block min-w-0">
          <span class="label mb-1 block">Quincena</span>
          <select id="f-quincena" class="input h-10 min-w-0 py-0">
            <option value="">Todas</option>
            <option value="Quincena 1" ${filtros.quincena === 'Quincena 1' ? 'selected' : ''}>Quincena 1</option>
            <option value="Quincena 2" ${filtros.quincena === 'Quincena 2' ? 'selected' : ''}>Quincena 2</option>
          </select>
        </label>
        <label class="block min-w-0">
          <span class="label mb-1 block">Tipo</span>
          <select id="f-tipo" class="input h-10 min-w-0 py-0">
            <option value="">Todos</option>
            <option value="ingreso" ${filtros.tipo === 'ingreso' ? 'selected' : ''}>Ingresos</option>
            <option value="egreso" ${filtros.tipo === 'egreso' ? 'selected' : ''}>Egresos</option>
          </select>
        </label>
        <label class="block min-w-0">
          <span class="label mb-1 block">Categoría</span>
          <select id="f-categoria" class="input h-10 min-w-0 py-0">${categoriaOptions(
            categorias,
            filtros.categoria_id,
          )}</select>
        </label>
        <label class="block min-w-0">
          <span class="label mb-1 block">Medio de pago</span>
          <select id="f-medio" class="input h-10 min-w-0 py-0">
            <option value="">Todos</option>
            ${MEDIOS.map(
              (medio) =>
                `<option value="${esc(medio)}" ${filtros.medio_pago === medio ? 'selected' : ''}>${esc(
                  medio,
                )}</option>`,
            ).join('')}
          </select>
        </label>
      </div>

      <div class="mt-3 flex items-center justify-between gap-3">
        <button type="button" id="f-clear" class="text-xs font-medium text-slate-500 underline-offset-2 transition hover:text-slate-800 hover:underline dark:text-slate-400 dark:hover:text-white">
          Limpiar filtros
        </button>
        <p id="mov-summary" class="text-right text-[11px] text-slate-500 dark:text-slate-400"></p>
      </div>
    </div>

    <div id="mov-list"></div>
  </section>`
}

function itemHtml(mov: Movimiento): string {
  const { day, month } = dateParts(mov.fecha)
  const isIncome = mov.tipo === 'ingreso'
  const tone = isIncome
    ? 'text-teal-700 dark:text-teal-300'
    : 'text-rose-600 dark:text-rose-400'
  const amount = isIncome ? signedMoney(mov.monto) : `\u2212${money(mov.monto)}`

  return `<article class="p-3.5 transition hover:bg-slate-50/70 dark:hover:bg-slate-800/40 sm:px-4">
    <div class="flex items-start gap-3">
      <div class="flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-xl border border-slate-200/80 bg-slate-50 dark:border-slate-800 dark:bg-slate-800/60">
        <span class="text-[9px] font-semibold uppercase tracking-wide text-slate-400">${esc(month)}</span>
        <span class="text-sm font-semibold num">${esc(day)}</span>
      </div>
      <div class="min-w-0 flex-1">
        <div class="flex items-start justify-between gap-3">
          <button type="button" data-open="${mov.id}" class="min-w-0 flex-1 text-left">
            <p class="flex items-center gap-1.5 truncate text-sm font-medium">
              ${
                mov.categoria_icono
                  ? `<span class="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-md text-white" style="background-color: ${esc(
                      mov.categoria_color || '#64748B',
                    )}">${MaterialIcon(mov.categoria_icono, 'text-[12px]')}</span>`
                  : ''
              }
              <span class="truncate">${esc(mov.categoria ?? 'Sin categoría')}</span>
            </p>
            <p class="mt-0.5 truncate text-xs text-slate-500 dark:text-slate-400">${esc(mov.nota ?? 'Sin nota')}</p>
          </button>
          <p class="shrink-0 text-sm font-semibold num ${tone}">${amount}</p>
        </div>
        <div class="mt-2 flex flex-wrap items-center gap-1.5">
          <span class="badge-muted whitespace-nowrap">${esc(mov.medio_pago)}</span>
          <span class="badge-muted whitespace-nowrap">${esc(mov.quincena)}</span>
          ${mov.es_gasto_hormiga ? '<span class="badge-teal">Hormiga</span>' : ''}
          ${
            mov.comprobante_url
              ? `<span class="badge-muted inline-flex items-center gap-0.5">${MaterialIcon(
                  'receipt_long',
                  'text-[12px]',
                )} Ticket</span>`
              : ''
          }
          <span class="ml-auto flex items-center gap-0.5">
            <button type="button" data-edit="${mov.id}" class="icon-btn h-8 w-8" aria-label="Editar movimiento">${MaterialIcon(
              'edit',
              'text-[18px]',
            )}</button>
            <button type="button" data-del="${mov.id}" class="icon-btn h-8 w-8 hover:text-rose-600 dark:hover:text-rose-400" aria-label="Eliminar movimiento">${MaterialIcon(
              'delete',
              'text-[18px]',
            )}</button>
          </span>
        </div>
      </div>
    </div>
  </article>`
}

interface ListResponse {
  movimientos: Movimiento[]
  total: number
  totales: { ingresos: number; egresos: number }
  has_more?: boolean
  next_cursor?: string | null
}

function summaryText(response: ListResponse, loadedCount: number): string {
  const prefix = loadedCount < response.total ? `Mostrando ${loadedCount} de ${response.total} · ` : ''

  return `${prefix}${response.total} mov. · Ing. ${money(response.totales.ingresos)} · Egr. ${money(
    response.totales.egresos,
  )}`
}

function updateList(view: HTMLElement, response: ListResponse, append = false): void {
  currentMovs = append ? [...currentMovs, ...response.movimientos] : response.movimientos
  hasMoreMovs = Boolean(response.has_more)
  nextCursor = response.next_cursor ?? null

  const list = view.querySelector<HTMLElement>('#mov-list')
  if (list) {
    if (currentMovs.length > 0) {
      list.innerHTML = `<div class="card divide-y divide-slate-100 overflow-hidden dark:divide-slate-800/80">${currentMovs
        .map(itemHtml)
        .join('')}</div>${
        hasMoreMovs
          ? `<div class="mt-4 flex justify-center">
              <button type="button" id="mov-load-more" class="btn-ghost px-5 py-2.5 text-xs">
                Cargar más movimientos
              </button>
            </div>`
          : ''
      }`
      list.querySelector('#mov-load-more')?.addEventListener('click', () => {
        void loadMore(view)
      })
    } else {
      list.innerHTML = emptyState(
        'Sin movimientos',
        'Ajusta los filtros o registra un movimiento nuevo con el botón +.',
        'receipt_long',
      )
    }
  }

  const summary = view.querySelector<HTMLElement>('#mov-summary')
  if (summary) summary.textContent = summaryText(response, currentMovs.length)
}

async function loadMore(view: HTMLElement): Promise<void> {
  if (!hasMoreMovs || !nextCursor) return
  const btn = view.querySelector<HTMLButtonElement>('#mov-load-more')
  if (btn) {
    btn.disabled = true
    btn.textContent = 'Cargando…'
  }
  try {
    const response = await api.movimientos.list({ ...filtros, limit: 50, cursor: nextCursor })
    updateList(view, response, true)
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'Error al cargar más.', 'error')
    if (btn) {
      btn.disabled = false
      btn.textContent = 'Cargar más movimientos'
    }
  }
}

async function reload(view: HTMLElement): Promise<void> {
  const list = view.querySelector<HTMLElement>('#mov-list')
  if (!list) return

  const token = ++reloadToken
  list.innerHTML = `<div class="space-y-2.5">${Array.from(
    { length: 4 },
    () => '<div class="h-20 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70"></div>',
  ).join('')}</div>`

  try {
    const response = await api.movimientos.list({ ...filtros, limit: 50 })
    if (token !== reloadToken) return
    updateList(view, response, false)
  } catch (error) {
    if (token !== reloadToken) return
    list.innerHTML = `<div class="card p-4 text-sm text-rose-600 dark:text-rose-400">${esc(
      error instanceof Error ? error.message : 'No se pudieron cargar los movimientos.',
    )}</div>`
  }
}

async function confirmDelete(id: number): Promise<void> {
  const mov = currentMovs.find((item) => item.id === id)
  if (!mov) return

  const confirmed = await confirmAction({
    title: '¿Eliminar movimiento?',
    text: `${mov.categoria ?? 'Sin categoría'} · ${money(mov.monto)}`,
    confirmText: 'Eliminar',
    danger: true,
  })

  if (!confirmed) return

  try {
    await api.movimientos.remove(id)
    showToast('Movimiento eliminado')
    window.dispatchEvent(new Event('kf:data-changed'))
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'No se pudo eliminar.', 'error')
  }
}

function bindMovimientos(view: HTMLElement): void {
  const searchInput = view.querySelector<HTMLInputElement>('#f-q')
  const triggerSearch = debounce(() => {
    void reload(view)
  }, 240)

  searchInput?.addEventListener('input', () => {
    filtros.q = searchInput.value
    triggerSearch()
  })

  const selectMap: Array<[string, FilterKey]> = [
    ['#f-periodo', 'periodo'],
    ['#f-quincena', 'quincena'],
    ['#f-tipo', 'tipo'],
    ['#f-categoria', 'categoria_id'],
    ['#f-medio', 'medio_pago'],
  ]

  for (const [selector, key] of selectMap) {
    view.querySelector<HTMLSelectElement>(selector)?.addEventListener('change', (event) => {
      filtros[key] = (event.currentTarget as HTMLSelectElement).value
      void reload(view)
    })
  }

  view.querySelector('#f-clear')?.addEventListener('click', () => {
    filtros.q = ''
    filtros.periodo = 'all'
    filtros.quincena = ''
    filtros.tipo = ''
    filtros.categoria_id = ''
    filtros.medio_pago = ''

    if (searchInput) searchInput.value = ''
    for (const [selector, key] of selectMap) {
      const element = view.querySelector<HTMLSelectElement>(selector)
      if (element) element.value = filtros[key]
    }
    void reload(view)
  })

  view.querySelector('#mov-list')?.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-open],[data-edit],[data-del]')
    if (!button) return

    const id = Number(button.dataset.open || button.dataset.edit || button.dataset.del)
    if (!id) return

    if (button.dataset.open) {
      navigate(`movimientos/${id}`)
      return
    }
    if (button.dataset.del) {
      void confirmDelete(id)
      return
    }

    const mov = currentMovs.find((item) => item.id === id)
    if (mov) {
      void openMovimientoModal(mov).catch((error) => {
        showToast(error instanceof Error ? error.message : 'No se pudo abrir el formulario.', 'error')
      })
    }
  })
}

export async function renderMovimientos(view: HTMLElement): Promise<void> {
  const token = ++viewToken
  view.dataset.route = 'movimientos'
  view.innerHTML = `<div class="space-y-4">${skeletonPanel('h-36')}${skeletonPanel('h-64')}</div>`

  try {
    const [categorias, list] = await Promise.all([
      loadCategorias(),
      api.movimientos.list({ ...filtros, limit: 50 }),
    ])
    if (token !== viewToken || view.dataset.route !== 'movimientos') return

    view.innerHTML = movimientosHtml(categorias, list.periodos)
    updateList(view, list, false)
    bindMovimientos(view)
  } catch (error) {
    if (token !== viewToken || view.dataset.route !== 'movimientos') return
    renderError(view, error instanceof Error ? error.message : 'No se pudieron cargar los movimientos.')
  }
}
