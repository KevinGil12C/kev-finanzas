import Swal from 'sweetalert2'
import { MATERIAL_ICON_CATALOG, MaterialIcon } from '../components/MaterialIcon'
import { api } from '../services/api'
import type { Categoria, CategoriaPayload, Tipo } from '../types'
import { esc } from '../utils'

export const CURATED_COLORS = [
  '#0F766E',
  '#059669',
  '#16A34A',
  '#0284C7',
  '#2563EB',
  '#4F46E5',
  '#7C3AED',
  '#DB2777',
  '#DC2626',
  '#EA580C',
  '#D97706',
  '#334155',
] as const

export function showToast(
  title: string,
  icon: 'success' | 'error' | 'info' | 'warning' = 'success',
): void {
  void Swal.fire({
    toast: true,
    position: 'top-end',
    icon,
    title,
    showConfirmButton: false,
    timer: 2800,
    timerProgressBar: true,
    customClass: {
      popup: 'kf-swal-toast',
    },
  })
}

export async function confirmAction(options: {
  title: string
  text?: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
  icon?: 'warning' | 'question' | 'info'
}): Promise<boolean> {
  const result = await Swal.fire({
    title: options.title,
    text: options.text,
    icon: options.icon ?? 'warning',
    showCancelButton: true,
    confirmButtonText: options.confirmText ?? 'Confirmar',
    cancelButtonText: options.cancelText ?? 'Cancelar',
    reverseButtons: true,
    focusCancel: true,
    buttonsStyling: true,
    customClass: {
      popup: 'kf-swal-popup',
      title: 'kf-swal-title',
      htmlContainer: 'kf-swal-html',
      confirmButton: options.danger ? 'kf-swal-confirm-danger' : 'kf-swal-confirm',
      cancelButton: 'kf-swal-cancel',
    },
  })

  return result.isConfirmed
}

