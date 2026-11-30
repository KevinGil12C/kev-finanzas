import { MaterialIcon, type MaterialIconName } from './components/MaterialIcon'
import { esc } from './utils'
import { showToast } from './utils/alerts'

export type Theme = 'light' | 'dark'

const THEME_KEY = 'kf_theme'

export function currentTheme(): Theme {
  return document.documentElement.classList.contains('dark') ? 'dark' : 'light'
}

export function setTheme(theme: Theme): void {
  document.documentElement.classList.toggle('dark', theme === 'dark')
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    /* almacenamiento no disponible */
  }
}

export function toggleTheme(): Theme {
  const next: Theme = currentTheme() === 'dark' ? 'light' : 'dark'
  setTheme(next)
  return next
}

export function themeIcon(theme = currentTheme()): string {
  return MaterialIcon(theme === 'dark' ? 'light_mode' : 'dark_mode', 'text-[20px]')
}

export function toast(message: string, type: 'success' | 'error' | 'info' = 'success'): void {
  showToast(message, type)
}

export interface OverlayHandle {
  overlay: HTMLElement
  close: () => void
}

export function openOverlay(panelHtml: string): OverlayHandle {
  const previousFocus = document.activeElement as HTMLElement | null
  const overlay = document.createElement('div')
  overlay.className =
    'fixed inset-0 z-[80] flex items-end justify-center bg-slate-950/60 backdrop-blur-sm sm:items-center sm:p-4'
  overlay.setAttribute('role', 'dialog')
  overlay.setAttribute('aria-modal', 'true')
  overlay.dataset.kfOverlay = 'true'
  overlay.innerHTML = panelHtml
  document.body.appendChild(overlay)

  const previousOverflow = document.body.style.overflow
  document.body.style.overflow = 'hidden'

  function close(): void {
    overlay.remove()
    document.body.style.overflow = previousOverflow
    document.removeEventListener('keydown', onKey)
    if (previousFocus && typeof previousFocus.focus === 'function') {
      previousFocus.focus()
    }
  }

  const onKey = (event: KeyboardEvent): void => {
    if (event.key === 'Escape') close()
  }

  document.addEventListener('keydown', onKey)
  overlay.addEventListener('click', (event) => {
    if (event.target === overlay) close()
  })

  overlay.querySelectorAll<HTMLElement>('[data-close]').forEach((node) => {
    node.addEventListener('click', close)
  })

  return { overlay, close }
}

export function emptyState(
  title: string,
  subtitle: string,
  iconName: MaterialIconName = 'account_balance_wallet',
): string {
  return `
    <div class="flex flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-slate-300 bg-white/60 px-6 py-12 text-center dark:border-slate-700 dark:bg-slate-900/40">
      <span class="flex h-12 w-12 items-center justify-center rounded-full bg-slate-100 text-slate-400 dark:bg-slate-800 dark:text-slate-500">${MaterialIcon(
        iconName,
        'text-[24px]',
      )}</span>
      <div>
        <p class="text-sm font-semibold text-slate-700 dark:text-slate-200">${title}</p>
        <p class="mt-1 text-xs text-slate-500 dark:text-slate-400">${subtitle}</p>
      </div>
    </div>`
}

export function renderError(container: HTMLElement, message: string): void {
  container.innerHTML = `
    <div class="card flex flex-col items-center gap-3 p-8 text-center">
      <span class="flex h-11 w-11 items-center justify-center rounded-full bg-rose-50 text-rose-600 dark:bg-rose-950/60 dark:text-rose-300">${MaterialIcon(
        'warning',
        'text-[22px]',
      )}</span>
      <div>
        <p class="text-sm font-semibold">No se pudieron cargar los datos</p>
        <p class="mt-1 max-w-md text-xs text-slate-500 dark:text-slate-400">${esc(message)}</p>
      </div>
      <button type="button" data-retry class="btn-primary mt-1">${MaterialIcon(
        'refresh',
        'text-[18px]',
      )} Reintentar</button>
    </div>`
  container.querySelector('[data-retry]')?.addEventListener('click', () => {
    window.dispatchEvent(new Event('kf:reload'))
  })
}

export function skeletonCards(count = 4): string {
  return `<div class="grid grid-cols-2 gap-3 lg:grid-cols-4">${Array.from(
    { length: count },
    () => '<div class="h-24 animate-pulse rounded-2xl bg-slate-200/70 dark:bg-slate-800/70"></div>',
  ).join('')}</div>`
}

export function skeletonPanel(height = 'h-40'): string {
  return `<div class="card ${height} animate-pulse bg-slate-100/80 dark:bg-slate-900"></div>`
}

export function spinner(className = 'h-4 w-4'): string {
  return `<svg class="${className} animate-spin" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-opacity=".2" stroke-width="3"/><path d="M21 12a9 9 0 0 0-9-9" stroke="currentColor" stroke-width="3" stroke-linecap="round"/></svg>`
}

export function must<T extends Element>(root: ParentNode, selector: string): T {
  const element = root.querySelector<T>(selector)
  if (!element) throw new Error(`Elemento no encontrado: ${selector}`)
  return element
}
