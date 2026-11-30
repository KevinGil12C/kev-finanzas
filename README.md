# KevFinanzas

> PWA de control personal de ingresos, egresos y gastos hormiga. Multi-perfil, mobile-first, privada y lista para desplegar en subcarpeta (`https://kevscl.com/finanzas/`).

**Autor:** Kevin Jesus Coyote Gil · [@KevinGil12C](https://github.com/KevinGil12C)  
**Web:** [kevscl.com](https://kevscl.com) · **Soporte:** [developer@kevscl.com](mailto:developer@kevscl.com)  
**Repositorio oficial:** <https://github.com/KevinGil12C/kev-finanzas>

---

## Características principales

- **Multi-perfil con aislamiento estricto por usuario**: cada perfil se autentica mediante cookie `HttpOnly` (`kevfinanzas_session`, `SameSite=Lax`, `path=/finanzas/`) respaldada en MySQL (`sesiones`). Todas las consultas SQL filtran por `usuario_id`.
- **13 categorías base automáticas**: al crear un perfil (`/finanzas/api/auth/register`), se clonan sus 13 categorías iniciales con icono de **Google Material Icons** y color hex.
- **Rutas limpias estilo Laravel (sin `#` hash)**:
  - Frontend (History API): `/finanzas/dashboard`, `/finanzas/movimientos`, `/finanzas/movimientos/{id}`, `/finanzas/categorias`, `/finanzas/categorias/{id}`, `/finanzas/perfil`, `/finanzas/login`.
  - Backend REST: `/finanzas/api/auth/*`, `/finanzas/api/perfil`, `/finanzas/api/categorias/{id}`, `/finanzas/api/movimientos/{id}`, `/finanzas/api/resumen`.
- **Iconografía oficial con Google Material Icons** (`Material Icons Round`) y componente tipado `<MaterialIcon />`.
- **Modales y alertas con SweetAlert2** adaptados a tema claro/oscuro y color de acento (`--accent-color`), incluyendo **Icon Picker** (40+ iconos con buscador), **Color Picker** (12 tonos + selector libre) y vista previa en vivo.
- **Dashboard dinámico**: Balance neto, ingresos, egresos, tasa real de ahorro (`%`), gastos hormiga (`%`), desglose por medio de pago, desglose por categoría clickable y gráfica SVG de 12 meses.
- **Perfil y personalización**: edición de nombre/usuario/avatar, cambio de PIN/contraseña, tema (`Sistema`, `Claro`, `Oscuro`) y `--accent-color` sincronizados en BD, exportación a **Excel (`.xlsx`)** y respaldo/restauración **JSON**.

---

## Estructura del proyecto

```text
kev-finanzas/
├─ .gitignore
├─ LICENSE
├─ README.md
├─ database/
│  └─ schema.sql                # Tablas usuarios, sesiones, categorias y movimientos
├─ deploy/                      # Carpeta generada lista para subir a public_html/finanzas/
└─ frontend/
   ├─ index.html                # Carga Material Icons Round e Inter
   ├─ package.json
   ├─ vite.config.ts            # base: '/finanzas/', PWA scope '/finanzas/', outDir: '../deploy'
   ├─ dev-router.php            # Router PHP para desarrollo local
   ├─ public/
   │  ├─ .htaccess              # HTTPS, rewrite /finanzas/api/(.*) y fallback SPA
   │  ├─ favicon.svg
   │  ├─ icons/
   │  └─ api/
   │     ├─ .htaccess           # Protección de config.php y no-cache
   │     ├─ config.example.php  # Plantilla de credenciales MySQL
   │     ├─ db.php              # Conexión PDO, sesiones HttpOnly y seed de 13 categorías
   │     └─ index.php           # API REST PHP 8
   └─ src/
      ├─ app.ts                 # Shell, History API router y arranque de sesión
      ├─ router.ts              # Parseo y navegación de rutas limpias /finanzas/*
      ├─ state.ts               # Estado global, tema y --accent-color
      ├─ types.ts
      ├─ services/api.ts        # Cliente HTTP con BASE_URL + credentials: 'include'
      ├─ utils/alerts.ts        # SweetAlert2 toasts, confirmaciones y modal de categoría
      ├─ components/
      │  ├─ MaterialIcon.ts     # Componente tipado + catálogo de iconos
      │  ├─ chart.ts            # Gráfica SVG de 12 meses
      │  └─ movimiento-modal.ts # Captura rápida mobile-first
      └─ views/
         ├─ login.ts            # Iniciar sesión / Crear nuevo perfil
         ├─ dashboard.ts        # Tablero principal
         ├─ movimientos.ts      # Historial y filtros
         ├─ movimiento-detail.ts# Detalle y edición de movimiento (/movimientos/{id})
         ├─ categorias.ts       # Listado de categorías
         ├─ categoria-detail.ts # Detalle y movimientos de categoría (/categorias/{id})
         └─ perfil.ts           # Perfil, tema, acento, Excel (.xlsx) y JSON
```

---

## Despliegue en cPanel (Plan Push-It de Neubox) en `public_html/finanzas/`

### 1. Compilar el proyecto localmente

```bash
cd frontend
npm install
npm run typecheck
npm run build
```

Esto genera la carpeta `deploy/` en la raíz del repositorio con todos los assets compilados bajo `/finanzas/`, el Service Worker (`sw.js`), el manifiesto (`manifest.webmanifest`), `.htaccess` y `api/`.

### 2. Crear la base de datos en cPanel

1. Entra a **cPanel → Bases de datos MySQL** y crea la base de datos y su usuario con todos los privilegios.
2. Abre **phpMyAdmin**, selecciona tu base de datos e importa el archivo `database/schema.sql`.

### 3. Subir `deploy/` a `public_html/finanzas/`

1. En **Administrador de archivos de cPanel** (o vía FTP/SFTP), crea la carpeta `public_html/finanzas/`.
2. Sube **todo el contenido** de `deploy/` dentro de `public_html/finanzas/` (asegúrate de incluir el archivo oculto `.htaccess` y `api/.htaccess`).
3. En `public_html/finanzas/api/`, duplica `config.example.php` y renómbralo a **`config.php`**, completando tus credenciales:

```php
<?php
return [
    'DB_HOST' => 'localhost',
    'DB_NAME' => 'tu_usuario_kevfinanzas',
    'DB_USER' => 'tu_usuario_db',
    'DB_PASS' => 'tu_contrasena_segura',
    'SESSION_DAYS' => 30,
    'APP_TZ' => 'America/Mexico_City',
];
```

4. Abre **`https://kevscl.com/finanzas/`**, crea tu perfil desde la pestaña **Crear perfil** y comienza a registrar tus movimientos.

---

## Desarrollo local

En una terminal levanta la API PHP:

```bash
cd frontend
php -S localhost:8000 -t public dev-router.php
```

En otra terminal levanta Vite:

```bash
cd frontend
npm run dev
```

Vite servirá la app en `http://localhost:5173/finanzas/` y redirigirá `/finanzas/api/*` al servidor PHP local.
