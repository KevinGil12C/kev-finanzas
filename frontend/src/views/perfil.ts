import * as XLSX from 'xlsx'
import { MaterialIcon } from '../components/MaterialIcon'
import { navigate } from '../router'
import { api } from '../services/api'
import { applyAccentColor, applyTheme, setUsuario, state } from '../state'
import type { Movimiento, TemaPreferido } from '../types'
import { spinner } from '../ui'
import { downloadBlob, esc, todayISO } from '../utils'
import { confirmAction, CURATED_COLORS, showToast } from '../utils/alerts'

async function allMovimientos(): Promise<Movimiento[]> {
  const all: Movimiento[] = []
  const limit = 1000
  let offset = 0

  for (;;) {
    const response = await api.movimientos.list({ periodo: 'all', limit, offset })
    all.push(...response.movimientos)
    if (response.movimientos.length === 0 || all.length >= response.total) break
    offset += limit
  }

  return all
}

async function withButton(
  button: HTMLButtonElement,
  label: string,
  task: () => Promise<void>,
): Promise<void> {
  const original = button.innerHTML
  button.disabled = true
  button.innerHTML = `${spinner()} ${label}`

  try {
    await task()
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'No se pudo completar la operación.', 'error')
  } finally {
    button.disabled = false
    button.innerHTML = original
  }
}

