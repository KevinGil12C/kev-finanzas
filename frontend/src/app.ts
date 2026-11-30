import { MaterialIcon, type MaterialIconName } from './components/MaterialIcon'
import { openMovimientoModal } from './components/movimiento-modal'
import { BASE_PATH, navigate, parseRoute, routeHref, type ParsedRoute } from './router'
import { api } from './services/api'
import { applyTheme, setPrivacyMode, setUsuario, state } from './state'
import { currentTheme, themeIcon } from './ui'
import { esc } from './utils'
import { confirmAction, showToast } from './utils/alerts'
import { renderCategoriaDetail } from './views/categoria-detail'
import { renderCategorias } from './views/categorias'
import { renderDashboard } from './views/dashboard'
import { renderLogin, renderResetPassword } from './views/login'
import { renderMovimientoDetail } from './views/movimiento-detail'
import { renderMovimientos } from './views/movimientos'
import { renderPerfil } from './views/perfil'
import { renderPlan } from './views/plan'

type NavKey = 'dashboard' | 'movimientos' | 'plan' | 'categorias' | 'perfil'

function navItem(route: NavKey, label: string, iconName: MaterialIconName): string {
  return `<a
    href="${routeHref(route)}"
    data-nav="${route}"
    class="nav-item flex min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-1 py-1.5 text-[10px] font-semibold"
  >
    ${MaterialIcon(iconName, 'text-[19px]')}
    <span class="max-w-full truncate">${label}</span>
  </a>`
}

function desktopNavItem(route: NavKey, label: string, iconName: MaterialIconName): string {
  return `<a
    href="${routeHref(route)}"
    data-nav="${route}"
    class="sidebar-nav-item"
  >
    ${MaterialIcon(iconName, 'text-[20px]')}
    <span>${label}</span>
  </a>`
}

function renderHeaderUser(): string {
  const user = state.usuario
  const initials = (user?.nombre || 'KF')
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? '')
    .join('')

  const avatarHtml = user?.avatar_url
    ? `<img src="${esc(user.avatar_url)}" alt="${esc(user.nombre)}" class="h-6 w-6 rounded-full object-cover" />`
    : `<span class="flex h-6 w-6 items-center justify-center rounded-full text-[10px] font-bold text-white" style="background-color: ${esc(
        user?.avatar_color || '#0F766E',
      )}">${esc(initials)}</span>`

  return `${avatarHtml}<span class="hidden max-w-[110px] truncate sm:inline">${esc(user?.nombre || '')}</span>`
}

