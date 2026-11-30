import { MaterialIcon } from '../components/MaterialIcon'
import { navigate } from '../router'
import { api } from '../services/api'
import { loadCategorias } from '../state'
import type { MedioPago, Movimiento, MovimientoPayload, Quincena, Tipo } from '../types'
import { MEDIOS, QUINCENAS } from '../types'
import { skeletonPanel, spinner } from '../ui'
import {
  esc,
  lastPeriods,
  parseAmount,
  periodoActual,
  periodoFromDate,
  quincenaFromDate,
  round2,
} from '../utils'
import { confirmAction, showToast } from '../utils/alerts'

let movDetailToken = 0

export async function renderMovimientoDetail(view: HTMLElement, id: number): Promise<void> {
  const token = ++movDetailToken
  view.dataset.route = 'movimiento-detail'
  view.innerHTML = `<div class="space-y-4">${skeletonPanel('h-96')}</div>`

  try {
    const [movRes, categorias] = await Promise.all([api.movimientos.get(id), loadCategorias()])
    if (token !== movDetailToken || view.dataset.route !== 'movimiento-detail') return

    const mov: Movimiento = movRes.movimiento
    let tipo: Tipo = mov.tipo
    let categoriaId: number | null = mov.categoria_id

    const suggestedPeriods = Array.from(
      new Set([mov.periodo, periodoActual(), ...lastPeriods(12)].filter(Boolean)),
    )

    view.innerHTML = `<section class="mx-auto max-w-xl space-y-4">
      <div class="flex items-center justify-between gap-3">
        <button type="button" id="mov-back" class="btn-ghost px-3 py-2 text-xs">
          ${MaterialIcon('arrow_back', 'text-[16px]')} Movimientos
        </button>
        <button type="button" id="mov-delete-btn" class="btn-ghost px-3 py-2 text-xs text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40">
          ${MaterialIcon('delete', 'text-[16px]')} Eliminar
        </button>
      </div>

      <div class="card p-5 sm:p-6">
        <p class="label">Movimiento #${mov.id}</p>
        <h1 class="mt-1 text-xl font-semibold tracking-tight">Detalle y edición</h1>

        <form id="mov-detail-form" novalidate class="mt-5 space-y-4">
          <div class="seg" role="group" aria-label="Tipo de movimiento">
            <button type="button" data-tipo="ingreso" class="seg-btn ${
              tipo === 'ingreso' ? 'is-active' : ''
            }">Ingreso</button>
            <button type="button" data-tipo="egreso" class="seg-btn ${
              tipo === 'egreso' ? 'is-active' : ''
            }">Egreso</button>
          </div>

          <div>
            <label for="md-monto" class="label">Monto</label>
            <div class="relative mt-1.5">
              <span class="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-lg text-slate-400">$</span>
              <input id="md-monto" type="text" inputmode="decimal" class="input h-14 pl-8 text-2xl font-semibold num" value="${esc(
                mov.monto.toFixed(2),
              )}" />
            </div>
          </div>

          <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div class="min-w-0">
              <label for="md-fecha" class="label">Fecha</label>
              <input id="md-fecha" type="date" class="input mt-1.5 min-w-0" value="${esc(mov.fecha)}" />
            </div>
            <div class="min-w-0">
              <label for="md-quincena" class="label">Quincena</label>
              <select id="md-quincena" class="input mt-1.5 min-w-0">
                ${QUINCENAS.map(
                  (q) => `<option value="${q}" ${q === mov.quincena ? 'selected' : ''}>${q}</option>`,
                ).join('')}
              </select>
            </div>
          </div>

          <div>
            <label for="md-periodo" class="label">Periodo</label>
            <input id="md-periodo" class="input mt-1.5" list="md-periodos" maxlength="20" value="${esc(
              mov.periodo,
            )}" />
            <datalist id="md-periodos">
              ${suggestedPeriods.map((p) => `<option value="${esc(p)}"></option>`).join('')}
            </datalist>
          </div>

          <div>
            <span class="label">Categoría</span>
            <div id="md-chips" class="mt-2 flex flex-wrap gap-2"></div>
          </div>

          <div>
            <label for="md-medio" class="label">Medio de pago</label>
            <select id="md-medio" class="input mt-1.5">
              ${MEDIOS.map(
                (m) => `<option value="${esc(m)}" ${m === mov.medio_pago ? 'selected' : ''}>${esc(m)}</option>`,
              ).join('')}
            </select>
          </div>

          <div>
            <label for="md-nota" class="label">Nota</label>
            <input id="md-nota" type="text" maxlength="255" class="input mt-1.5" placeholder="Opcional" value="${esc(
              mov.nota ?? '',
            )}" />
          </div>

          <p id="md-error" class="hidden rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"></p>

          <button type="submit" id="md-save" class="btn-primary w-full py-3">Guardar cambios</button>
        </form>
      </div>

      <div class="card space-y-3 p-5 sm:p-6">
        <div class="flex items-center justify-between gap-2">
          <div>
            <p class="label">Comprobante / Ticket</p>
            <p class="mt-0.5 text-xs text-slate-500 dark:text-slate-400">JPG, PNG o WebP · máx. 3 MB</p>
          </div>
          ${
            mov.comprobante_url
              ? `<button type="button" id="md-receipt-del" class="btn-ghost px-2.5 py-1.5 text-xs text-rose-600 dark:text-rose-400">
                  ${MaterialIcon('delete', 'text-[15px]')} Quitar
                </button>`
              : ''
          }
        </div>
        ${
          mov.comprobante_url
            ? `<a href="${esc(mov.comprobante_url)}" target="_blank" rel="noopener" class="block overflow-hidden rounded-xl border border-slate-200 dark:border-slate-800">
                <img src="${esc(mov.comprobante_url)}" alt="Comprobante" class="max-h-72 w-full object-contain bg-slate-50 dark:bg-slate-950" />
              </a>`
            : ''
        }
        <label class="btn-ghost w-full cursor-pointer py-2.5 text-xs">
          ${MaterialIcon('upload', 'text-[16px]')}
          <span>${mov.comprobante_url ? 'Reemplazar comprobante' : 'Subir foto del ticket'}</span>
          <input id="md-receipt-file" type="file" accept="image/jpeg,image/png,image/webp" class="hidden" />
        </label>
      </div>
    </section>`

    const chipsEl = view.querySelector<HTMLElement>('#md-chips')!
    const fechaEl = view.querySelector<HTMLInputElement>('#md-fecha')!
    const periodoEl = view.querySelector<HTMLInputElement>('#md-periodo')!
    const quincenaEl = view.querySelector<HTMLSelectElement>('#md-quincena')!
    const montoEl = view.querySelector<HTMLInputElement>('#md-monto')!
    const medioEl = view.querySelector<HTMLSelectElement>('#md-medio')!
    const notaEl = view.querySelector<HTMLInputElement>('#md-nota')!
    const errorEl = view.querySelector<HTMLElement>('#md-error')!
    const saveBtn = view.querySelector<HTMLButtonElement>('#md-save')!

    const renderChips = (): void => {
      const visible = categorias.filter(
        (c) => c.tipo === tipo && (c.activa || c.id === categoriaId),
      )
      chipsEl.innerHTML = [
        `<button type="button" data-cat="" class="chip ${categoriaId === null ? 'chip-active' : ''}">Sin categoría</button>`,
        ...visible.map((c) => {
          const active = categoriaId === c.id
          return `<button type="button" data-cat="${c.id}" class="chip ${active ? 'chip-active' : ''}">
            <span class="flex h-4 w-4 items-center justify-center rounded-full text-white" style="background-color: ${esc(
              c.color,
            )}">${MaterialIcon(c.icono, 'text-[11px]')}</span>
            <span>${esc(c.nombre)}</span>
          </button>`
        }),
      ].join('')
    }

    renderChips()

    view.querySelector('#mov-back')?.addEventListener('click', () => navigate('movimientos'))

    view.querySelector('#mov-delete-btn')?.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: '¿Eliminar movimiento?',
        text: 'Esta acción no se puede deshacer.',
        confirmText: 'Eliminar',
        danger: true,
      })
      if (!ok) return
      try {
        await api.movimientos.remove(mov.id)
        showToast('Movimiento eliminado')
        navigate('movimientos', true)
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No se pudo eliminar', 'error')
      }
    })

    view.querySelectorAll<HTMLButtonElement>('[data-tipo]').forEach((btn) => {
      btn.addEventListener('click', () => {
        tipo = btn.dataset.tipo as Tipo
        if (categoriaId !== null) {
          const cat = categorias.find((c) => c.id === categoriaId)
          if (!cat || cat.tipo !== tipo) categoriaId = null
        }
        view.querySelectorAll<HTMLButtonElement>('[data-tipo]').forEach((b) => {
          b.classList.toggle('is-active', b.dataset.tipo === tipo)
        })
        renderChips()
      })
    })

    chipsEl.addEventListener('click', (e) => {
      const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-cat]')
      if (!btn) return
      const raw = btn.dataset.cat ?? ''
      categoriaId = raw ? Number(raw) : null
      renderChips()
    })

    fechaEl.addEventListener('change', () => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaEl.value)) return
      periodoEl.value = periodoFromDate(fechaEl.value)
      quincenaEl.value = quincenaFromDate(fechaEl.value)
    })

    view.querySelector('#mov-detail-form')?.addEventListener('submit', async (e) => {
      e.preventDefault()
      errorEl.classList.add('hidden')
      const amount = parseAmount(montoEl.value)
      if (amount === null || amount <= 0) {
        errorEl.textContent = 'Ingresa un monto mayor a 0.'
        errorEl.classList.remove('hidden')
        return
      }

      const payload: MovimientoPayload = {
        tipo,
        monto: round2(amount),
        fecha: fechaEl.value,
        periodo: periodoEl.value.trim() || periodoFromDate(fechaEl.value),
        quincena: quincenaEl.value as Quincena,
        categoria_id: categoriaId,
        medio_pago: medioEl.value as MedioPago,
        nota: notaEl.value.trim() || null,
      }

      const original = saveBtn.innerHTML
      saveBtn.disabled = true
      saveBtn.innerHTML = `${spinner()} Guardando…`

      try {
        await api.movimientos.update(mov.id, payload)
        showToast('Movimiento actualizado')
        navigate('movimientos')
      } catch (err) {
        errorEl.textContent = err instanceof Error ? err.message : 'Error al actualizar.'
        errorEl.classList.remove('hidden')
        saveBtn.disabled = false
        saveBtn.innerHTML = original
      }
    })

    view.querySelector('#md-receipt-file')?.addEventListener('change', async (e) => {
      const input = e.currentTarget as HTMLInputElement
      const file = input.files?.[0]
      input.value = ''
      if (!file) return
      if (file.size > 3 * 1024 * 1024) {
        showToast('El comprobante debe pesar máximo 3 MB.', 'error')
        return
      }
      try {
        await api.movimientos.uploadComprobante(mov.id, file)
        showToast('Comprobante guardado')
        void renderMovimientoDetail(view, mov.id)
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No se pudo subir el comprobante.', 'error')
      }
    })

    view.querySelector('#md-receipt-del')?.addEventListener('click', async () => {
      const ok = await confirmAction({
        title: '¿Quitar comprobante?',
        confirmText: 'Quitar',
        danger: true,
      })
      if (!ok) return
      try {
        await api.movimientos.deleteComprobante(mov.id)
        showToast('Comprobante eliminado')
        void renderMovimientoDetail(view, mov.id)
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No se pudo quitar.', 'error')
      }
    })
  } catch {
    if (token !== movDetailToken || view.dataset.route !== 'movimiento-detail') return
    showToast('Movimiento no encontrado', 'error')
    navigate('movimientos', true)
  }
}
