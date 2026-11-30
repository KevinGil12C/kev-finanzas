export type Tipo = 'ingreso' | 'egreso'
export type Quincena = 'Quincena 1' | 'Quincena 2'
export type TemaPreferido = 'system' | 'light' | 'dark'

export const MEDIOS = [
  'Cuenta Bancaria / Débito',
  'Billetera / Físico',
  'Tarjeta de Crédito',
] as const

export type MedioPago = (typeof MEDIOS)[number]

export const QUINCENAS: Quincena[] = ['Quincena 1', 'Quincena 2']

export interface Usuario {
  id: number
  nombre: string
  username: string
  email?: string | null
  avatar_color: string
  avatar_url?: string | null
  tema_preferido: TemaPreferido
  color_acento: string
  puede_eliminar_categorias?: boolean
  creado_en?: string | null
}

export interface RegisterPayload {
  nombre: string
  email: string
  username: string
  pin: string
  avatar_color: string
}

export interface LoginPayload {
  username: string
  pin: string
}

export interface PerfilUpdatePayload {
  nombre?: string
  email?: string
  username?: string
  avatar_color?: string
  tema_preferido?: TemaPreferido
  color_acento?: string
  pin_actual?: string
  pin_nuevo?: string
}

export interface Categoria {
  id: number
  nombre: string
  tipo: Tipo
  icono: string
  color: string
  es_gasto_hormiga: boolean
  presupuesto_mensual?: number | null
  activa: boolean
  movimientos: number
  total?: number
  creado_en?: string | null
}

export interface CategoriaPayload {
  nombre: string
  tipo: Tipo
  icono: string
  color: string
  es_gasto_hormiga: boolean
  presupuesto_mensual?: number | null
  activa: boolean
}

export interface Movimiento {
  id: number
  tipo: Tipo
  monto: number
  fecha: string
  periodo: string
  quincena: Quincena
  categoria_id: number | null
  categoria: string | null
  categoria_icono?: string | null
  categoria_color?: string | null
  es_gasto_hormiga: boolean
  medio_pago: MedioPago
  nota: string | null
  comprobante_url?: string | null
  creado_en?: string | null
}

export interface PlantillaMovimiento {
  tipo: Tipo
  monto: number
  categoria_id: number | null
  categoria: string | null
  categoria_icono?: string | null
  categoria_color?: string | null
  medio_pago: MedioPago
  nota: string | null
}

export interface SesionInfo {
  id: number
  user_agent: string
  es_actual: boolean
  expira_en: string
  creado_en: string
}

export interface Transferencia {
  id: number
  monto: number
  fecha: string
  periodo: string
  origen: MedioPago
  destino: MedioPago
  nota: string | null
  creado_en: string
}

export interface Recurrente {
  id: number
  nombre: string
  tipo: Tipo
  monto: number
  categoria_id: number | null
  categoria: string | null
  categoria_icono?: string | null
  categoria_color?: string | null
  medio_pago: MedioPago
  dia_corte: number
  activo: boolean
  ultimo_aplicado: string | null
}

export interface MetaAhorro {
  id: number
  nombre: string
  monto_objetivo: number
  monto_actual: number
  icono: string
  color: string
  fecha_limite: string | null
  completada: boolean
}

export interface MovimientoPayload {
  tipo: Tipo
  monto: number
  fecha: string
  periodo: string
  quincena: Quincena
  categoria_id: number | null
  medio_pago: MedioPago
  nota: string | null
}

export interface Totales {
  ingresos: number
  egresos: number
  balance: number
  tasa_ahorro: number
}

export interface HormigaResumen {
  monto: number
  pct_egresos: number
  pct_ingresos: number
}

export interface MedioResumen {
  medio_pago: MedioPago
  ingresos: number
  egresos: number
  balance: number
  pct_gasto: number
}

export interface CategoriaResumen {
  id: number | null
  nombre: string
  icono: string
  color: string
  total: number
  pct: number
  es_gasto_hormiga: boolean
  presupuesto_mensual?: number | null
}

export interface SeriePunto {
  periodo: string
  ingresos: number
  egresos: number
  ahorro: number
}

export interface Resumen {
  periodo: string
  quincena?: string
  totales: Totales
  hormiga: HormigaResumen
  medios: MedioResumen[]
  categorias: CategoriaResumen[]
  serie: SeriePunto[]
  periodos: string[]
}

export interface MovimientosFiltros {
  q?: string
  periodo?: string
  quincena?: string
  tipo?: string
  categoria_id?: string
  medio_pago?: string
  desde?: string
  hasta?: string
  limit?: number
  cursor?: string
}
