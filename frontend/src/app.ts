import { MaterialIcon, type MaterialIconName } from './components/MaterialIcon'
import { openMovimientoModal } from './components/movimiento-modal'
import { BASE_PATH, navigate, parseRoute, routeHref, type ParsedRoute } from './router'
import { api } from './services/api'
import { applyTheme, setUsuario, state } from './state'
import { currentTheme, themeIcon } from './ui'
import { esc } from './utils'
import { confirmAction, showToast } from './utils/alerts'
import { renderCategoriaDetail } from './views/categoria-detail'
import { renderCategorias } from './views/categorias'
import { renderDashboard } from './views/dashboard'
import { renderLogin } from './views/login'
import { renderMovimientoDetail } from './views/movimiento-detail'
import { renderMovimientos } from './views/movimientos'
import { renderPerfil } from './views/perfil'

type NavKey = 'dashboard' | 'movimientos' | 'categorias' | 'perfil'

function navItem(route: NavKey, label: string, iconName: MaterialIconName): string {
  return `<a
    href="${routeHref(route)}"
    data-nav="${route}"
    class="nav-item flex flex-1 flex-col items-center gap-1 px-2 py-2.5 text-[10px] font-medium md:flex-row md:gap-2 md:rounded-xl md:px-3 md:text-xs"
  >
    ${MaterialIcon(iconName, 'text-[20px]')}
    <span>${label}</span>
  </a>`
}

function shellHtml(): string {
  const user = state.usuario
  const initials = (user?.nombre || 'KF')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')

  return `<div class="flex min-h-screen flex-col">
    <header class="sticky top-0 z-40 border-b border-slate-200/80 bg-slate-50/90 backdrop-blur dark:border-slate-800 dark:bg-slate-950/90">
      <div class="mx-auto flex h-14 w-full max-w-5xl items-center justify-between gap-3 px-4 sm:px-6">
        <a href="${routeHref('dashboard')}" class="flex items-center gap-2.5">
          <img src="/finanzas/favicon.svg" alt="" class="h-8 w-8 rounded-lg" />
          <div class="leading-tight">
            <p class="text-sm font-semibold tracking-tight">KevFinanzas</p>
            <p class="text-[10px] uppercase tracking-[0.16em] text-slate-400">Control personal</p>
          </div>
        </a>
        <div class="flex items-center gap-1.5">
          <a href="${routeHref('perfil')}" class="hidden items-center gap-2 rounded-full border border-slate-200 bg-white py-1 pl-1 pr-2.5 text-xs font-medium transition hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800 sm:inline-flex">
            <span class="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white" style="background-color: ${esc(
              user?.avatar_color || '#0F766E',
            )}">${esc(initials)}</span>
            <span class="max-w-[110px] truncate">${esc(user?.nombre || '')}</span>
          </a>
          <button type="button" id="theme-toggle" class="icon-btn" aria-label="Cambiar tema">${themeIcon()}</button>
          <button type="button" id="logout-header-btn" class="icon-btn" aria-label="Cerrar sesión">${MaterialIcon(
            'logout',
            'text-[20px]',
          )}</button>
        </div>
      </div>
    </header>

    <main id="view" class="mx-auto w-full max-w-5xl flex-1 px-4 pb-32 pt-5 sm:px-6"></main>

    <nav class="fixed inset-x-0 bottom-0 z-40 border-t border-slate-200 bg-white/95 pb-[env(safe-area-inset-bottom)] backdrop-blur dark:border-slate-800 dark:bg-slate-950/95 md:bottom-5 md:left-1/2 md:w-auto md:-translate-x-1/2 md:rounded-2xl md:border md:shadow-soft">
      <div class="mx-auto flex w-full max-w-5xl items-stretch justify-around md:gap-1 md:px-2">
        ${navItem('dashboard', 'Dashboard', 'dashboard')}
        ${navItem('movimientos', 'Movimientos', 'receipt_long')}
        ${navItem('categorias', 'Categorías', 'category')}
        ${navItem('perfil', 'Perfil', 'person')}
      </div>
    </nav>

    <button
      type="button"
      id="fab"
      style="background-color: var(--accent-color)"
      class="fixed bottom-[calc(4.5rem_+_env(safe-area-inset-bottom))] right-4 z-40 flex h-14 w-14 items-center justify-center rounded-full text-white shadow-lg transition hover:brightness-95 active:scale-95 md:bottom-28 md:right-8"
      aria-label="Nuevo movimiento"
    >${MaterialIcon('add', 'text-[28px]')}</button>
  </div>`
}

