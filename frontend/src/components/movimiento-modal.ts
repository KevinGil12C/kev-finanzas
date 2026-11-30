import { api } from '../services/api'
import { loadCategorias } from '../state'
import type { MedioPago, Movimiento, MovimientoPayload, Quincena, Tipo } from '../types'
import { MEDIOS, QUINCENAS } from '../types'
import {
  esc,
  lastPeriods,
  parseAmount,
  periodoActual,
  periodoFromDate,
  quincenaFromDate,
  round2,
  todayISO,
} from '../utils'
import { must, openOverlay, spinner, toast } from '../ui'
import { MaterialIcon } from './MaterialIcon'

let opening = false

export async function openMovimientoModal(mov?: Movimiento, defaultCategoriaId?: number | null): Promise<void> {
  if (opening) return
  opening = true
  const categorias = await loadCategorias().finally(() => {
    opening = false
  })

  let tipo: Tipo = mov?.tipo ?? 'egreso'
  let categoriaId: number | null = mov?.categoria_id ?? defaultCategoriaId ?? null
  if (categoriaId !== null) {
    const found = categorias.find((c) => c.id === categoriaId)
    if (!found) {
      categoriaId = null
    } else if (!mov) {
      tipo = found.tipo
    }
  }

  const fecha = mov?.fecha ?? todayISO()
  const periodo = mov?.periodo ?? (periodoFromDate(fecha) || periodoActual())
  const quincena = mov?.quincena ?? quincenaFromDate(fecha)
  const medio = mov?.medio_pago ?? MEDIOS[1]
  const nota = mov?.nota ?? ''

  const suggestedPeriods = Array.from(
    new Set([periodo, periodoActual(), ...lastPeriods(12)].filter(Boolean)),
  )

  const panel = `
    <div class="flex max-h-[92vh] w-full max-w-lg flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl dark:bg-slate-900 sm:rounded-3xl">
      <div class="flex items-center justify-between gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
        <div>
          <p class="label">${mov ? 'Editar movimiento' : 'Captura rápida'}</p>
          <h2 class="mt-0.5 text-base font-semibold tracking-tight">${mov ? 'Actualiza los datos' : 'Nuevo movimiento'}</h2>
        </div>
        <button type="button" data-close class="icon-btn" aria-label="Cerrar">${MaterialIcon(
          'close',
          'text-[20px]',
        )}</button>
      </div>

      <form id="mov-form" novalidate class="flex-1 space-y-4 overflow-y-auto px-4 py-4">
        <div class="seg" role="group" aria-label="Tipo de movimiento">
          <button type="button" data-tipo="ingreso" class="seg-btn">Ingreso</button>
          <button type="button" data-tipo="egreso" class="seg-btn">Egreso</button>
        </div>

        <div>
          <label for="mov-monto" class="label">Monto</label>
          <div class="relative mt-1.5">
            <span class="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-lg text-slate-400">$</span>
            <input
              id="mov-monto"
              name="monto"
              type="text"
              inputmode="decimal"
              autocomplete="off"
              placeholder="0.00"
              class="input h-14 pl-8 text-2xl font-semibold num"
              value="${mov ? esc(mov.monto.toFixed(2)) : ''}"
            />
          </div>
        </div>

        <div class="grid grid-cols-2 gap-3">
          <div>
            <label for="mov-fecha" class="label">Fecha</label>
            <input id="mov-fecha" type="date" class="input mt-1.5" value="${esc(fecha)}" />
          </div>
          <div>
            <label for="mov-quincena" class="label">Quincena</label>
            <select id="mov-quincena" class="input mt-1.5">
              ${QUINCENAS.map(
                (item) => `<option value="${item}" ${item === quincena ? 'selected' : ''}>${item}</option>`,
              ).join('')}
            </select>
          </div>
        </div>

        <div>
          <label for="mov-periodo" class="label">Periodo</label>
          <input
            id="mov-periodo"
            class="input mt-1.5"
            list="mov-periodos"
            maxlength="20"
            autocomplete="off"
            value="${esc(periodo)}"
          />
          <datalist id="mov-periodos">
            ${suggestedPeriods.map((item) => `<option value="${esc(item)}"></option>`).join('')}
          </datalist>
          <p class="mt-1 text-[10px] text-slate-400">Se calcula con la fecha, puedes ajustarlo manualmente.</p>
        </div>

        <div>
          <div class="flex items-center justify-between gap-2">
            <span class="label">Categoría</span>
            <span class="text-[10px] text-slate-400">Toca para elegir</span>
          </div>
          <div id="mov-chips" class="mt-2 flex flex-wrap gap-2"></div>
        </div>

        <div>
          <label for="mov-medio" class="label">Medio de pago</label>
          <select id="mov-medio" class="input mt-1.5">
            ${MEDIOS.map(
              (item) => `<option value="${esc(item)}" ${item === medio ? 'selected' : ''}>${esc(item)}</option>`,
            ).join('')}
          </select>
        </div>

        <div>
          <label for="mov-nota" class="label">Nota breve</label>
          <input
            id="mov-nota"
            type="text"
            maxlength="255"
            autocomplete="off"
            placeholder="Opcional"
            class="input mt-1.5"
            value="${esc(nota)}"
          />
        </div>

        <p id="mov-error" class="hidden rounded-lg bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700 dark:bg-rose-950/50 dark:text-rose-300"></p>

        <div class="flex gap-2 pt-1">
          <button type="button" data-close class="btn-ghost flex-1">Cancelar</button>
          <button type="submit" id="mov-submit" class="btn-primary flex-1">Guardar</button>
        </div>
      </form>
    </div>`

  const { overlay, close } = openOverlay(panel)

  const form = must<HTMLFormElement>(overlay, '#mov-form')
  const montoEl = must<HTMLInputElement>(overlay, '#mov-monto')
  const fechaEl = must<HTMLInputElement>(overlay, '#mov-fecha')
  const periodoEl = must<HTMLInputElement>(overlay, '#mov-periodo')
  const quincenaEl = must<HTMLSelectElement>(overlay, '#mov-quincena')
  const medioEl = must<HTMLSelectElement>(overlay, '#mov-medio')
  const notaEl = must<HTMLInputElement>(overlay, '#mov-nota')
  const chipsEl = must<HTMLElement>(overlay, '#mov-chips')
  const errorEl = must<HTMLElement>(overlay, '#mov-error')
  const submitBtn = must<HTMLButtonElement>(overlay, '#mov-submit')
  const tipoButtons = overlay.querySelectorAll<HTMLButtonElement>('[data-tipo]')

  function showError(message: string): void {
    errorEl.textContent = message
    errorEl.classList.remove('hidden')
  }

  function updateTipo(): void {
    tipoButtons.forEach((button) => {
      button.classList.toggle('is-active', button.dataset.tipo === tipo)
    })
  }

  function renderChips(): void {
    const visible = categorias.filter(
      (categoria) => categoria.tipo === tipo && (categoria.activa || categoria.id === categoriaId),
    )

    const chips = [
      `<button type="button" data-cat="" class="chip ${categoriaId === null ? 'chip-active' : ''}">Sin categoría</button>`,
      ...visible.map((categoria) => {
        const active = categoriaId === categoria.id
        return `<button type="button" data-cat="${categoria.id}" class="chip ${active ? 'chip-active' : ''}">
          <span class="flex h-4 w-4 items-center justify-center rounded-full text-white" style="background-color: ${esc(
            categoria.color,
          )}">${MaterialIcon(categoria.icono, 'text-[11px]')}</span>
          <span>${esc(categoria.nombre)}</span>
        </button>`
      }),
    ]

    if (visible.length === 0) {
      chips.push(
        '<span class="self-center text-xs text-slate-400">No hay categorías activas de este tipo.</span>',
      )
    }

    chipsEl.innerHTML = chips.join('')
  }

  tipoButtons.forEach((button) => {
    button.addEventListener('click', () => {
      const next = button.dataset.tipo as Tipo
      if (next === tipo) return
      tipo = next
      if (categoriaId !== null) {
        const categoria = categorias.find((item) => item.id === categoriaId)
        if (!categoria || categoria.tipo !== tipo) categoriaId = null
      }
      updateTipo()
      renderChips()
    })
  })

  chipsEl.addEventListener('click', (event) => {
    const button = (event.target as HTMLElement).closest<HTMLElement>('[data-cat]')
    if (!button) return
    const raw = button.dataset.cat ?? ''
    const parsed = Number(raw)
    categoriaId = raw !== '' && Number.isFinite(parsed) && parsed > 0 ? parsed : null
    renderChips()
  })

  fechaEl.addEventListener('change', () => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaEl.value)) return
    periodoEl.value = periodoFromDate(fechaEl.value)
    quincenaEl.value = quincenaFromDate(fechaEl.value)
  })

  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    errorEl.classList.add('hidden')

    const amount = parseAmount(montoEl.value)
    if (amount === null || amount <= 0) {
      showError('Ingresa un monto mayor a 0.')
      montoEl.focus()
      return
    }

    if (!/^\d{4}-\d{2}-\d{2}$/.test(fechaEl.value)) {
      showError('Selecciona una fecha válida.')
      return
    }

    const periodoValue = periodoEl.value.trim() || periodoFromDate(fechaEl.value)
    if (!periodoValue) {
      showError('Indica un periodo válido.')
      return
    }

    const payload: MovimientoPayload = {
      tipo,
      monto: round2(amount),
      fecha: fechaEl.value,
      periodo: periodoValue,
      quincena: quincenaEl.value as Quincena,
      categoria_id: categoriaId,
      medio_pago: medioEl.value as MedioPago,
      nota: notaEl.value.trim() || null,
    }

    const original = submitBtn.innerHTML
    submitBtn.disabled = true
    submitBtn.innerHTML = `${spinner()} Guardando…`

    try {
      if (mov) {
        await api.movimientos.update(mov.id, payload)
      } else {
        await api.movimientos.create(payload)
      }
      close()
      toast(mov ? 'Movimiento actualizado' : 'Movimiento registrado')
      window.dispatchEvent(new Event('kf:data-changed'))
    } catch (error) {
      showError(error instanceof Error ? error.message : 'No se pudo guardar el movimiento.')
      submitBtn.disabled = false
      submitBtn.innerHTML = original
    }
  })

  updateTipo()
  renderChips()
}
