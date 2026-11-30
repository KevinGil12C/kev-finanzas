import Swal from 'sweetalert2'
import { MaterialIcon } from '../components/MaterialIcon'
import { api } from '../services/api'
import { loadCategorias } from '../state'
import type { MedioPago, MetaAhorro, Recurrente, Tipo, Transferencia } from '../types'
import { MEDIOS } from '../types'
import { emptyState, renderError, skeletonPanel } from '../ui'
import { clamp, esc, money, todayISO } from '../utils'
import { confirmAction, CURATED_COLORS, showToast } from '../utils/alerts'

let planToken = 0

const META_ICONS = [
  'savings',
  'flight',
  'home',
  'directions_car',
  'devices',
  'school',
  'medical_services',
  'celebration',
  'redeem',
  'trending_up',
] as const

function metaPaceHint(m: MetaAhorro): string {
  if (m.completada) return '¡Objetivo alcanzado!'
  const restante = Math.max(0, m.monto_objetivo - m.monto_actual)
  if (!m.fecha_limite) return `Te faltan ${money(restante)}`

  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const limit = new Date(`${m.fecha_limite}T00:00:00`)
  const diffDays = Math.ceil((limit.getTime() - today.getTime()) / (1000 * 60 * 60 * 24))
  if (diffDays <= 0) return `Vence ${m.fecha_limite} · Faltan ${money(restante)}`

  const quincenas = Math.max(1, Math.ceil(diffDays / 15))
  const porQuincena = restante / quincenas
  return `Faltan ${money(restante)} · ~${money(porQuincena)}/quincena (${diffDays} días)`
}

