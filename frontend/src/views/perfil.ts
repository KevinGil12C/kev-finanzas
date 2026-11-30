import Swal from 'sweetalert2'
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
  let cursor: string | undefined

  for (;;) {
    const response = await api.movimientos.list({ periodo: 'all', limit: 1000, cursor })
    all.push(...response.movimientos)
    if (!response.has_more || !response.next_cursor) break
    cursor = response.next_cursor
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

  const avatarHtml = user.avatar_url
    ? `<button type="button" id="avatar-preview-btn" class="group relative h-20 w-20 shrink-0 overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800" title="Clic para previsualizar o editar">
        <img src="${esc(user.avatar_url)}" alt="${esc(user.nombre)}" class="h-full w-full object-cover transition group-hover:scale-105" />
        <span class="absolute inset-0 flex items-center justify-center bg-slate-950/45 text-white opacity-0 transition group-hover:opacity-100">
          ${MaterialIcon('edit', 'text-[20px]')}
        </span>
      </button>`
    : `<button type="button" id="avatar-preview-btn" class="group relative flex h-20 w-20 shrink-0 items-center justify-center rounded-2xl text-xl font-bold text-white transition hover:brightness-95" style="background-color: ${esc(
        avatarColor,
      )}" title="Clic para subir foto">
        <span id="perfil-avatar-initials">${esc(initials || 'KF')}</span>
        <span class="absolute -bottom-1 -right-1 flex h-7 w-7 items-center justify-center rounded-full border-2 border-white bg-slate-900 text-white shadow dark:border-slate-900">
          ${MaterialIcon('upload', 'text-[14px]')}
        </span>
      </button>`

  view.innerHTML = `<section class="min-w-0 space-y-5">
    <div class="card min-w-0 overflow-hidden p-4 sm:p-5">
      <div class="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div class="flex min-w-0 items-center gap-3.5 sm:gap-4">
          ${avatarHtml}
          <div class="min-w-0 flex-1">
            <p class="label">Perfil activo</p>
            <h1 class="truncate text-xl font-semibold tracking-tight sm:text-2xl">${esc(user.nombre)}</h1>
            <p class="truncate text-xs text-slate-500 dark:text-slate-400">@${esc(user.username)}</p>
          </div>
        </div>
        <button type="button" id="logout-btn" class="btn-ghost w-full shrink-0 text-rose-600 hover:bg-rose-50 dark:text-rose-400 dark:hover:bg-rose-950/40 sm:w-auto">
          ${MaterialIcon('logout', 'text-[18px]')} Cerrar sesión
        </button>
      </div>

      <div
        id="avatar-dropzone"
        role="button"
        tabindex="0"
        class="mt-4 flex min-w-0 cursor-pointer flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/70 px-3.5 py-4 text-center transition hover:border-[var(--accent-color)] hover:bg-slate-100/70 dark:border-slate-700 dark:bg-slate-800/40 dark:hover:bg-slate-800/70 sm:flex-row sm:justify-between sm:text-left"
      >
        <div class="flex min-w-0 items-center gap-3">
          <span class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white text-slate-500 shadow-sm dark:bg-slate-800 dark:text-slate-300">
            ${MaterialIcon('upload', 'text-[20px]')}
          </span>
          <div class="min-w-0">
            <p class="text-xs font-medium text-slate-800 dark:text-slate-200">
              Arrastra tu foto aquí o <span class="underline decoration-[var(--accent-color)] underline-offset-2">haz clic para elegir</span>
            </p>
            <p class="text-[11px] text-slate-500 dark:text-slate-400">JPG, PNG o WebP · máx. 2 MB · vista previa</p>
          </div>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          ${
            user.avatar_url
              ? `<button type="button" id="avatar-remove" class="btn-ghost px-3 py-1.5 text-xs text-rose-600 dark:text-rose-400">
                  ${MaterialIcon('delete', 'text-[15px]')} Quitar
                </button>`
              : ''
          }
        </div>
        <input id="avatar-file" type="file" accept="image/jpeg,image/png,image/webp" class="hidden" />
      </div>
    </div>

    <div class="grid min-w-0 gap-4 lg:grid-cols-2">
      <form id="perfil-form" class="card min-w-0 space-y-4 overflow-hidden p-4 sm:p-5">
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

        <label class="block">
          <span class="label mb-1.5 block">Correo electrónico (para recuperación)</span>
          <input id="p-email" type="email" maxlength="120" class="input" placeholder="tu@correo.com" value="${esc(
            user.email ?? '',
          )}" />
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

      <div class="min-w-0 space-y-4">
        <form id="pin-form" class="card min-w-0 space-y-4 overflow-hidden p-4 sm:p-5">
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

        <div class="card min-w-0 space-y-3 overflow-hidden p-4 sm:p-5">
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

        <div class="card min-w-0 space-y-3 overflow-hidden p-4 sm:p-5">
          <div class="flex items-center justify-between gap-2">
            <div class="flex items-center gap-2">
              ${MaterialIcon('lock', 'text-[20px] text-slate-400')}
              <h2 class="text-base font-semibold">Sesiones activas</h2>
            </div>
            <button type="button" id="revoke-sessions-btn" class="text-xs font-medium text-rose-600 hover:underline dark:text-rose-400">
              Cerrar otras
            </button>
          </div>
          <div id="sesiones-list" class="divide-y divide-slate-100 text-xs dark:divide-slate-800">
            <p class="py-2 text-slate-400">Cargando sesiones…</p>
          </div>
        </div>
      </div>
    </div>
  </section>`

  view.querySelectorAll<HTMLButtonElement>('[data-p-avatar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      avatarColor = btn.dataset.pAvatar || CURATED_COLORS[0]
      const avatarEl = view.querySelector<HTMLElement>('#avatar-preview-btn')
      if (avatarEl && !user.avatar_url) avatarEl.style.backgroundColor = avatarColor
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
    const email = view.querySelector<HTMLInputElement>('#p-email')!.value.trim()

    await withButton(btn, 'Guardando…', async () => {
      const res = await api.perfil.update({
        nombre,
        username,
        email,
        avatar_color: avatarColor,
        tema_preferido: tema,
        color_acento: accentColor,
      })
      setUsuario(res.usuario)
      window.dispatchEvent(new Event('kf:user-updated'))
      showToast('Perfil actualizado')
      renderPerfil(view)
    })
  })

  const avatarFileInput = view.querySelector<HTMLInputElement>('#avatar-file')!
  const dropzone = view.querySelector<HTMLElement>('#avatar-dropzone')!

  const handleAvatarFile = async (file: File): Promise<void> => {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      showToast('Usa una imagen JPG, PNG o WebP.', 'error')
      return
    }
    if (file.size > 2 * 1024 * 1024) {
      showToast('La imagen debe pesar máximo 2 MB.', 'error')
      return
    }

    const previewUrl = URL.createObjectURL(file)
    try {
      const result = await Swal.fire({
        title: 'Vista previa de foto',
        width: 'min(24rem, calc(100vw - 1.5rem))',
        html: `<div class="flex flex-col items-center gap-3 py-2">
          <img src="${previewUrl}" alt="Vista previa" class="h-36 w-36 rounded-2xl border border-slate-200 object-cover shadow-sm dark:border-slate-700" />
          <p class="text-xs text-slate-500 dark:text-slate-400">Así se verá tu foto de perfil en la barra superior y en tu cuenta.</p>
        </div>`,
        showCancelButton: true,
        confirmButtonText: 'Guardar foto',
        cancelButtonText: 'Cancelar',
        reverseButtons: true,
        customClass: {
          popup: 'kf-swal-popup',
          title: 'kf-swal-title',
          htmlContainer: 'kf-swal-html',
          confirmButton: 'kf-swal-confirm',
          cancelButton: 'kf-swal-cancel',
        },
      })

      if (!result.isConfirmed) return

      const res = await api.perfil.uploadAvatar(file)
      setUsuario(res.usuario)
      window.dispatchEvent(new Event('kf:user-updated'))
      showToast('Foto de perfil actualizada')
      renderPerfil(view)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo subir la foto.', 'error')
    } finally {
      URL.revokeObjectURL(previewUrl)
    }
  }

  avatarFileInput.addEventListener('change', () => {
    const file = avatarFileInput.files?.[0]
    avatarFileInput.value = ''
    if (file) void handleAvatarFile(file)
  })

  dropzone.addEventListener('click', (e) => {
    if ((e.target as HTMLElement).closest('#avatar-remove')) return
    avatarFileInput.click()
  })

  dropzone.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault()
      avatarFileInput.click()
    }
  })

  dropzone.addEventListener('dragover', (e) => {
    e.preventDefault()
    dropzone.classList.add('border-[var(--accent-color)]', 'bg-teal-50/40', 'dark:bg-teal-950/30')
  })

  dropzone.addEventListener('dragleave', () => {
    dropzone.classList.remove('border-[var(--accent-color)]', 'bg-teal-50/40', 'dark:bg-teal-950/30')
  })

  dropzone.addEventListener('drop', (e) => {
    e.preventDefault()
    dropzone.classList.remove('border-[var(--accent-color)]', 'bg-teal-50/40', 'dark:bg-teal-950/30')
    const file = e.dataTransfer?.files?.[0]
    if (file) void handleAvatarFile(file)
  })

  view.querySelector('#avatar-preview-btn')?.addEventListener('click', async () => {
    if (!user.avatar_url) {
      avatarFileInput.click()
      return
    }
    const res = await Swal.fire({
      title: esc(user.nombre),
      width: 'min(26rem, calc(100vw - 1.5rem))',
      html: `<div class="flex flex-col items-center gap-3 py-2">
        <img src="${esc(user.avatar_url)}" alt="${esc(user.nombre)}" class="h-52 w-52 rounded-2xl border border-slate-200 object-cover shadow dark:border-slate-700" />
      </div>`,
      showCancelButton: true,
      showDenyButton: true,
      confirmButtonText: 'Cambiar foto',
      denyButtonText: 'Quitar foto',
      cancelButtonText: 'Cerrar',
      customClass: {
        popup: 'kf-swal-popup',
        title: 'kf-swal-title',
        htmlContainer: 'kf-swal-html',
        confirmButton: 'kf-swal-confirm',
        denyButton: 'kf-swal-confirm-danger',
        cancelButton: 'kf-swal-cancel',
      },
    })

    if (res.isConfirmed) {
      avatarFileInput.click()
    } else if (res.isDenied) {
      try {
        const updated = await api.perfil.deleteAvatar()
        setUsuario(updated.usuario)
        window.dispatchEvent(new Event('kf:user-updated'))
        showToast('Foto eliminada')
        renderPerfil(view)
      } catch (err) {
        showToast(err instanceof Error ? err.message : 'No se pudo quitar la foto.', 'error')
      }
    }
  })

  view.querySelector('#avatar-remove')?.addEventListener('click', async () => {
    const ok = await confirmAction({
      title: '¿Quitar foto de perfil?',
      confirmText: 'Quitar',
      danger: true,
    })
    if (!ok) return
    try {
      const res = await api.perfil.deleteAvatar()
      setUsuario(res.usuario)
      window.dispatchEvent(new Event('kf:user-updated'))
      showToast('Foto eliminada')
      renderPerfil(view)
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudo quitar la foto.', 'error')
    }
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

  const loadSesiones = async (): Promise<void> => {
    const listEl = view.querySelector<HTMLElement>('#sesiones-list')
    if (!listEl) return
    try {
      const res = await api.sesiones.list()
      listEl.innerHTML = res.sesiones
        .map(
          (s) => `<div class="flex items-center justify-between gap-2 py-2">
            <div class="min-w-0">
              <p class="truncate font-medium text-slate-700 dark:text-slate-200">${esc(
                s.user_agent.slice(0, 64),
              )}</p>
              <p class="text-[11px] text-slate-400">Iniciada: ${esc(s.creado_en.slice(0, 10))}</p>
            </div>
            ${
              s.es_actual
                ? '<span class="badge-teal shrink-0">Este dispositivo</span>'
                : `<button type="button" data-del-session="${s.id}" class="btn-ghost shrink-0 px-2.5 py-1 text-[11px] text-rose-600 dark:text-rose-400">Cerrar</button>`
            }
          </div>`,
        )
        .join('')

      listEl.querySelectorAll<HTMLElement>('[data-del-session]').forEach((btn) => {
        btn.addEventListener('click', async () => {
          const sid = Number(btn.dataset.delSession)
          if (!(await confirmAction({ title: '¿Cerrar esta sesión?', danger: true }))) return
          try {
            await api.sesiones.revokeOne(sid)
            showToast('Sesión cerrada')
            void loadSesiones()
          } catch (err) {
            showToast(err instanceof Error ? err.message : 'No se pudo cerrar.', 'error')
          }
        })
      })
    } catch {
      listEl.innerHTML = '<p class="py-2 text-slate-400">No se pudieron cargar las sesiones.</p>'
    }
  }
  void loadSesiones()

  view.querySelector('#revoke-sessions-btn')?.addEventListener('click', async () => {
    const ok = await confirmAction({
      title: '¿Cerrar todas las demás sesiones?',
      text: 'Solo permanecerá abierta la sesión de este dispositivo.',
      confirmText: 'Cerrar otras sesiones',
      danger: true,
    })
    if (!ok) return
    try {
      const res = await api.sesiones.revokeOthers()
      showToast(`Se cerraron ${res.cerradas} sesión(es)`)
      void loadSesiones()
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'No se pudieron cerrar.', 'error')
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
