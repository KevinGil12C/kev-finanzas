import { MaterialIcon } from '../components/MaterialIcon'
import { navigate } from '../router'
import { api } from '../services/api'
import { loadCategorias, state } from '../state'
import type { Categoria } from '../types'
import { renderError, skeletonPanel, toast } from '../ui'
import { esc } from '../utils'
import { confirmAction, openCategoriaSwalModal, showToast } from '../utils/alerts'

function rowHtml(categoria: Categoria): string {
  return `<div class="flex min-w-0 items-center gap-2 py-2.5">
    <button
      type="button"
      data-open="${categoria.id}"
      class="flex min-w-0 flex-1 items-center gap-2.5 overflow-hidden rounded-xl p-1 -m-1 text-left transition hover:bg-slate-50 dark:hover:bg-slate-800/60"
    >
      <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-white shadow-sm" style="background-color: ${esc(
        categoria.color,
      )}">${MaterialIcon(categoria.icono, 'text-[18px]')}</span>
      <div class="min-w-0 flex-1 overflow-hidden">
        <p class="truncate text-sm font-medium">${esc(categoria.nombre)}</p>
        <div class="mt-0.5 flex flex-wrap items-center gap-1">
          <span class="text-[11px] text-slate-500 dark:text-slate-400">${categoria.movimientos} mov.</span>
          ${categoria.es_gasto_hormiga ? '<span class="badge-teal">Hormiga</span>' : ''}
          ${
            categoria.presupuesto_mensual
              ? `<span class="badge-muted num">Tope ${categoria.presupuesto_mensual.toFixed(0)}</span>`
              : ''
          }
          ${categoria.activa ? '' : '<span class="badge-muted">Inactiva</span>'}
        </div>
      </div>
    </button>
    <div class="flex shrink-0 items-center gap-1">
      <button
        type="button"
        data-toggle="${categoria.id}"
        class="switch ${categoria.activa ? 'on' : ''}"
        aria-label="${categoria.activa ? 'Desactivar' : 'Activar'} ${esc(categoria.nombre)}"
        aria-pressed="${categoria.activa}"
      ><span></span></button>
      <button type="button" data-edit="${categoria.id}" class="icon-btn h-8 w-8" aria-label="Editar categoría">${MaterialIcon(
        'edit',
        'text-[18px]',
      )}</button>
      ${
        state.usuario?.puede_eliminar_categorias
          ? `<button type="button" data-del="${categoria.id}" class="icon-btn h-8 w-8 hover:text-rose-600 dark:hover:text-rose-400" aria-label="Eliminar categoría">${MaterialIcon(
              'delete',
              'text-[18px]',
            )}</button>`
          : ''
      }
    </div>
  </div>`
}

function sectionHtml(title: string, categorias: Categoria[]): string {
  return `<section class="card min-w-0 overflow-hidden p-4">
    <div class="flex items-center justify-between gap-3">
      <h2 class="text-sm font-semibold">${title}</h2>
      <span class="text-[11px] text-slate-400">${categorias.length}</span>
    </div>
    <div class="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
      ${
        categorias.length > 0
          ? categorias.map(rowHtml).join('')
          : '<p class="py-6 text-center text-xs text-slate-400">Sin categorías</p>'
      }
    </div>
  </section>`
}

function categoriasHtml(categorias: Categoria[]): string {
  return `<section class="space-y-4">
    <div class="flex items-end justify-between gap-3">
      <div>
        <p class="label">Configuración</p>
        <h1 class="mt-1 text-2xl font-semibold tracking-tight">Categorías</h1>
      </div>
      <button type="button" id="new-cat" class="btn-primary shrink-0">${MaterialIcon(
        'add',
        'text-[18px]',
      )} Nueva</button>
    </div>
    <p class="text-xs text-slate-500 dark:text-slate-400">
      Toca una categoría para ver su detalle y movimientos, o edita su icono, color y marca de gasto hormiga.
    </p>
    <div id="cat-content" class="grid gap-4 lg:grid-cols-2">
      ${sectionHtml('Ingresos', categorias.filter((categoria) => categoria.tipo === 'ingreso'))}
      ${sectionHtml('Egresos', categorias.filter((categoria) => categoria.tipo === 'egreso'))}
    </div>
  </section>`
}

async function confirmDelete(categoria: Categoria): Promise<void> {
  const confirmed = await confirmAction({
    title: '¿Eliminar categoría?',
    text:
      categoria.movimientos > 0
        ? `Tiene ${categoria.movimientos} movimiento(s) que quedarán sin categoría.`
        : 'Esta acción no se puede deshacer.',
    confirmText: 'Eliminar',
    danger: true,
  })

  if (!confirmed) return

  try {
    await api.categorias.remove(categoria.id)
    showToast('Categoría eliminada')
    window.dispatchEvent(new Event('kf:data-changed'))
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'No se pudo eliminar la categoría.', 'error')
  }
}

function bindCategorias(view: HTMLElement, categorias: Categoria[]): void {
  view.querySelector('#new-cat')?.addEventListener('click', () => {
    void openCategoriaSwalModal()
  })

  view.querySelector('#cat-content')?.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>(
      '[data-open],[data-toggle],[data-edit],[data-del]',
    )
    if (!target) return

    const id = Number(
      target.dataset.open || target.dataset.toggle || target.dataset.edit || target.dataset.del,
    )
    const categoria = categorias.find((item) => item.id === id)
    if (!categoria) return

    if (target.dataset.open) {
      navigate(`categorias/${categoria.id}`)
      return
    }

    if (target.dataset.edit) {
      void openCategoriaSwalModal(categoria)
      return
    }

    if (target.dataset.del) {
      void confirmDelete(categoria)
      return
    }

    if (target.dataset.toggle) {
      const button = target as HTMLButtonElement
      const next = !categoria.activa
      button.disabled = true
      void api.categorias
        .update(categoria.id, { activa: next })
        .then(() => {
          showToast(next ? 'Categoría activada' : 'Categoría desactivada')
          window.dispatchEvent(new Event('kf:data-changed'))
        })
        .catch((error) => {
          toast(error instanceof Error ? error.message : 'No se pudo actualizar.', 'error')
          button.disabled = false
        })
    }
  })
}

let catToken = 0

export async function renderCategorias(view: HTMLElement): Promise<void> {
  const token = ++catToken
  view.dataset.route = 'categorias'
  view.innerHTML = `<div class="grid gap-4 lg:grid-cols-2">${skeletonPanel('h-72')}${skeletonPanel('h-72')}</div>`

  try {
    const categorias = await loadCategorias(true)
    if (token !== catToken || view.dataset.route !== 'categorias') return
    view.innerHTML = categoriasHtml(categorias)
    bindCategorias(view, categorias)
  } catch (error) {
    if (token !== catToken || view.dataset.route !== 'categorias') return
    renderError(view, error instanceof Error ? error.message : 'No se pudieron cargar las categorías.')
  }
}