function setActiveNav(route: ParsedRoute): void {
  const activeKey: NavKey =
    route.name === 'movimiento-detail'
      ? 'movimientos'
      : route.name === 'categoria-detail'
        ? 'categorias'
        : route.name === 'login'
          ? 'dashboard'
          : route.name

  document.querySelectorAll<HTMLElement>('[data-nav]').forEach((node) => {
    node.dataset.active = node.dataset.nav === activeKey ? 'true' : 'false'
  })
}

function bindShell(app: HTMLElement): void {
  app.querySelector('#theme-toggle')?.addEventListener('click', (event) => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark'
    applyTheme(next)
    ;(event.currentTarget as HTMLElement).innerHTML = themeIcon(next)
    if (state.usuario) {
      void api.perfil.update({ tema_preferido: next }).catch(() => {
        /* silencioso si falla */
      })
    }
  })

  app.querySelector('#logout-header-btn')?.addEventListener('click', async () => {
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
      /* sin red */
    }
    setUsuario(null)
    showToast('Sesión cerrada', 'info')
    navigate('login', true)
  })

  app.querySelector('#fab')?.addEventListener('click', () => {
    void openMovimientoModal().catch((error) => {
      showToast(error instanceof Error ? error.message : 'No se pudo abrir el formulario.', 'error')
    })
  })
}

let globalBound = false

function bindGlobal(): void {
  if (globalBound) return
  globalBound = true

  window.addEventListener('popstate', () => {
    void renderRoute()
  })

  window.addEventListener('kf:navigate', () => {
    void renderRoute()
  })

  document.addEventListener('click', (event) => {
    const anchor = (event.target as HTMLElement).closest<HTMLAnchorElement>('a[href]')
    if (!anchor) return
    if (anchor.target === '_blank' || anchor.hasAttribute('download')) return

    const href = anchor.getAttribute('href') || ''
    if (!href.startsWith(BASE_PATH)) return

    event.preventDefault()
    const subpath = href.slice(BASE_PATH.length).replace(/^\/+/, '')
    navigate(subpath)
  })

  window.addEventListener('kf:data-changed', () => {
    state.categoriasLoaded = false
    void renderRoute()
  })

  window.addEventListener('kf:reload', () => {
    void renderRoute()
  })

  window.addEventListener('kf:unauthorized', () => {
    setUsuario(null)
    document.querySelectorAll('[data-kf-overlay]').forEach((node) => node.remove())
    document.body.style.overflow = ''
    navigate('login', true)
  })
}

async function renderRoute(): Promise<void> {
  const app = document.getElementById('app')
  if (!app) return

  const route = parseRoute()

  if (!state.usuario) {
    if (route.name !== 'login') {
      window.history.replaceState({}, '', routeHref('login'))
    }
    renderLogin(app)
    return
  }

  if (route.name === 'login') {
    window.history.replaceState({}, '', routeHref('dashboard'))
    return renderRoute()
  }

  let view = document.getElementById('view')
  if (!view) {
    app.innerHTML = shellHtml()
    bindShell(app)
    view = document.getElementById('view')
  }
  if (!view) return

  setActiveNav(route)

  try {
    if (route.name === 'dashboard') await renderDashboard(view)
    else if (route.name === 'movimientos') await renderMovimientos(view)
    else if (route.name === 'movimiento-detail') await renderMovimientoDetail(view, route.id)
    else if (route.name === 'categorias') await renderCategorias(view)
    else if (route.name === 'categoria-detail') await renderCategoriaDetail(view, route.id)
    else if (route.name === 'perfil') renderPerfil(view)
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'No se pudo cargar la vista.', 'error')
  }
}

export async function boot(): Promise<void> {
  bindGlobal()

  const app = document.getElementById('app')
  if (!app) return

  app.innerHTML = `<div class="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
    <div class="flex flex-col items-center gap-3 text-slate-400">
      <img src="/finanzas/favicon.svg" alt="" class="h-10 w-10 animate-pulse rounded-xl" />
      <p class="text-xs font-medium">Cargando KevFinanzas…</p>
    </div>
  </div>`

  try {
    const res = await api.perfil.get(true)
    setUsuario(res.usuario)
  } catch {
    setUsuario(null)
  }

  await renderRoute()
}
