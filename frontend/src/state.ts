import { api } from './services/api'
import type { Categoria, TemaPreferido, Usuario } from './types'

const PERIODO_KEY = 'kf_periodo'
const QUINCENA_KEY = 'kf_quincena'
const THEME_KEY = 'kf_theme'
const ACCENT_KEY = 'kf_accent'
const PRIVACY_KEY = 'kf_privacy'

function readStorage(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) || fallback
  } catch {
    return fallback
  }
}

export const state = {
  usuario: null as Usuario | null,
  periodo: readStorage(PERIODO_KEY, 'all'),
  quincena: readStorage(QUINCENA_KEY, 'all'),
  privacyMode: readStorage(PRIVACY_KEY, '0') === '1',
  categorias: [] as Categoria[],
  categoriasLoaded: false,
}

export function setQuincena(quincena: string): void {
  state.quincena = quincena
  try {
    localStorage.setItem(QUINCENA_KEY, quincena)
  } catch {
    /* almacenamiento no disponible */
  }
}

export function setPrivacyMode(enabled: boolean): void {
  state.privacyMode = enabled
  document.documentElement.classList.toggle('kf-privacy', enabled)
  try {
    localStorage.setItem(PRIVACY_KEY, enabled ? '1' : '0')
  } catch {
    /* almacenamiento no disponible */
  }
}

export function setUsuario(usuario: Usuario | null): void {
  state.usuario = usuario
  if (usuario) {
    applyTheme(usuario.tema_preferido)
    applyAccentColor(usuario.color_acento)
  } else {
    state.categorias = []
    state.categoriasLoaded = false
  }
}

export function setPeriodo(periodo: string): void {
  state.periodo = periodo
  try {
    localStorage.setItem(PERIODO_KEY, periodo)
  } catch {
    /* almacenamiento no disponible */
  }
}

export function applyTheme(theme: TemaPreferido): void {
  const prefersDark = window.matchMedia('(prefers-color-scheme: dark)').matches
  const isDark = theme === 'dark' || (theme === 'system' && prefersDark)
  document.documentElement.classList.toggle('dark', isDark)
  try {
    localStorage.setItem(THEME_KEY, theme)
  } catch {
    /* almacenamiento no disponible */
  }
}

export function applyAccentColor(hex: string): void {
  const clean = /^#[0-9A-Fa-f]{6}$/.test(hex) ? hex : '#0F766E'
  document.documentElement.style.setProperty('--accent-color', clean)
  try {
    localStorage.setItem(ACCENT_KEY, clean)
  } catch {
    /* almacenamiento no disponible */
  }
}

export async function loadCategorias(force = false): Promise<Categoria[]> {
  if (state.categoriasLoaded && !force) return state.categorias

  const response = await api.categorias.list()
  state.categorias = response.categorias
  state.categoriasLoaded = true

  return state.categorias
}

export function activeCategorias(tipo?: 'ingreso' | 'egreso'): Categoria[] {
  return state.categorias.filter(
    (categoria) => categoria.activa && (tipo === undefined || categoria.tipo === tipo),
  )
}

export function findCategoria(id: number | null): Categoria | undefined {
  if (id === null) return undefined
  return state.categorias.find((categoria) => categoria.id === id)
}
