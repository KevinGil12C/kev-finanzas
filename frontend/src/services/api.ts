import type {
  Categoria,
  CategoriaPayload,
  LoginPayload,
  Movimiento,
  MovimientoPayload,
  MovimientosFiltros,
  PerfilUpdatePayload,
  RegisterPayload,
  Resumen,
  Usuario,
} from '../types'

const BASE_URL = import.meta.env.BASE_URL.endsWith('/')
  ? import.meta.env.BASE_URL
  : `${import.meta.env.BASE_URL}/`

const API_BASE = `${BASE_URL}api/`

export class ApiError extends Error {
  status: number

  constructor(message: string, status = 0) {
    super(message)
    this.name = 'ApiError'
    this.status = status
  }
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE'
  body?: unknown
  query?: Record<string, string | number | undefined | null>
  skipUnauthorizedEvent?: boolean
}

async function request<T>(endpoint: string, options: RequestOptions = {}): Promise<T> {
  const cleanEndpoint = endpoint.replace(/^\/+/, '')
  const url = new URL(`${API_BASE}${cleanEndpoint}`, window.location.origin)

  if (options.query) {
    for (const [key, value] of Object.entries(options.query)) {
      if (value !== undefined && value !== null && value !== '') {
        url.searchParams.set(key, String(value))
      }
    }
  }

  const headers: Record<string, string> = { Accept: 'application/json' }
  if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json'
  }

  let response: Response
  try {
    response = await fetch(url.toString(), {
      method: options.method ?? 'GET',
      credentials: 'include',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
    })
  } catch {
    throw new ApiError('No se pudo conectar con el servidor. Revisa tu conexión.', 0)
  }

  const text = await response.text()
  let parsed: unknown = null
  if (text) {
    try {
      parsed = JSON.parse(text)
    } catch {
      throw new ApiError('Respuesta inválida del servidor.', response.status)
    }
  }

  const payload = parsed as { ok?: boolean; error?: string } | null
  if (!response.ok || !payload || payload.ok === false) {
    const message = payload?.error ?? `Error ${response.status}`
    if (response.status === 401 && !options.skipUnauthorizedEvent) {
      window.dispatchEvent(new Event('kf:unauthorized'))
    }
    throw new ApiError(message, response.status)
  }

  return parsed as T
}

export const api = {
  auth: {
    register(payload: RegisterPayload): Promise<{ ok: true; usuario: Usuario }> {
      return request('auth/register', {
        method: 'POST',
        body: payload,
        skipUnauthorizedEvent: true,
      })
    },
    login(payload: LoginPayload): Promise<{ ok: true; usuario: Usuario }> {
      return request('auth/login', {
        method: 'POST',
        body: payload,
        skipUnauthorizedEvent: true,
      })
    },
    logout(): Promise<{ ok: true }> {
      return request('auth/logout', {
        method: 'POST',
        skipUnauthorizedEvent: true,
      })
    },
  },

  perfil: {
    get(skipUnauthorizedEvent = false): Promise<{ ok: true; usuario: Usuario }> {
      return request('perfil', { skipUnauthorizedEvent })
    },
    update(payload: PerfilUpdatePayload): Promise<{ ok: true; usuario: Usuario }> {
      return request('perfil', { method: 'PUT', body: payload })
    },
  },

  categorias: {
    list(): Promise<{ ok: true; categorias: Categoria[] }> {
      return request('categorias')
    },
    get(
      id: number,
    ): Promise<{
      ok: true
      categoria: Categoria
      porcentaje: number
      movimientos: Movimiento[]
    }> {
      return request(`categorias/${id}`)
    },
    create(payload: CategoriaPayload): Promise<{ ok: true; categoria: Categoria }> {
      return request('categorias', { method: 'POST', body: payload })
    },
    update(id: number, payload: Partial<CategoriaPayload>): Promise<{ ok: true; categoria: Categoria }> {
      return request(`categorias/${id}`, { method: 'PUT', body: payload })
    },
    remove(id: number): Promise<{ ok: true }> {
      return request(`categorias/${id}`, { method: 'DELETE' })
    },
  },

  movimientos: {
    list(
      filters: MovimientosFiltros = {},
    ): Promise<{
      ok: true
      movimientos: Movimiento[]
      total: number
      totales: { ingresos: number; egresos: number }
      limit: number
      offset: number
      periodos: string[]
    }> {
      const query: Record<string, string | number | undefined> = {}
      for (const [key, value] of Object.entries(filters)) {
        if (value !== undefined && value !== null && value !== '') {
          query[key] = value
        }
      }
      return request('movimientos', { query })
    },
    get(id: number): Promise<{ ok: true; movimiento: Movimiento }> {
      return request(`movimientos/${id}`)
    },
    create(payload: MovimientoPayload): Promise<{ ok: true; movimiento: Movimiento }> {
      return request('movimientos', { method: 'POST', body: payload })
    },
    update(id: number, payload: MovimientoPayload): Promise<{ ok: true; movimiento: Movimiento }> {
      return request(`movimientos/${id}`, { method: 'PUT', body: payload })
    },
    remove(id: number): Promise<{ ok: true }> {
      return request(`movimientos/${id}`, { method: 'DELETE' })
    },
  },

  resumen(periodo: string): Promise<Resumen & { ok: true }> {
    return request('resumen', { query: { periodo } })
  },
}
