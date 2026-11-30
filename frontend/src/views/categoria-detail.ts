import { MaterialIcon } from '../components/MaterialIcon'
import { openMovimientoModal } from '../components/movimiento-modal'
import { navigate } from '../router'
import { api } from '../services/api'
import type { Categoria, Movimiento } from '../types'
import { emptyState, skeletonPanel, toast } from '../ui'
import { dateParts, esc, money, pct, signedMoney } from '../utils'
import { openCategoriaSwalModal, showToast } from '../utils/alerts'

let detailToken = 0

function movimientoRow(mov: Movimiento): string {
  const { day, month } = dateParts(mov.fecha)
  const tone =
    mov.tipo === 'ingreso'
      ? 'text-teal-700 dark:text-teal-300'
      : 'text-rose-600 dark:text-rose-400'

  return `<div data-mov-nav="${mov.id}" role="button" tabindex="0" class="flex cursor-pointer items-center gap-3 px-4 py-3 transition hover:bg-slate-50 dark:hover:bg-slate-800/50">
    <div class="flex h-10 w-10 shrink-0 flex-col items-center justify-center rounded-xl bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
      <span class="text-xs font-semibold leading-none num">${day}</span>
      <span class="mt-0.5 text-[9px] uppercase tracking-wider text-slate-400">${month}</span>
    </div>
    <div class="min-w-0 flex-1">
      <p class="truncate text-sm font-medium">${esc(mov.nota || mov.medio_pago)}</p>
      <p class="mt-0.5 truncate text-[11px] text-slate-500 dark:text-slate-400">
        ${esc(mov.medio_pago)} · ${esc(mov.quincena)} · ${esc(mov.periodo)}
      </p>
    </div>
    <p class="shrink-0 text-sm font-semibold num ${tone}">${
      mov.tipo === 'ingreso' ? signedMoney(mov.monto) : `\u2212${money(mov.monto)}`
    }</p>
  </div>`
}

export async function renderCategoriaDetail(view: HTMLElement, id: number): Promise<void> {
  const token = ++detailToken
  view.dataset.route = 'categoria-detail'
  view.innerHTML = `<div class="space-y-4">${skeletonPanel('h-32')}${skeletonPanel('h-64')}</div>`

  try {
    const response = await api.categorias.get(id)
    if (token !== detailToken || view.dataset.route !== 'categoria-detail') return

    const cat: Categoria = response.categoria
    const movimientos = response.movimientos
    const porcentaje = response.porcentaje

    view.innerHTML = `<section class="space-y-4">
      <div class="flex items-center justify-between gap-3">
        <button type="button" id="cat-back" class="btn-ghost px-3 py-2 text-xs">
          ${MaterialIcon('arrow_back', 'text-[16px]')} Categorías
        </button>
        <div class="flex items-center gap-2">
          <button type="button" id="cat-edit-btn" class="btn-ghost px-3 py-2 text-xs">
            ${MaterialIcon('edit', 'text-[16px]')} Editar
          </button>
          <button type="button" id="cat-add-mov" class="btn-primary px-3 py-2 text-xs">
            ${MaterialIcon('add', 'text-[16px]')} Movimiento
          </button>
        </div>
      </div>

      <div class="card p-5">
        <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div class="flex items-center gap-3.5 min-w-0">
            <span class="flex h-12 w-12 shrink-0 items-center justify-center rounded-2xl text-white shadow-sm" style="background-color: ${esc(
              cat.color,
            )}">${MaterialIcon(cat.icono, 'text-[24px]')}</span>
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <h1 class="truncate text-xl font-semibold tracking-tight">${esc(cat.nombre)}</h1>
                ${cat.es_gasto_hormiga ? '<span class="badge-teal">Gasto hormiga</span>' : ''}
                ${cat.activa ? '' : '<span class="badge-muted">Inactiva</span>'}
              </div>
              <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                ${cat.tipo === 'ingreso' ? 'Categoría de ingreso' : 'Categoría de egreso'} · ${
      cat.movimientos
    } movimiento${cat.movimientos === 1 ? '' : 's'}
              </p>
            </div>
          </div>
          <div class="sm:text-right">
            <p class="label">Total acumulado</p>
            <p class="mt-1 text-2xl font-semibold num ${
              cat.tipo === 'ingreso'
                ? 'text-teal-700 dark:text-teal-300'
                : 'text-rose-600 dark:text-rose-400'
            }">${money(cat.total ?? 0)}</p>
            <p class="mt-0.5 text-[11px] text-slate-500 dark:text-slate-400 num">
              ${pct(porcentaje)} del total de ${cat.tipo === 'ingreso' ? 'ingresos' : 'egresos'}
            </p>
          </div>
        </div>
      </div>

      <div class="card overflow-hidden">
        <div class="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <p class="label">Movimientos en esta categoría</p>
          <span class="text-[11px] text-slate-400">${movimientos.length}</span>
        </div>
        <div class="divide-y divide-slate-100 dark:divide-slate-800">
          ${
            movimientos.length > 0
              ? movimientos.map(movimientoRow).join('')
              : `<div class="p-4">${emptyState(
                  'Sin movimientos',
                  'Aún no has registrado movimientos en esta categoría.',
                  'receipt_long',
                )}</div>`
          }
        </div>
      </div>
    </section>`

    view.querySelector('#cat-back')?.addEventListener('click', () => navigate('categorias'))
    view.querySelector('#cat-edit-btn')?.addEventListener('click', () => {
      void openCategoriaSwalModal(cat)
    })
    view.querySelector('#cat-add-mov')?.addEventListener('click', () => {
      void openMovimientoModal(undefined, cat.id).catch((err) => {
        toast(err instanceof Error ? err.message : 'Error al abrir formulario', 'error')
      })
    })

    view.querySelectorAll<HTMLElement>('[data-mov-nav]').forEach((row) => {
      row.addEventListener('click', () => {
        const movId = Number(row.dataset.movNav)
        if (movId > 0) navigate(`movimientos/${movId}`)
      })
    })
  } catch {
    if (token !== detailToken || view.dataset.route !== 'categoria-detail') return
    showToast('Categoría no encontrada', 'error')
    navigate('categorias', true)
  }
}
