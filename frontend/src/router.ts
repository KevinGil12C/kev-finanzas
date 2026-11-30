export type ParsedRoute =
  | { name: 'dashboard' }
  | { name: 'movimientos' }
  | { name: 'movimiento-detail'; id: number }
  | { name: 'plan' }
  | { name: 'categorias' }
  | { name: 'categoria-detail'; id: number }
  | { name: 'perfil' }
  | { name: 'login' }
  | { name: 'reset-password' }

export const BASE_PATH = import.meta.env.BASE_URL.replace(/\/+$/, '') || '/finanzas'

export function routeHref(subpath: string): string {
  const clean = subpath.replace(/^\/+/, '')
  return clean ? `${BASE_PATH}/${clean}` : `${BASE_PATH}/`
}

export function parseRoute(pathname = window.location.pathname): ParsedRoute {
  let rel = pathname
  if (rel.startsWith(BASE_PATH)) {
    rel = rel.slice(BASE_PATH.length)
  }
  rel = '/' + rel.replace(/^\/+|\/+$/g, '')

  if (rel === '/' || rel === '/dashboard') {
    return { name: 'dashboard' }
  }
  if (rel === '/login') {
    return { name: 'login' }
  }
  if (rel === '/reset-password') {
    return { name: 'reset-password' }
  }
  if (rel === '/perfil') {
    return { name: 'perfil' }
  }
  if (rel === '/plan') {
    return { name: 'plan' }
  }
  if (rel === '/movimientos') {
    return { name: 'movimientos' }
  }
  const movMatch = rel.match(/^\/movimientos\/(\d+)$/)
  if (movMatch) {
    return { name: 'movimiento-detail', id: Number(movMatch[1]) }
  }
  if (rel === '/categorias') {
    return { name: 'categorias' }
  }
  const catMatch = rel.match(/^\/categorias\/(\d+)$/)
  if (catMatch) {
    return { name: 'categoria-detail', id: Number(catMatch[1]) }
  }

  return { name: 'dashboard' }
}

export function navigate(subpath: string, replace = false): void {
  const target = routeHref(subpath)
  if (window.location.pathname !== target) {
    if (replace) {
      window.history.replaceState({}, '', target)
    } else {
      window.history.pushState({}, '', target)
    }
  }
  window.dispatchEvent(new Event('kf:navigate'))
}