export async function openCategoriaSwalModal(
  categoria?: Categoria,
): Promise<Categoria | null> {
  let tipo: Tipo = categoria?.tipo ?? 'egreso'
  let icono = categoria?.icono ?? 'category'
  let color = categoria?.color ?? '#0F766E'
  let hormiga = categoria?.es_gasto_hormiga ?? false
  let activa = categoria?.activa ?? true
  let search = ''

  const renderIconGrid = (container: HTMLElement): void => {
    const q = search.trim().toLowerCase()
    const items = MATERIAL_ICON_CATALOG.filter(
      (item) =>
        !q ||
        item.label.toLowerCase().includes(q) ||
        item.name.toLowerCase().includes(q),
    )

    if (items.length === 0) {
      container.innerHTML =
        '<p class="col-span-6 py-4 text-center text-xs text-slate-400">Sin iconos que coincidan</p>'
      return
    }

    container.innerHTML = items
      .map((item) => {
        const selected = item.name === icono
        return `<button
          type="button"
          data-icon-pick="${item.name}"
          title="${esc(item.label)}"
          class="flex h-10 items-center justify-center rounded-xl border transition ${
            selected
              ? 'border-[var(--accent-color)] bg-teal-50 text-slate-900 ring-2 ring-teal-500/20 dark:bg-teal-950/60 dark:text-white'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700'
          }"
        >${MaterialIcon(item.name, 'text-[20px]')}</button>`
      })
      .join('')
  }

  const result = await Swal.fire<CategoriaPayload>({
    title: categoria ? 'Editar categoría' : 'Nueva categoría',
    width: 'min(32rem, calc(100vw - 1.5rem))',
    showCancelButton: true,
    confirmButtonText: categoria ? 'Guardar cambios' : 'Crear categoría',
    cancelButtonText: 'Cancelar',
    reverseButtons: true,
    focusConfirm: false,
    customClass: {
      popup: 'kf-swal-popup',
      title: 'kf-swal-title',
      htmlContainer: 'kf-swal-html',
      confirmButton: 'kf-swal-confirm',
      cancelButton: 'kf-swal-cancel',
    },
    html: `<div class="space-y-4">
      <div class="flex items-center justify-between rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 dark:border-slate-800 dark:bg-slate-800/60">
        <div class="flex items-center gap-2.5 min-w-0">
          <span id="swal-cat-badge" class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm" style="background-color: ${esc(
            color,
          )}">${MaterialIcon(icono, 'text-[20px]')}</span>
          <div class="min-w-0">
            <p id="swal-cat-preview-name" class="truncate text-sm font-semibold text-slate-900 dark:text-white">${esc(
              categoria?.nombre || 'Vista previa',
            )}</p>
            <p id="swal-cat-preview-tipo" class="text-[11px] text-slate-500 dark:text-slate-400">${
              tipo === 'ingreso' ? 'Ingreso' : 'Egreso'
            }${hormiga && tipo === 'egreso' ? ' · Gasto hormiga' : ''}</p>
          </div>
        </div>
      </div>

      <div>
        <span class="label mb-1.5 block">Tipo</span>
        <div class="seg">
          <button type="button" data-swal-tipo="ingreso" class="seg-btn ${
            tipo === 'ingreso' ? 'is-active' : ''
          }">Ingreso</button>
          <button type="button" data-swal-tipo="egreso" class="seg-btn ${
            tipo === 'egreso' ? 'is-active' : ''
          }">Egreso</button>
        </div>
      </div>

      <label class="block">
        <span class="label mb-1.5 block">Nombre</span>
        <input id="swal-cat-nombre" class="input" type="text" maxlength="100" placeholder="Ej. Café y snacks" value="${esc(
          categoria?.nombre ?? '',
        )}" />
      </label>

      <div>
        <div class="mb-1.5 flex items-center justify-between gap-2">
          <span class="label">Icono</span>
          <input id="swal-icon-search" type="search" placeholder="Buscar icono..." class="w-32 rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-xs text-slate-700 outline-none focus:border-[var(--accent-color)] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 sm:w-40" />
        </div>
        <div id="swal-icon-grid" class="grid max-h-40 grid-cols-5 gap-1.5 overflow-y-auto rounded-xl border border-slate-200 p-2 dark:border-slate-800 sm:grid-cols-6"></div>
      </div>

      <div>
        <span class="label mb-1.5 block">Color</span>
        <div class="flex flex-wrap items-center gap-2">
          ${CURATED_COLORS.map(
            (swatch) => `<button
              type="button"
              data-color-pick="${swatch}"
              class="h-7 w-7 rounded-full border-2 transition ${
                color.toUpperCase() === swatch
                  ? 'scale-110 border-slate-900 dark:border-white'
                  : 'border-transparent hover:scale-105'
              }"
              style="background-color: ${swatch}"
              aria-label="Color ${swatch}"
            ></button>`,
          ).join('')}
          <label class="inline-flex cursor-pointer items-center gap-1 rounded-full border border-slate-200 px-2 py-1 text-[11px] font-medium dark:border-slate-700" title="Color personalizado">
            <input id="swal-color-custom" type="color" value="${esc(
              color,
            )}" class="h-4 w-4 cursor-pointer border-0 bg-transparent p-0" />
            <span>Libre</span>
          </label>
        </div>
      </div>

      <div id="swal-hormiga-row" class="space-y-3 ${tipo === 'ingreso' ? 'hidden' : ''}">
        <label class="block">
          <span class="label mb-1.5 block">Presupuesto mensual (opcional)</span>
          <input id="swal-cat-presupuesto" class="input num" type="number" min="0" step="0.01" placeholder="Sin límite" value="${
            categoria?.presupuesto_mensual ? esc(String(categoria.presupuesto_mensual)) : ''
          }" />
        </label>

        <div class="flex items-center justify-between rounded-xl border border-slate-200 px-3 py-2.5 dark:border-slate-800">
          <div>
            <p class="text-sm font-medium text-slate-900 dark:text-white">Cuenta como Gasto Hormiga</p>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">Se suma en el indicador de gastos hormiga.</p>
          </div>
          <button type="button" id="swal-hormiga-switch" class="switch ${hormiga ? 'on' : ''}" aria-pressed="${hormiga}">
            <span></span>
          </button>
        </div>
      </div>
    </div>`,
    didOpen: (popup) => {
      const nameInput = popup.querySelector<HTMLInputElement>('#swal-cat-nombre')!
      const badge = popup.querySelector<HTMLElement>('#swal-cat-badge')!
      const previewName = popup.querySelector<HTMLElement>('#swal-cat-preview-name')!
      const previewTipo = popup.querySelector<HTMLElement>('#swal-cat-preview-tipo')!
      const iconGrid = popup.querySelector<HTMLElement>('#swal-icon-grid')!
      const iconSearch = popup.querySelector<HTMLInputElement>('#swal-icon-search')!
      const hormigaRow = popup.querySelector<HTMLElement>('#swal-hormiga-row')!
      const hormigaSwitch = popup.querySelector<HTMLButtonElement>('#swal-hormiga-switch')!
      const customColor = popup.querySelector<HTMLInputElement>('#swal-color-custom')!

      const syncPreview = (): void => {
        badge.style.backgroundColor = color
        badge.innerHTML = MaterialIcon(icono, 'text-[20px]')
        previewName.textContent = nameInput.value.trim() || 'Vista previa'
        previewTipo.textContent = `${tipo === 'ingreso' ? 'Ingreso' : 'Egreso'}${
          hormiga && tipo === 'egreso' ? ' · Gasto hormiga' : ''
        }`
        hormigaRow.classList.toggle('hidden', tipo === 'ingreso')
      }

      renderIconGrid(iconGrid)
      nameInput.focus()

      nameInput.addEventListener('input', syncPreview)

      popup.querySelectorAll<HTMLButtonElement>('[data-swal-tipo]').forEach((btn) => {
        btn.addEventListener('click', () => {
          tipo = btn.dataset.swalTipo as Tipo
          if (tipo === 'ingreso') {
            hormiga = false
            hormigaSwitch.classList.remove('on')
          }
          popup.querySelectorAll<HTMLButtonElement>('[data-swal-tipo]').forEach((b) => {
            b.classList.toggle('is-active', b.dataset.swalTipo === tipo)
          })
          syncPreview()
        })
      })

      iconSearch.addEventListener('input', () => {
        search = iconSearch.value
        renderIconGrid(iconGrid)
      })

      iconGrid.addEventListener('click', (e) => {
        const btn = (e.target as HTMLElement).closest<HTMLButtonElement>('[data-icon-pick]')
        if (!btn) return
        icono = btn.dataset.iconPick || 'category'
        renderIconGrid(iconGrid)
        syncPreview()
      })

      popup.querySelectorAll<HTMLButtonElement>('[data-color-pick]').forEach((btn) => {
        btn.addEventListener('click', () => {
          color = btn.dataset.colorPick || '#0F766E'
          customColor.value = color
          popup.querySelectorAll<HTMLButtonElement>('[data-color-pick]').forEach((b) => {
            const active = b.dataset.colorPick === color
            b.classList.toggle('scale-110', active)
            b.classList.toggle('border-slate-900', active)
            b.classList.toggle('dark:border-white', active)
            b.classList.toggle('border-transparent', !active)
          })
          syncPreview()
        })
      })

      customColor.addEventListener('input', () => {
        color = customColor.value
        popup.querySelectorAll<HTMLButtonElement>('[data-color-pick]').forEach((b) => {
          b.classList.remove('scale-110', 'border-slate-900', 'dark:border-white')
          b.classList.add('border-transparent')
        })
        syncPreview()
      })

      hormigaSwitch.addEventListener('click', () => {
        hormiga = !hormiga
        hormigaSwitch.classList.toggle('on', hormiga)
        hormigaSwitch.setAttribute('aria-pressed', String(hormiga))
        syncPreview()
      })
    },
    preConfirm: () => {
      const popup = Swal.getPopup()
      const nombre = popup?.querySelector<HTMLInputElement>('#swal-cat-nombre')?.value.trim() ?? ''
      if (!nombre) {
        Swal.showValidationMessage('Escribe un nombre para la categoría.')
        return false
      }
      const presRaw = popup?.querySelector<HTMLInputElement>('#swal-cat-presupuesto')?.value.trim() ?? ''
      const presNum = presRaw ? Number(presRaw) : null
      return {
        nombre,
        tipo,
        icono,
        color,
        es_gasto_hormiga: tipo === 'egreso' ? hormiga : false,
        presupuesto_mensual: tipo === 'egreso' && presNum && presNum > 0 ? presNum : null,
        activa,
      }
    },
  })

  if (!result.isConfirmed || !result.value) return null

  try {
    const response = categoria
      ? await api.categorias.update(categoria.id, result.value)
      : await api.categorias.create(result.value)

    showToast(categoria ? 'Categoría actualizada' : 'Categoría creada')
    window.dispatchEvent(new Event('kf:data-changed'))
    return response.categoria
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'No se pudo guardar la categoría.', 'error')
    return null
  }
}