async function openMetaModal(meta?: MetaAhorro): Promise<boolean> {
  let icono = meta?.icono ?? 'savings'
  let color = meta?.color ?? CURATED_COLORS[0]

  const res = await Swal.fire<{
    nombre: string
    monto_objetivo: number
    monto_actual: number
    icono: string
    color: string
    fecha_limite: string | null
  }>({
    title: meta ? 'Editar meta de ahorro' : 'Nueva meta de ahorro',
    width: 'min(30rem, calc(100vw - 1.5rem))',
    html: `<div class="space-y-3.5 text-left">
      <label class="block">
        <span class="label mb-1 block">Nombre de la meta</span>
        <input id="m-nombre" class="input" type="text" maxlength="100" placeholder="Ej. Fondo de emergencia" value="${esc(
          meta?.nombre ?? '',
        )}" />
      </label>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label class="block">
          <span class="label mb-1 block">Monto objetivo ($)</span>
          <input id="m-objetivo" class="input num" type="number" min="1" step="0.01" placeholder="10000" value="${
            meta ? meta.monto_objetivo : ''
          }" />
        </label>
        <label class="block">
          <span class="label mb-1 block">Ahorro actual ($)</span>
          <input id="m-actual" class="input num" type="number" min="0" step="0.01" value="${
            meta ? meta.monto_actual : 0
          }" />
        </label>
      </div>
      <label class="block">
        <span class="label mb-1 block">Fecha límite (opcional, calcula tu ahorro quincenal)</span>
        <input id="m-fecha" class="input" type="date" value="${esc(meta?.fecha_limite ?? '')}" />
      </label>
      <div>
        <span class="label mb-1.5 block">Icono</span>
        <div id="m-icons" class="grid grid-cols-5 gap-1.5">
          ${META_ICONS.map(
            (ic) => `<button type="button" data-m-icon="${ic}" class="flex h-9 items-center justify-center rounded-xl border transition ${
              ic === icono
                ? 'border-[var(--accent-color)] bg-teal-50 text-slate-900 dark:bg-teal-950/60 dark:text-white'
                : 'border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-300'
            }">${MaterialIcon(ic, 'text-[18px]')}</button>`,
          ).join('')}
        </div>
      </div>
      <div>
        <span class="label mb-1.5 block">Color</span>
        <div class="flex flex-wrap gap-2">
          ${CURATED_COLORS.slice(0, 8)
            .map(
              (c) => `<button type="button" data-m-color="${c}" class="h-7 w-7 rounded-full border-2 transition ${
                c.toUpperCase() === color.toUpperCase()
                  ? 'scale-110 border-slate-900 dark:border-white'
                  : 'border-transparent'
              }" style="background-color: ${c}"></button>`,
            )
            .join('')}
        </div>
      </div>
    </div>`,
    showCancelButton: true,
    confirmButtonText: meta ? 'Guardar cambios' : 'Crear meta',
    cancelButtonText: 'Cancelar',
    reverseButtons: true,
    customClass: {
      popup: 'kf-swal-popup',
      title: 'kf-swal-title',
      htmlContainer: 'kf-swal-html',
      confirmButton: 'kf-swal-confirm',
      cancelButton: 'kf-swal-cancel',
    },
    didOpen: (popup) => {
      popup.querySelectorAll<HTMLButtonElement>('[data-m-icon]').forEach((btn) => {
        btn.addEventListener('click', () => {
          icono = btn.dataset.mIcon || 'savings'
          popup.querySelectorAll<HTMLButtonElement>('[data-m-icon]').forEach((b) => {
            const active = b.dataset.mIcon === icono
            b.classList.toggle('border-[var(--accent-color)]', active)
            b.classList.toggle('bg-teal-50', active)
            b.classList.toggle('dark:bg-teal-950/60', active)
            b.classList.toggle('border-slate-200', !active)
          })
        })
      })
      popup.querySelectorAll<HTMLButtonElement>('[data-m-color]').forEach((btn) => {
        btn.addEventListener('click', () => {
          color = btn.dataset.mColor || CURATED_COLORS[0]
          popup.querySelectorAll<HTMLButtonElement>('[data-m-color]').forEach((b) => {
            const active = b.dataset.mColor === color
            b.classList.toggle('scale-110', active)
            b.classList.toggle('border-slate-900', active)
            b.classList.toggle('dark:border-white', active)
            b.classList.toggle('border-transparent', !active)
          })
        })
      })
    },
    preConfirm: () => {
      const p = Swal.getPopup()!
      const nombre = p.querySelector<HTMLInputElement>('#m-nombre')!.value.trim()
      const objetivo = Number(p.querySelector<HTMLInputElement>('#m-objetivo')!.value)
      const actual = Number(p.querySelector<HTMLInputElement>('#m-actual')!.value || 0)
      const fecha = p.querySelector<HTMLInputElement>('#m-fecha')!.value || null
      if (!nombre || !Number.isFinite(objetivo) || objetivo <= 0) {
        Swal.showValidationMessage('Ingresa nombre y monto objetivo mayor a 0.')
        return false
      }
      return {
        nombre,
        monto_objetivo: objetivo,
        monto_actual: Number.isFinite(actual) && actual >= 0 ? actual : 0,
        icono,
        color,
        fecha_limite: fecha,
      }
    },
  })

  if (!res.isConfirmed || !res.value) return false
  if (meta) {
    await api.metas.update(meta.id, res.value)
    showToast('Meta actualizada')
  } else {
    await api.metas.create(res.value)
    showToast('Meta creada')
  }
  return true
}

async function openNewRecurrenteModal(): Promise<boolean> {
  const categorias = await loadCategorias()
  const res = await Swal.fire<{
    nombre: string
    tipo: Tipo
    monto: number
    categoria_id: number | null
    medio_pago: MedioPago
    dia_corte: number
  }>({
    title: 'Nuevo gasto o ingreso fijo',
    width: 'min(28rem, calc(100vw - 1.5rem))',
    html: `<div class="space-y-3 text-left">
      <label class="block">
        <span class="label mb-1 block">Nombre</span>
        <input id="r-nombre" class="input" type="text" maxlength="100" placeholder="Ej. Internet fibra" />
      </label>
      <div class="grid grid-cols-2 gap-3">
        <label class="block">
          <span class="label mb-1 block">Tipo</span>
          <select id="r-tipo" class="input">
            <option value="egreso" selected>Egreso</option>
            <option value="ingreso">Ingreso</option>
          </select>
        </label>
        <label class="block">
          <span class="label mb-1 block">Monto ($)</span>
          <input id="r-monto" class="input num" type="number" min="1" step="0.01" placeholder="500" />
        </label>
      </div>
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label class="block">
          <span class="label mb-1 block">Categoría</span>
          <select id="r-cat" class="input">
            <option value="">Sin categoría</option>
            ${categorias.map((c) => `<option value="${c.id}">${esc(c.nombre)}</option>`).join('')}
          </select>
        </label>
        <label class="block">
          <span class="label mb-1 block">Día de corte</span>
          <input id="r-dia" class="input num" type="number" min="1" max="31" value="1" />
        </label>
      </div>
      <label class="block">
        <span class="label mb-1 block">Medio de pago</span>
        <select id="r-medio" class="input">
          ${MEDIOS.map((m) => `<option value="${esc(m)}">${esc(m)}</option>`).join('')}
        </select>
      </label>
    </div>`,
    showCancelButton: true,
    confirmButtonText: 'Guardar',
    cancelButtonText: 'Cancelar',
    reverseButtons: true,
    customClass: {
      popup: 'kf-swal-popup',
      title: 'kf-swal-title',
      htmlContainer: 'kf-swal-html',
      confirmButton: 'kf-swal-confirm',
      cancelButton: 'kf-swal-cancel',
    },
    preConfirm: () => {
      const p = Swal.getPopup()!
      const nombre = p.querySelector<HTMLInputElement>('#r-nombre')!.value.trim()
      const tipo = p.querySelector<HTMLSelectElement>('#r-tipo')!.value as Tipo
      const monto = Number(p.querySelector<HTMLInputElement>('#r-monto')!.value)
      const catRaw = p.querySelector<HTMLSelectElement>('#r-cat')!.value
      const dia = Number(p.querySelector<HTMLInputElement>('#r-dia')!.value || 1)
      const medio = p.querySelector<HTMLSelectElement>('#r-medio')!.value as MedioPago
      if (!nombre || !Number.isFinite(monto) || monto <= 0) {
        Swal.showValidationMessage('Ingresa nombre y monto mayor a 0.')
        return false
      }
      return {
        nombre,
        tipo,
        monto,
        categoria_id: catRaw ? Number(catRaw) : null,
        medio_pago: medio,
        dia_corte: Math.min(31, Math.max(1, dia)),
      }
    },
  })

  if (!res.isConfirmed || !res.value) return false
  await api.recurrentes.create(res.value)
  showToast('Recurrente guardado')
  return true
}

async function openNewTransferenciaModal(): Promise<boolean> {
  const res = await Swal.fire<{
    monto: number
    fecha: string
    origen: MedioPago
    destino: MedioPago
    nota: string | null
  }>({
    title: 'Transferencia entre medios',
    width: 'min(28rem, calc(100vw - 1.5rem))',
    html: `<div class="space-y-3 text-left">
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <label class="block">
          <span class="label mb-1 block">Monto ($)</span>
          <input id="t-monto" class="input num" type="number" min="1" step="0.01" placeholder="1000" />
        </label>
        <label class="block">
          <span class="label mb-1 block">Fecha</span>
          <input id="t-fecha" class="input" type="date" value="${todayISO()}" />
        </label>
      </div>
      <label class="block">
        <span class="label mb-1 block">Origen (sale dinero)</span>
        <select id="t-origen" class="input">
          ${MEDIOS.map((m, i) => `<option value="${esc(m)}" ${i === 0 ? 'selected' : ''}>${esc(m)}</option>`).join('')}
        </select>
      </label>
      <label class="block">
        <span class="label mb-1 block">Destino (entra dinero)</span>
        <select id="t-destino" class="input">
          ${MEDIOS.map((m, i) => `<option value="${esc(m)}" ${i === 1 ? 'selected' : ''}>${esc(m)}</option>`).join('')}
        </select>
      </label>
      <label class="block">
        <span class="label mb-1 block">Nota (opcional)</span>
        <input id="t-nota" class="input" type="text" maxlength="255" placeholder="Ej. Retiro en cajero / Pago tarjeta" />
      </label>
    </div>`,
    showCancelButton: true,
    confirmButtonText: 'Transferir',
    cancelButtonText: 'Cancelar',
    reverseButtons: true,
    customClass: {
      popup: 'kf-swal-popup',
      title: 'kf-swal-title',
      htmlContainer: 'kf-swal-html',
      confirmButton: 'kf-swal-confirm',
      cancelButton: 'kf-swal-cancel',
    },
    preConfirm: () => {
      const p = Swal.getPopup()!
      const monto = Number(p.querySelector<HTMLInputElement>('#t-monto')!.value)
      const fecha = p.querySelector<HTMLInputElement>('#t-fecha')!.value
      const origen = p.querySelector<HTMLSelectElement>('#t-origen')!.value as MedioPago
      const destino = p.querySelector<HTMLSelectElement>('#t-destino')!.value as MedioPago
      const nota = p.querySelector<HTMLInputElement>('#t-nota')!.value.trim() || null
      if (!Number.isFinite(monto) || monto <= 0) {
        Swal.showValidationMessage('Ingresa un monto mayor a 0.')
        return false
      }
      if (origen === destino) {
        Swal.showValidationMessage('El origen y el destino deben ser distintos.')
        return false
      }
      return { monto, fecha, origen, destino, nota }
    },
  })

  if (!res.isConfirmed || !res.value) return false
  await api.transferencias.create(res.value)
  showToast('Transferencia registrada')
  return true
}

function renderMetasHtml(metas: MetaAhorro[]): string {
  if (metas.length === 0) {
    return emptyState('Sin metas aún', 'Crea tu primera meta (ej. Fondo de emergencia o Viaje) para ver tu progreso.', 'savings')
  }
  return `<div class="grid min-w-0 gap-3 sm:grid-cols-2">${metas
    .map((m) => {
      const pct = m.monto_objetivo > 0 ? Math.round((m.monto_actual / m.monto_objetivo) * 100) : 0
      return `<div class="card min-w-0 space-y-3 overflow-hidden p-4">
        <div class="flex items-start justify-between gap-2.5">
          <div class="flex min-w-0 items-center gap-3">
            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl text-white shadow-sm" style="background-color: ${esc(
              m.color || '#0F766E',
            )}">${MaterialIcon(m.icono || 'savings', 'text-[20px]')}</span>
            <div class="min-w-0">
              <p class="truncate text-sm font-semibold">${esc(m.nombre)}</p>
              <p class="text-xs text-slate-500 dark:text-slate-400 num">${money(m.monto_actual)} de ${money(
        m.monto_objetivo,
      )}</p>
            </div>
          </div>
          <span class="${m.completada ? 'badge-teal' : 'badge-muted'} shrink-0 num">${
        m.completada ? '¡Cumplida!' : `${pct}%`
      }</span>
        </div>

        <div class="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
          <div class="h-full rounded-full transition-all" style="width:${clamp(pct, 0, 100)}%; background-color: ${esc(
        m.color || 'var(--accent-color)',
      )}"></div>
        </div>

        <p class="text-[11px] text-slate-500 dark:text-slate-400 num">${esc(metaPaceHint(m))}</p>

        <div class="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2.5 dark:border-slate-800">
          <div class="flex items-center gap-1.5">
            <button type="button" data-abonar="${m.id}" class="btn-primary px-2.5 py-1.5 text-xs">
              ${MaterialIcon('add', 'text-[15px]')} Abonar
            </button>
            <button type="button" data-retirar="${m.id}" class="btn-ghost px-2.5 py-1.5 text-xs" ${
        m.monto_actual <= 0 ? 'disabled' : ''
      }>
              Retirar
            </button>
          </div>
          <div class="flex items-center gap-0.5">
            <button type="button" data-edit-meta="${m.id}" class="icon-btn h-8 w-8" aria-label="Editar meta">
              ${MaterialIcon('edit', 'text-[17px]')}
            </button>
            <button type="button" data-del-meta="${m.id}" class="icon-btn h-8 w-8 hover:text-rose-600" aria-label="Eliminar meta">
              ${MaterialIcon('delete', 'text-[17px]')}
            </button>
          </div>
        </div>
      </div>`
    })
    .join('')}</div>`
}

function renderRecurrentesHtml(recurrentes: Recurrente[]): string {
  if (recurrentes.length === 0) {
    return emptyState('Sin pagos fijos', 'Agrega renta, internet o suscripciones para aplicarlos en 1 clic.', 'subscriptions')
  }
  return `<div class="card divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">${recurrentes
    .map(
      (r) => `<div class="flex flex-wrap items-center justify-between gap-3 p-3.5 sm:px-4">
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium">${esc(r.nombre)}</p>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">
            Día ${r.dia_corte} · ${esc(r.medio_pago)}${r.ultimo_aplicado ? ` · Último: ${esc(r.ultimo_aplicado)}` : ''}
          </p>
        </div>
        <div class="flex items-center gap-2">
          <span class="text-sm font-semibold num ${
            r.tipo === 'ingreso' ? 'text-teal-700 dark:text-teal-300' : 'text-rose-600 dark:text-rose-400'
          }">${money(r.monto)}</span>
          <button type="button" data-apply-rec="${r.id}" class="btn-primary px-2.5 py-1.5 text-xs">Aplicar hoy</button>
          <button type="button" data-del-rec="${r.id}" class="icon-btn h-8 w-8 hover:text-rose-600" aria-label="Eliminar">
            ${MaterialIcon('delete', 'text-[17px]')}
          </button>
        </div>
      </div>`,
    )
    .join('')}</div>`
}

function renderTransferenciasHtml(transferencias: Transferencia[]): string {
  if (transferencias.length === 0) {
    return emptyState('Sin transferencias', 'Mueve saldo entre débito, efectivo o tarjeta sin duplicar gastos.', 'payments')
  }
  return `<div class="card divide-y divide-slate-100 overflow-hidden dark:divide-slate-800">${transferencias
    .map(
      (t) => `<div class="flex items-center justify-between gap-3 p-3.5 sm:px-4">
        <div class="min-w-0 flex-1">
          <p class="truncate text-sm font-medium">${esc(t.origen)} → ${esc(t.destino)}</p>
          <p class="text-[11px] text-slate-500 dark:text-slate-400">${esc(t.fecha)}${t.nota ? ` · ${esc(t.nota)}` : ''}</p>
        </div>
        <div class="flex items-center gap-2">
          <span class="text-sm font-semibold num">${money(t.monto)}</span>
          <button type="button" data-del-tr="${t.id}" class="icon-btn h-8 w-8 hover:text-rose-600" aria-label="Eliminar">
            ${MaterialIcon('delete', 'text-[17px]')}
          </button>
        </div>
      </div>`,
    )
    .join('')}</div>`
}

export async function renderPlan(view: HTMLElement): Promise<void> {
  const token = ++planToken
  view.dataset.route = 'plan'
  view.innerHTML = `<div class="space-y-4">${skeletonPanel('h-44')}${skeletonPanel('h-44')}</div>`

  try {
    const [metasRes, recRes, trRes] = await Promise.all([
      api.metas.list(),
      api.recurrentes.list(),
      api.transferencias.list(),
    ])
    if (token !== planToken || view.dataset.route !== 'plan') return

    const metas = metasRes.metas
    const totalAhorrado = metas.reduce((acc, m) => acc + m.monto_actual, 0)
    const metasCompletadas = metas.filter((m) => m.completada).length

    view.innerHTML = `<section class="min-w-0 space-y-6">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p class="label">Planeación financiera</p>
          <h1 class="mt-1 text-2xl font-semibold tracking-tight">Metas, fijos y transferencias</h1>
        </div>
        <div class="card flex items-center gap-4 px-4 py-2.5 text-xs">
          <div>
            <p class="text-[10px] text-slate-400">Ahorrado en metas</p>
            <p class="font-semibold text-teal-700 dark:text-teal-300 num">${money(totalAhorrado)}</p>
          </div>
          <div class="h-6 w-px bg-slate-200 dark:bg-slate-800"></div>
          <div>
            <p class="text-[10px] text-slate-400">Metas logradas</p>
            <p class="font-semibold num">${metasCompletadas} de ${metas.length}</p>
          </div>
        </div>
      </div>

      <div class="space-y-3">
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 class="text-sm font-semibold">Metas de ahorro</h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">Aparta dinero para tus objetivos, abona o retira cuando lo necesites.</p>
          </div>
          <button type="button" id="new-meta-btn" class="btn-primary shrink-0 px-3 py-1.5 text-xs">
            ${MaterialIcon('add', 'text-[16px]')} Nueva meta
          </button>
        </div>
        ${renderMetasHtml(metas)}
      </div>

      <div class="space-y-3">
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 class="text-sm font-semibold">Pagos / ingresos recurrentes</h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">Registra tus fijos del mes y aplícalos con 1 clic en la fecha de pago.</p>
          </div>
          <button type="button" id="new-rec-btn" class="btn-ghost shrink-0 px-3 py-1.5 text-xs">
            ${MaterialIcon('add', 'text-[16px]')} Nuevo fijo
          </button>
        </div>
        ${renderRecurrentesHtml(recRes.recurrentes)}
      </div>

      <div class="space-y-3">
        <div class="flex items-start justify-between gap-3">
          <div>
            <h2 class="text-sm font-semibold">Transferencias entre medios</h2>
            <p class="text-xs text-slate-500 dark:text-slate-400">Mueve saldo entre débito, efectivo o tarjeta sin contar doble tus gastos.</p>
          </div>
          <button type="button" id="new-tr-btn" class="btn-ghost shrink-0 px-3 py-1.5 text-xs">
            ${MaterialIcon('add', 'text-[16px]')} Transferir
          </button>
        </div>
        ${renderTransferenciasHtml(trRes.transferencias)}
      </div>
    </section>`

    view.querySelector('#new-meta-btn')?.addEventListener('click', () => {
      void openMetaModal().then((ok) => {
        if (ok) void renderPlan(view)
      })
    })
    view.querySelector('#new-rec-btn')?.addEventListener('click', () => {
      void openNewRecurrenteModal().then((ok) => {
        if (ok) void renderPlan(view)
      })
    })
    view.querySelector('#new-tr-btn')?.addEventListener('click', () => {
      void openNewTransferenciaModal().then((ok) => {
        if (ok) void renderPlan(view)
      })
    })

    view.querySelectorAll<HTMLElement>('[data-abonar]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.abonar)
        const res = await Swal.fire({
          title: 'Abonar a meta',
          input: 'number',
          inputAttributes: { min: '1', step: '0.01', placeholder: 'Monto ($)' },
          showCancelButton: true,
          confirmButtonText: 'Abonar',
          cancelButtonText: 'Cancelar',
          customClass: {
            popup: 'kf-swal-popup',
            title: 'kf-swal-title',
            confirmButton: 'kf-swal-confirm',
            cancelButton: 'kf-swal-cancel',
          },
        })
        const monto = Number(res.value)
        if (!res.isConfirmed || !Number.isFinite(monto) || monto <= 0) return
        await api.metas.abonar(id, monto)
        showToast('Abono registrado')
        void renderPlan(view)
      })
    })

    view.querySelectorAll<HTMLElement>('[data-retirar]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const id = Number(btn.dataset.retirar)
        const res = await Swal.fire({
          title: 'Retirar de meta',
          input: 'number',
          inputAttributes: { min: '1', step: '0.01', placeholder: 'Monto ($)' },
          showCancelButton: true,
          confirmButtonText: 'Retirar',
          cancelButtonText: 'Cancelar',
          customClass: {
            popup: 'kf-swal-popup',
            title: 'kf-swal-title',
            confirmButton: 'kf-swal-confirm',
            cancelButton: 'kf-swal-cancel',
          },
        })
        const monto = Number(res.value)
        if (!res.isConfirmed || !Number.isFinite(monto) || monto <= 0) return
        await api.metas.retirar(id, monto)
        showToast('Retiro registrado')
        void renderPlan(view)
      })
    })

    view.querySelectorAll<HTMLElement>('[data-edit-meta]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const meta = metas.find((m) => m.id === Number(btn.dataset.editMeta))
        if (!meta) return
        void openMetaModal(meta).then((ok) => {
          if (ok) void renderPlan(view)
        })
      })
    })

    view.querySelectorAll<HTMLElement>('[data-del-meta]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!(await confirmAction({ title: '¿Eliminar meta?', danger: true }))) return
        await api.metas.remove(Number(btn.dataset.delMeta))
        showToast('Meta eliminada')
        void renderPlan(view)
      })
    })

    view.querySelectorAll<HTMLElement>('[data-apply-rec]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        await api.recurrentes.aplicar(Number(btn.dataset.applyRec))
        showToast('Movimiento aplicado con fecha de hoy')
        void renderPlan(view)
      })
    })

    view.querySelectorAll<HTMLElement>('[data-del-rec]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!(await confirmAction({ title: '¿Eliminar recurrente?', danger: true }))) return
        await api.recurrentes.remove(Number(btn.dataset.delRec))
        showToast('Recurrente eliminado')
        void renderPlan(view)
      })
    })

    view.querySelectorAll<HTMLElement>('[data-del-tr]').forEach((btn) => {
      btn.addEventListener('click', async () => {
        if (!(await confirmAction({ title: '¿Eliminar transferencia?', danger: true }))) return
        await api.transferencias.remove(Number(btn.dataset.delTr))
        showToast('Transferencia eliminada')
        void renderPlan(view)
      })
    })
  } catch (error) {
    if (token !== planToken || view.dataset.route !== 'plan') return
    renderError(view, error instanceof Error ? error.message : 'No se pudo cargar la planeación.')
  }
}