async function exportExcel(): Promise<void> {
  const [movimientos, resumen] = await Promise.all([allMovimientos(), api.resumen('all')])

  const workbook = XLSX.utils.book_new()

  const resumenRows: (string | number)[][] = [
    ['KevFinanzas — Reporte financiero'],
    ['Perfil', state.usuario?.nombre ?? ''],
    ['Generado', new Date().toLocaleString('es-MX')],
    [],
    ['Indicador', 'Valor'],
    ['Ingresos totales', resumen.totales.ingresos],
    ['Egresos totales', resumen.totales.egresos],
    ['Balance neto', resumen.totales.balance],
    ['Tasa real de ahorro (%)', resumen.totales.tasa_ahorro],
    ['Gastos hormiga', resumen.hormiga.monto],
    ['Hormiga sobre egresos (%)', resumen.hormiga.pct_egresos],
    ['Hormiga sobre ingresos (%)', resumen.hormiga.pct_ingresos],
    [],
    ['Medio de pago', 'Ingresos', 'Egresos', 'Balance', '% del gasto'],
    ...resumen.medios.map((medio) => [
      medio.medio_pago,
      medio.ingresos,
      medio.egresos,
      medio.balance,
      medio.pct_gasto,
    ]),
    [],
    ['Categoría', 'Egresos', '% del gasto', 'Gasto hormiga'],
    ...resumen.categorias.map((categoria) => [
      categoria.nombre,
      categoria.total,
      categoria.pct,
      categoria.es_gasto_hormiga ? 'Sí' : 'No',
    ]),
  ]

  const resumenSheet = XLSX.utils.aoa_to_sheet(resumenRows)
  resumenSheet['!cols'] = [{ wch: 34 }, { wch: 18 }, { wch: 18 }, { wch: 18 }, { wch: 16 }]
  XLSX.utils.book_append_sheet(workbook, resumenSheet, 'Resumen')

  const bitacoraRows: (string | number)[][] = [
    ['ID', 'Fecha', 'Periodo', 'Quincena', 'Tipo', 'Categoría', 'Medio de pago', 'Monto', 'Nota'],
    ...movimientos.map((mov) => [
      mov.id,
      mov.fecha,
      mov.periodo,
      mov.quincena,
      mov.tipo === 'ingreso' ? 'Ingreso' : 'Egreso',
      mov.categoria ?? 'Sin categoría',
      mov.medio_pago,
      mov.monto,
      mov.nota ?? '',
    ]),
  ]

  const bitacoraSheet = XLSX.utils.aoa_to_sheet(bitacoraRows)
  bitacoraSheet['!cols'] = [
    { wch: 6 },
    { wch: 12 },
    { wch: 12 },
    { wch: 12 },
    { wch: 10 },
    { wch: 32 },
    { wch: 26 },
    { wch: 14 },
    { wch: 44 },
  ]
  XLSX.utils.book_append_sheet(workbook, bitacoraSheet, 'Bitácora')

  const historicoRows: (string | number)[][] = [
    ['Periodo', 'Ingresos', 'Egresos', 'Ahorro neto'],
    ...resumen.serie.map((punto) => [punto.periodo, punto.ingresos, punto.egresos, punto.ahorro]),
  ]
  const historicoSheet = XLSX.utils.aoa_to_sheet(historicoRows)
  historicoSheet['!cols'] = [{ wch: 14 }, { wch: 16 }, { wch: 16 }, { wch: 16 }]
  XLSX.utils.book_append_sheet(workbook, historicoSheet, 'Histórico')

  const buffer = XLSX.write(workbook, { bookType: 'xlsx', type: 'array' }) as ArrayBuffer
  downloadBlob(
    new Blob([buffer], { type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet' }),
    `KevFinanzas-${todayISO()}.xlsx`,
  )
  showToast('Excel descargado')
}

async function exportJson(): Promise<void> {
  const [categorias, movimientos] = await Promise.all([api.categorias.list(), allMovimientos()])
  const backup = {
    app: 'KevFinanzas',
    version: 2,
    exported_at: new Date().toISOString(),
    categorias: categorias.categorias,
    movimientos,
  }
  downloadBlob(
    new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' }),
    `KevFinanzas-respaldo-${todayISO()}.json`,
  )
  showToast('Respaldo JSON descargado')
}

async function importJson(file: File): Promise<void> {
  const text = await file.text()
  const parsed = JSON.parse(text) as { movimientos?: unknown[]; categorias?: unknown[] }
  const movs = Array.isArray(parsed.movimientos) ? parsed.movimientos : []
  if (movs.length === 0) {
    showToast('El archivo JSON no contiene movimientos.', 'warning')
    return
  }

  const confirmed = await confirmAction({
    title: '¿Importar respaldo JSON?',
    text: `Se importarán ${movs.length} movimiento(s) en tu perfil actual.`,
    confirmText: 'Importar',
    icon: 'question',
  })
  if (!confirmed) return

  const catsRes = await api.categorias.list()
  const catByName = new Map(catsRes.categorias.map((c) => [c.nombre.toLowerCase(), c.id]))

  let imported = 0
  for (const raw of movs) {
    const item = raw as Record<string, unknown>
    const tipo = item.tipo === 'ingreso' ? 'ingreso' : 'egreso'
    const monto = Number(item.monto)
    const fecha = String(item.fecha ?? todayISO())
    if (!Number.isFinite(monto) || monto <= 0) continue

    const catName = typeof item.categoria === 'string' ? item.categoria.toLowerCase() : ''
    const categoria_id = catName ? catByName.get(catName) ?? null : null

    try {
      await api.movimientos.create({
        tipo,
        monto,
        fecha,
        periodo: String(item.periodo ?? ''),
        quincena: item.quincena === 'Quincena 1' ? 'Quincena 1' : 'Quincena 2',
        categoria_id,
        medio_pago:
          item.medio_pago === 'Cuenta Bancaria / Débito' ||
          item.medio_pago === 'Tarjeta de Crédito'
            ? item.medio_pago
            : 'Billetera / Físico',
        nota: typeof item.nota === 'string' ? item.nota : null,
      })
      imported++
    } catch {
      /* omitir registros inválidos */
    }
  }

  showToast(`Se importaron ${imported} movimiento(s)`)
  window.dispatchEvent(new Event('kf:data-changed'))
}

export function renderPerfil(view: HTMLElement): void {
  view.dataset.route = 'perfil'
  const user = state.usuario
  if (!user) return

  let avatarColor = user.avatar_color
  let tema: TemaPreferido = user.tema_preferido
  let accentColor = user.color_acento

  const initials = user.nombre
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')

  view.innerHTML = `<section class="space-y-5">
    <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div class="flex items-center gap-3.5">
        <div id="perfil-avatar" class="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl text-lg font-bold text-white shadow-sm" style="background-color: ${esc(
          avatarColor,
        )}">${esc(initials || 'KF')}</div>
        <div>
          <p class="label">Perfil activo</p>
          <h1 class="text-2xl font-semibold tracking-tight">${esc(user.nombre)}</h1>
          <p class="text-xs text-slate-500 dark:text-slate-400">@${esc(user.username)}</p>
        </div>
      </div>
      <button type="button" id="logout-btn" class="btn-ghost text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40">
        ${MaterialIcon('logout', 'text-[18px]')} Cerrar sesión
      </button>
    </div>

    <div class="grid gap-4 lg:grid-cols-2">
      <form id="perfil-form" class="card space-y-4 p-5">
        <div class="flex items-center gap-2">
          ${MaterialIcon('person', 'text-[20px] text-slate-400')}
          <h2 class="text-base font-semibold">Datos del perfil</h2>
        </div>

        <label class="block">
          <span class="label mb-1.5 block">Nombre visible</span>
          <input id="p-nombre" type="text" maxlength="100" required class="input" value="${esc(user.nombre)}" />
        </label>

        <label class="block">
          <span class="label mb-1.5 block">Usuario</span>
          <input id="p-username" type="text" maxlength="60" required class="input" value="${esc(user.username)}" />
        </label>

        <div>
          <span class="label mb-1.5 block">Color de avatar</span>
          <div class="flex flex-wrap gap-2">
            ${CURATED_COLORS.slice(0, 8)
              .map(
                (c) => `<button type="button" data-p-avatar="${c}" class="h-7 w-7 rounded-full border-2 transition ${
                  avatarColor.toUpperCase() === c
                    ? 'scale-110 border-slate-900 dark:border-white'
                    : 'border-transparent hover:scale-105'
                }" style="background-color: ${c}"></button>`,
              )
              .join('')}
          </div>
        </div>

        <div class="border-t border-slate-100 pt-4 dark:border-slate-800">
          <p class="label mb-2 flex items-center gap-1">${MaterialIcon('palette', 'text-[14px]')} Apariencia sincronizada</p>
          <div class="grid grid-cols-3 gap-1.5 rounded-xl bg-slate-100 p-1 dark:bg-slate-800">
            ${(['system', 'light', 'dark'] as TemaPreferido[])
              .map(
                (t) => `<button type="button" data-p-tema="${t}" class="seg-btn py-1.5 text-xs ${
                  tema === t ? 'is-active' : ''
                }">${t === 'system' ? 'Sistema' : t === 'light' ? 'Claro' : 'Oscuro'}</button>`,
              )
              .join('')}
          </div>
        </div>

        <div>
          <span class="label mb-1.5 block">Color de acento</span>
          <div class="flex flex-wrap items-center gap-2">
            ${CURATED_COLORS.map(
              (c) => `<button type="button" data-p-accent="${c}" class="h-7 w-7 rounded-full border-2 transition ${
                accentColor.toUpperCase() === c
                  ? 'scale-110 border-slate-900 dark:border-white'
                  : 'border-transparent hover:scale-105'
              }" style="background-color: ${c}"></button>`,
            ).join('')}
            <input id="p-accent-custom" type="color" value="${esc(
              accentColor,
            )}" class="h-7 w-9 cursor-pointer rounded border border-slate-200 bg-transparent p-0 dark:border-slate-700" title="Color libre" />
          </div>
        </div>

        <button type="submit" id="p-save" class="btn-primary w-full">Guardar perfil y apariencia</button>
      </form>

      <div class="space-y-4">
        <form id="pin-form" class="card space-y-4 p-5">
          <div class="flex items-center gap-2">
            ${MaterialIcon('key', 'text-[20px] text-slate-400')}
            <h2 class="text-base font-semibold">Cambiar PIN / contraseña</h2>
          </div>

          <label class="block">
            <span class="label mb-1.5 block">PIN o contraseña actual</span>
            <input id="pin-actual" type="password" autocomplete="current-password" class="input" required />
          </label>
          <label class="block">
            <span class="label mb-1.5 block">Nuevo PIN o contraseña</span>
            <input id="pin-nuevo" type="password" autocomplete="new-password" minlength="4" class="input" required />
          </label>

          <button type="submit" id="pin-save" class="btn-ghost w-full">Actualizar credenciales</button>
        </form>

        <div class="card space-y-3 p-5">
          <div class="flex items-center gap-2">
            ${MaterialIcon('table_view', 'text-[20px] text-slate-400')}
            <h2 class="text-base font-semibold">Respaldos y exportación</h2>
          </div>
          <p class="text-xs text-slate-500 dark:text-slate-400">
            Descarga tu reporte en Excel (.xlsx) o exporta/importa tus movimientos en JSON.
          </p>
          <div class="grid gap-2 sm:grid-cols-2">
            <button type="button" id="exp-xlsx" class="btn-primary">
              ${MaterialIcon('download', 'text-[18px]')} Excel (.xlsx)
            </button>
            <button type="button" id="exp-json" class="btn-ghost">
              ${MaterialIcon('code', 'text-[18px]')} Respaldo JSON
            </button>
          </div>
          <label class="btn-ghost w-full cursor-pointer">
            ${MaterialIcon('upload', 'text-[18px]')}
            <span>Restaurar desde JSON</span>
            <input id="imp-json" type="file" accept="application/json,.json" class="hidden" />
          </label>
        </div>
      </div>
    </div>
  </section>`

  view.querySelectorAll<HTMLButtonElement>('[data-p-avatar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      avatarColor = btn.dataset.pAvatar || CURATED_COLORS[0]
      const avatarEl = view.querySelector<HTMLElement>('#perfil-avatar')
      if (avatarEl) avatarEl.style.backgroundColor = avatarColor
      view.querySelectorAll<HTMLButtonElement>('[data-p-avatar]').forEach((b) => {
        const active = b.dataset.pAvatar === avatarColor
        b.classList.toggle('scale-110', active)
        b.classList.toggle('border-slate-900', active)
        b.classList.toggle('dark:border-white', active)
        b.classList.toggle('border-transparent', !active)
      })
    })
  })

  view.querySelectorAll<HTMLButtonElement>('[data-p-tema]').forEach((btn) => {
    btn.addEventListener('click', () => {
      tema = btn.dataset.pTema as TemaPreferido
      applyTheme(tema)
      view.querySelectorAll<HTMLButtonElement>('[data-p-tema]').forEach((b) => {
        b.classList.toggle('is-active', b.dataset.pTema === tema)
      })
    })
  })

  const customAccent = view.querySelector<HTMLInputElement>('#p-accent-custom')!
  view.querySelectorAll<HTMLButtonElement>('[data-p-accent]').forEach((btn) => {
    btn.addEventListener('click', () => {
      accentColor = btn.dataset.pAccent || '#0F766E'
      customAccent.value = accentColor
      applyAccentColor(accentColor)
      view.querySelectorAll<HTMLButtonElement>('[data-p-accent]').forEach((b) => {
        const active = b.dataset.pAccent === accentColor
        b.classList.toggle('scale-110', active)
        b.classList.toggle('border-slate-900', active)
        b.classList.toggle('dark:border-white', active)
        b.classList.toggle('border-transparent', !active)
      })
    })
  })

  customAccent.addEventListener('input', () => {
    accentColor = customAccent.value
    applyAccentColor(accentColor)
  })

  view.querySelector('#perfil-form')?.addEventListener('submit', async (e) => {
    e.preventDefault()
    const btn = view.querySelector<HTMLButtonElement>('#p-save')!
    const nombre = view.querySelector<HTMLInputElement>('#p-nombre')!.value.trim()
    const username = view.querySelector<HTMLInputElement>('#p-username')!.value.trim()

    await withButton(btn, 'Guardando…', async () => {
      const res = await api.perfil.update({
        nombre,
        username,
        avatar_color: avatarColor,
        tema_preferido: tema,
        color_acento: accentColor,
      })
      setUsuario(res.usuario)
      showToast('Perfil actualizado')
      renderPerfil(view)
    })
  })

  view.querySelector('#pin-form')?.addEventListener('submit', async (e) => {
    e.preventDefault()
    const btn = view.querySelector<HTMLButtonElement>('#pin-save')!
    const actualEl = view.querySelector<HTMLInputElement>('#pin-actual')!
    const nuevoEl = view.querySelector<HTMLInputElement>('#pin-nuevo')!

    await withButton(btn, 'Actualizando…', async () => {
      await api.perfil.update({
        pin_actual: actualEl.value,
        pin_nuevo: nuevoEl.value,
      })
      actualEl.value = ''
      nuevoEl.value = ''
      showToast('PIN/contraseña actualizado')
    })
  })

  view.querySelector('#exp-xlsx')?.addEventListener('click', (e) => {
    void withButton(e.currentTarget as HTMLButtonElement, 'Generando…', exportExcel)
  })

  view.querySelector('#exp-json')?.addEventListener('click', (e) => {
    void withButton(e.currentTarget as HTMLButtonElement, 'Generando…', exportJson)
  })

  view.querySelector('#imp-json')?.addEventListener('change', async (e) => {
    const input = e.currentTarget as HTMLInputElement
    const file = input.files?.[0]
    if (!file) return
    try {
      await importJson(file)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Archivo JSON inválido', 'error')
    } finally {
      input.value = ''
    }
  })

  view.querySelector('#logout-btn')?.addEventListener('click', async () => {
    const ok = await confirmAction({
      title: '¿Cerrar sesión?',
      text: 'Tendrás que ingresar tu usuario y PIN para volver a entrar.',
      confirmText: 'Cerrar sesión',
      icon: 'question',
    })
    if (!ok) return
    try {
      await api.auth.logout()
    } catch {
      /* ignorar si no hay red */
    }
    setUsuario(null)
    showToast('Sesión cerrada', 'info')
    navigate('login', true)
  })
}
