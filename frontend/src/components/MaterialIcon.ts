import { esc } from '../utils'

export const MATERIAL_ICON_CATALOG = [
  // Finanzas & Trabajo
  { name: 'payments', label: 'Pagos / Nómina' },
  { name: 'account_balance', label: 'Banco' },
  { name: 'credit_card', label: 'Tarjeta' },
  { name: 'account_balance_wallet', label: 'Billetera' },
  { name: 'savings', label: 'Ahorro' },
  { name: 'redeem', label: 'Bono / Regalo' },
  { name: 'trending_up', label: 'Inversión' },
  { name: 'receipt_long', label: 'Recibo' },
  { name: 'work', label: 'Trabajo' },
  // Hogar & Servicios
  { name: 'home', label: 'Hogar / Renta' },
  { name: 'bolt', label: 'Luz / Energía' },
  { name: 'water_drop', label: 'Agua' },
  { name: 'local_fire_department', label: 'Gas' },
  { name: 'router', label: 'Internet' },
  { name: 'smartphone', label: 'Celular' },
  { name: 'subscriptions', label: 'Suscripciones' },
  { name: 'tv', label: 'Streaming / TV' },
  // Comida & Gasto Hormiga
  { name: 'shopping_cart', label: 'Despensa' },
  { name: 'restaurant', label: 'Restaurante' },
  { name: 'local_cafe', label: 'Café' },
  { name: 'local_drink', label: 'Bebidas / Snacks' },
  { name: 'fastfood', label: 'Comida rápida' },
  { name: 'bakery_dining', label: 'Pan / Postres' },
  { name: 'local_bar', label: 'Bares / Salidas' },
  // Transporte & Viajes
  { name: 'directions_bus', label: 'Transporte' },
  { name: 'directions_car', label: 'Auto' },
  { name: 'local_gas_station', label: 'Gasolina' },
  { name: 'flight', label: 'Viajes' },
  // Salud, Gym & Estilo de vida
  { name: 'fitness_center', label: 'Gym' },
  { name: 'medical_services', label: 'Salud / Médico' },
  { name: 'medication', label: 'Farmacia' },
  { name: 'checkroom', label: 'Ropa' },
  { name: 'content_cut', label: 'Cuidado personal' },
  // Entretenimiento, Tech & Otros
  { name: 'celebration', label: 'Entretenimiento' },
  { name: 'sports_esports', label: 'Gaming' },
  { name: 'devices', label: 'Tecnología' },
  { name: 'pets', label: 'Mascotas' },
  { name: 'school', label: 'Educación' },
  { name: 'menu_book', label: 'Libros' },
  { name: 'favorite', label: 'Favoritos' },
  { name: 'category', label: 'General' },
] as const

export type KnownMaterialIcon = (typeof MATERIAL_ICON_CATALOG)[number]['name']

export type MaterialIconName =
  | KnownMaterialIcon
  | 'dashboard'
  | 'person'
  | 'add'
  | 'edit'
  | 'delete'
  | 'close'
  | 'search'
  | 'arrow_back'
  | 'logout'
  | 'login'
  | 'person_add'
  | 'dark_mode'
  | 'light_mode'
  | 'contrast'
  | 'download'
  | 'upload'
  | 'table_view'
  | 'code'
  | 'palette'
  | 'lock'
  | 'key'
  | 'check'
  | 'warning'
  | 'info'
  | 'bug_report'
  | (string & {})

export function MaterialIcon(name: MaterialIconName, className = 'text-[20px]'): string {
  return `<span class="material-icons-round select-none leading-none ${esc(className)}" aria-hidden="true">${esc(
    name || 'category',
  )}</span>`
}