function shellHtml(): string {
  return `<div class="flex min-h-screen flex-col bg-[#F8FAFC] dark:bg-slate-950 md:pl-64">
    <!-- Sidebar fijo para escritorio -->
    <aside class="hidden md:fixed md:inset-y-0 md:left-0 md:z-40 md:flex md:w-64 md:flex-col md:border-r md:border-slate-200/80 md:bg-white/85 md:backdrop-blur-xl dark:md:border-slate-800/80 dark:md:bg-slate-900/80">
      <div class="flex h-16 items-center gap-3 border-b border-slate-200/70 px-5 dark:border-slate-800/70">
        <a href="${routeHref('dashboard')}" class="flex items-center gap-2.5">
          <img src="/finanzas/favicon.svg" alt="" class="h-8 w-8 rounded-xl shadow-sm" />
          <div>
            <p class="text-sm font-semibold tracking-tight leading-none">KevFinanzas</p>
            <p class="mt-1 text-[10px] text-slate-400">Control personal</p>
          </div>
        </a>
      </div>

      <div class="p-4">
        <button type="button" id="desktop-new-btn" class="btn-primary w-full py-2.5 text-xs">
          ${MaterialIcon('add', 'text-[18px]')}
          <span>Nuevo movimiento</span>
        </button>
      </div>

      <nav aria-label="Navegación escritorio" class="flex-1 space-y-1 px-3">
        ${desktopNavItem('dashboard', 'Resumen', 'dashboard')}
        ${desktopNavItem('movimientos', 'Movimientos', 'receipt_long')}
        ${desktopNavItem('plan', 'Plan y metas', 'savings')}
        ${desktopNavItem('categorias', 'Categorías', 'category')}
        ${desktopNavItem('perfil', 'Mi perfil', 'person')}
      </nav>

      <div class="space-y-3 border-t border-slate-200/70 p-4 dark:border-slate-800/70">
        <a id="sidebar-profile-link" href="${routeHref('perfil')}" class="flex items-center gap-2.5 rounded-xl border border-slate-200/70 bg-slate-50/70 p-2 text-xs font-medium transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-800/50 dark:hover:bg-slate-800">
          ${renderHeaderUser()}
        </a>
        <div class="grid grid-cols-3 gap-1 rounded-xl bg-slate-100/80 p-1 dark:bg-slate-800/60">
          <button type="button" id="sidebar-privacy-toggle" class="icon-btn w-full" title="Ocultar o mostrar montos" aria-label="Ocultar o mostrar montos">${MaterialIcon(
            state.privacyMode ? 'visibility_off' : 'visibility',
            'text-[18px]',
          )}</button>
          <button type="button" id="sidebar-theme-toggle" class="icon-btn w-full" title="Cambiar tema" aria-label="Cambiar tema">${themeIcon()}</button>
          <button type="button" id="sidebar-logout-btn" class="icon-btn w-full text-rose-500 hover:text-rose-600" title="Cerrar sesión" aria-label="Cerrar sesión">${MaterialIcon(
            'logout',
            'text-[18px]',
          )}</button>
        </div>
      </div>
    </aside>

    <!-- Header móvil (sin cambios en móvil) -->
    <header class="sticky top-0 z-40 border-b border-slate-200/70 bg-white/80 backdrop-blur-xl dark:border-slate-800/70 dark:bg-slate-950/80 md:hidden">
      <div class="mx-auto flex h-14 w-full items-center justify-between gap-3 px-4">
        <a href="${routeHref('dashboard')}" class="flex items-center gap-2.5 shrink-0">
          <img src="/finanzas/favicon.svg" alt="" class="h-7 w-7 rounded-lg" />
          <span class="text-sm font-semibold tracking-tight">KevFinanzas</span>
        </a>
        <div class="flex items-center gap-1.5">
          <a id="header-profile-link" href="${routeHref('perfil')}" aria-label="Mi perfil" class="inline-flex items-center gap-2 rounded-full border border-slate-200/90 bg-slate-50/80 p-1 text-xs font-medium transition hover:bg-slate-100 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800">
            ${renderHeaderUser()}
          </a>
          <button type="button" id="privacy-toggle" class="icon-btn" aria-label="Ocultar o mostrar montos">${MaterialIcon(
            state.privacyMode ? 'visibility_off' : 'visibility',
            'text-[20px]',
          )}</button>
          <button type="button" id="theme-toggle" class="icon-btn" aria-label="Cambiar tema">${themeIcon()}</button>
          <button type="button" id="logout-header-btn" class="icon-btn" aria-label="Cerrar sesión">${MaterialIcon(
            'logout',
            'text-[20px]',
          )}</button>
        </div>
      </div>
    </header>

    <main id="view" class="mx-auto w-full max-w-5xl flex-1 px-4 pb-32 pt-5 sm:px-6 md:max-w-7xl md:px-10 md:py-8"></main>

    <!-- Dock Liquid Glass móvil (sin cambios en móvil) -->
    <nav aria-label="Navegación móvil" class="liquid-glass-nav fixed inset-x-3 bottom-[max(0.75rem,env(safe-area-inset-bottom))] z-40 rounded-3xl p-1.5 md:hidden">
      <div class="flex w-full items-stretch justify-around gap-1">
        ${navItem('dashboard', 'Resumen', 'dashboard')}
        ${navItem('movimientos', 'Movimientos', 'receipt_long')}
        ${navItem('plan', 'Plan', 'savings')}
        ${navItem('categorias', 'Categorías', 'category')}
        ${navItem('perfil', 'Perfil', 'person')}
      </div>
    </nav>

    <button
      type="button"
      id="fab"
      style="background-color: var(--accent-color); box-shadow: inset 0 1px 0 rgba(255,255,255,0.35), 0 10px 24px -6px rgb(15 23 42 / 0.35);"
      class="fixed bottom-[calc(5.25rem_+_env(safe-area-inset-bottom))] right-4 z-40 flex h-14 w-14 items-center justify-center rounded-2xl text-white backdrop-blur-md transition hover:brightness-95 active:scale-95 md:hidden"
      aria-label="Nuevo movimiento"
    >${MaterialIcon('add', 'text-[26px]')}</button>
  </div>`
}

function setActiveNav(route: ParsedRoute): void {
  const activeKey: NavKey =
    route.name === 'movimiento-detail'
      ? 'movimientos'
      : route.name === 'categoria-detail'
        ? 'categorias'
        : route.name === 'login' || route.name === 'reset-password'
          ? 'dashboard'
          : route.name

  document.querySelectorAll<HTMLElement>('[data-nav]').forEach((node) => {
    node.dataset.active = node.dataset.nav === activeKey ? 'true' : 'false'
  })
}

