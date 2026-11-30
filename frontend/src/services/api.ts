import type {
  Categoria,
  CategoriaPayload,
  LoginPayload,
  MedioPago,
  MetaAhorro,
  Movimiento,
  MovimientoPayload,
  MovimientosFiltros,
  PerfilUpdatePayload,
  PlantillaMovimiento,
  Recurrente,
  RegisterPayload,
  Resumen,
  SesionInfo,
  Tipo,
  Transferencia,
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
  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), 15000)
  try {
    response = await fetch(url.toString(), {
      method: options.method ?? 'GET',
      credentials: 'include',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: controller.signal,
    })
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new ApiError('Tiempo de espera agotado al conectar con el servidor.', 0)
    }
    throw new ApiError('No se pudo conectar con el servidor. Revisa tu conexión.', 0)
  } finally {
    window.clearTimeout(timer)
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
    forgotPassword(email: string): Promise<{ ok: true; message: string }> {
      return request('auth/forgot-password', {
        method: 'POST',
        body: { email },
        skipUnauthorizedEvent: true,
      })
    },
    resetPassword(token: string, pin_nuevo: string, cerrar_sesiones = true): Promise<{ ok: true; message: string }> {
      return request('auth/reset-password', {
        method: 'POST',
        body: { token, pin_nuevo, cerrar_sesiones },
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
    async uploadAvatar(file: File): Promise<{ ok: true; usuario: Usuario }> {
      const form = new FormData()
      form.append('avatar', file)
      let response: Response
      try {
        response = await fetch(new URL(`${API_BASE}perfil/avatar`, window.location.origin).toString(), {
          method: 'POST',
          credentials: 'include',
          body: form,
        })
      } catch {
        throw new ApiError('No se pudo conectar con el servidor.', 0)
      }
      const payload = (await response.json().catch(() => null)) as
        | ({ ok: true; usuario: Usuario } | { ok: false; error?: string })
        | null
      if (!response.ok || !payload || !payload.ok) {
        throw new ApiError((payload as { error?: string } | null)?.error ?? `Error ${response.status}`, response.status)
      }
      return payload as { ok: true; usuario: Usuario }
    },
    deleteAvatar(): Promise<{ ok: true; usuario: Usuario }> {
      return request('perfil/avatar', { method: 'DELETE' })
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
      has_more: boolean
      next_cursor: string | null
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
    plantillas(): Promise<{ ok: true; plantillas: PlantillaMovimiento[] }> {
      return request('movimientos/plantillas')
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
    async uploadComprobante(id: number, file: File): Promise<{ ok: true; movimiento: Movimiento }> {
      const form = new FormData()
      form.append('comprobante', file)
      const response = await fetch(
        new URL(`${API_BASE}movimientos/${id}/comprobante`, window.location.origin).toString(),
        { method: 'POST', credentials: 'include', body: form },
      )
      const payload = (await response.json().catch(() => null)) as
        | ({ ok: true; movimiento: Movimiento } | { ok: false; error?: string })
        | null
      if (!response.ok || !payload || !payload.ok) {
        throw new ApiError((payload as { error?: string } | null)?.error ?? `Error ${response.status}`, response.status)
      }
      return payload as { ok: true; movimiento: Movimiento }
    },
    deleteComprobante(id: number): Promise<{ ok: true; movimiento: Movimiento }> {
      return request(`movimientos/${id}/comprobante`, { method: 'DELETE' })
    },
  },

  resumen(periodo: string, quincena = 'all'): Promise<Resumen & { ok: true }> {
    return request('resumen', { query: { periodo, quincena } })
  },

  sesiones: {
    list(): Promise<{ ok: true; sesiones: SesionInfo[] }> {
      return request('sesiones')
    },
    revokeOne(id: number): Promise<{ ok: true }> {
      return request(`sesiones/${id}`, { method: 'DELETE' })
    },
    revokeOthers(): Promise<{ ok: true; cerradas: number }> {
      return request('sesiones/otras', { method: 'DELETE' })
    },
  },

  transferencias: {
    list(): Promise<{ ok: true; transferencias: Transferencia[] }> {
      return request('transferencias')
    },
    create(payload: {
      monto: number
      fecha: string
      origen: MedioPago
      destino: MedioPago
      nota?: string | null
    }): Promise<{ ok: true; id: number }> {
      return request('transferencias', { method: 'POST', body: payload })
    },
    remove(id: number): Promise<{ ok: true }> {
      return request(`transferencias/${id}`, { method: 'DELETE' })
    },
  },

  recurrentes: {
    list(): Promise<{ ok: true; recurrentes: Recurrente[] }> {
      return request('recurrentes')
    },
    create(payload: {
      nombre: string
      tipo: Tipo
      monto: number
      categoria_id: number | null
      medio_pago: MedioPago
      dia_corte: number
    }): Promise<{ ok: true; id: number }> {
      return request('recurrentes', { method: 'POST', body: payload })
    },
    aplicar(id: number): Promise<{ ok: true; movimiento: Movimiento }> {
      return request(`recurrentes/${id}/aplicar`, { method: 'POST' })
    },
    remove(id: number): Promise<{ ok: true }> {
      return request(`recurrentes/${id}`, { method: 'DELETE' })
    },
  },

  metas: {
    list(): Promise<{ ok: true; metas: MetaAhorro[] }> {
      return request('metas')
    },
    create(payload: {
      nombre: string
      monto_objetivo: number
      monto_actual?: number
      icono?: string
      color?: string
      fecha_limite?: string | null
    }): Promise<{ ok: true; id: number }> {
      return request('metas', { method: 'POST', body: payload })
    },
    update(
      id: number,
      payload: {
        nombre?: string
        monto_objetivo?: number
        monto_actual?: number
        icono?: string
        color?: string
        fecha_limite?: string | null
      },
    ): Promise<{ ok: true }> {
      return request(`metas/${id}`, { method: 'PUT', body: payload })
    },
    abonar(id: number, monto: number): Promise<{ ok: true; monto_actual: number; completada: boolean }> {
      return request(`metas/${id}/abonar`, { method: 'POST', body: { monto } })
    },
    retirar(id: number, monto: number): Promise<{ ok: true; monto_actual: number; completada: boolean }> {
      return request(`metas/${id}/retirar`, { method: 'POST', body: { monto } })
    },
    remove(id: number): Promise<{ ok: true }> {
      return request(`metas/${id}`, { method: 'DELETE' })
    },
  },
}