function bindShell(app: HTMLElement): void {
  const handlePrivacy = (): void => {
    const next = !state.privacyMode
    setPrivacyMode(next)
    const iconHtml = MaterialIcon(next ? 'visibility_off' : 'visibility', 'text-[20px]')
    const btn1 = app.querySelector<HTMLElement>('#privacy-toggle')
    const btn2 = app.querySelector<HTMLElement>('#sidebar-privacy-toggle')
    if (btn1) btn1.innerHTML = iconHtml
    if (btn2) btn2.innerHTML = iconHtml
  }

  const handleTheme = (): void => {
    const next = currentTheme() === 'dark' ? 'light' : 'dark'
    applyTheme(next)
    const iconHtml = themeIcon(next)
    const btn1 = app.querySelector<HTMLElement>('#theme-toggle')
    const btn2 = app.querySelector<HTMLElement>('#sidebar-theme-toggle')
    if (btn1) btn1.innerHTML = iconHtml
    if (btn2) btn2.innerHTML = iconHtml
    if (state.usuario) {
      void api.perfil.update({ tema_preferido: next }).catch(() => {
        /* silencioso si falla */
      })
    }
  }

  const handleLogout = async (): Promise<void> => {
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
  }

  app.querySelector('#privacy-toggle')?.addEventListener('click', handlePrivacy)
  app.querySelector('#sidebar-privacy-toggle')?.addEventListener('click', handlePrivacy)
  app.querySelector('#theme-toggle')?.addEventListener('click', handleTheme)
  app.querySelector('#sidebar-theme-toggle')?.addEventListener('click', handleTheme)
  app.querySelector('#logout-header-btn')?.addEventListener('click', () => void handleLogout())
  app.querySelector('#sidebar-logout-btn')?.addEventListener('click', () => void handleLogout())

  const openNew = (): void => {
    void openMovimientoModal().catch((error) => {
      showToast(error instanceof Error ? error.message : 'No se pudo abrir el formulario.', 'error')
    })
  }

  app.querySelector('#fab')?.addEventListener('click', openNew)
  app.querySelector('#desktop-new-btn')?.addEventListener('click', openNew)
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

  window.addEventListener('kf:user-updated', () => {
    const profileLink = document.getElementById('header-profile-link')
    const sidebarLink = document.getElementById('sidebar-profile-link')
    const html = renderHeaderUser()
    if (profileLink) profileLink.innerHTML = html
    if (sidebarLink) sidebarLink.innerHTML = html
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

  if (route.name === 'reset-password') {
    renderResetPassword(app)
    return
  }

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

  const titles: Record<ParsedRoute['name'], string> = {
    dashboard: 'Resumen — KevFinanzas',
    movimientos: 'Movimientos — KevFinanzas',
    'movimiento-detail': 'Detalle de movimiento — KevFinanzas',
    plan: 'Plan y metas — KevFinanzas',
    categorias: 'Categorías — KevFinanzas',
    'categoria-detail': 'Detalle de categoría — KevFinanzas',
    perfil: 'Mi perfil — KevFinanzas',
    login: 'Iniciar sesión — KevFinanzas',
    'reset-password': 'Restablecer acceso — KevFinanzas',
  }
  document.title = titles[route.name] || 'KevFinanzas'

  try {
    if (route.name === 'dashboard') await renderDashboard(view)
    else if (route.name === 'movimientos') await renderMovimientos(view)
    else if (route.name === 'movimiento-detail') await renderMovimientoDetail(view, route.id)
    else if (route.name === 'plan') await renderPlan(view)
    else if (route.name === 'categorias') await renderCategorias(view)
    else if (route.name === 'categoria-detail') await renderCategoriaDetail(view, route.id)
    else if (route.name === 'perfil') renderPerfil(view)
  } catch (error) {
    showToast(error instanceof Error ? error.message : 'No se pudo cargar la vista.', 'error')
  }
}

export async function boot(): Promise<void> {
  setPrivacyMode(state.privacyMode)
  bindGlobal()

  const app = document.getElementById('app')
  if (!app) return

  app.innerHTML = `<div class="flex min-h-screen items-center justify-center bg-slate-50 dark:bg-slate-950">
    <div class="flex flex-col items-center gap-3 text-slate-400">
      <img src="/finanzas/favicon.svg" alt="" class="h-10 w-10 animate-pulse rounded-xl" />
      <p class="text-xs font-medium">Cargando KevFinanzas…</p>
    </div>
  </div>`

  if (parseRoute().name === 'reset-password') {
    await renderRoute()
    return
  }

  try {
    const res = await api.perfil.get(true)
    setUsuario(res.usuario)
  } catch {
    setUsuario(null)
  }

  await renderRoute()
}
