<?php
declare(strict_types=1);

/**
 * KevFinanzas · API REST Multi-Perfil (PHP 8 + PDO)
 *
 * Rutas limpias (/finanzas/api/...):
 *   POST   /auth/register      -> crear perfil + 13 categorías base + cookie HttpOnly
 *   POST   /auth/login         -> autenticar perfil + cookie HttpOnly
 *   POST   /auth/logout        -> cerrar sesión y limpiar cookie
 *   GET    /perfil             -> perfil del usuario autenticado
 *   PUT    /perfil             -> actualizar perfil, tema, acento o PIN/contraseña
 *   GET    /categorias         -> listar categorías del usuario
 *   POST   /categorias         -> crear categoría del usuario
 *   GET    /categorias/{id}    -> detalle de categoría + movimientos del usuario
 *   PUT    /categorias/{id}    -> actualizar categoría del usuario
 *   DELETE /categorias/{id}    -> eliminar categoría del usuario
 *   GET    /movimientos        -> listar movimientos del usuario con filtros
 *   POST   /movimientos        -> crear movimiento del usuario
 *   GET    /movimientos/{id}   -> detalle de movimiento del usuario
 *   PUT    /movimientos/{id}   -> actualizar movimiento del usuario
 *   DELETE /movimientos/{id}   -> eliminar movimiento del usuario
 *   GET    /resumen            -> agregaciones, medios de pago, categorías y serie 12m
 */

require __DIR__ . '/db.php';

header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0');
header('Pragma: no-cache');
header('X-Content-Type-Options: nosniff');

set_exception_handler(static function (Throwable $e): void {
    error_log('[KevFinanzas] ' . $e->getMessage());
    if (!headers_sent()) {
        http_response_code(500);
        header('Content-Type: application/json; charset=utf-8');
    }
    echo json_encode(
        ['ok' => false, 'error' => 'Error interno del servidor. Revisa la configuración y el log de PHP.'],
        JSON_UNESCAPED_UNICODE
    );
});

// ---------------------------------------------------------------------------
//  CORS para desarrollo local (Vite dev / preview)
// ---------------------------------------------------------------------------

$origin = $_SERVER['HTTP_ORIGIN'] ?? '';
$allowedOrigins = [
    'http://localhost:5173',
    'http://127.0.0.1:5173',
    'http://localhost:4173',
    'http://127.0.0.1:4173',
    'http://localhost:8000',
    'http://127.0.0.1:8000',
];

if ($origin !== '' && in_array($origin, $allowedOrigins, true)) {
    header('Access-Control-Allow-Origin: ' . $origin);
    header('Vary: Origin');
    header('Access-Control-Allow-Credentials: true');
    header('Access-Control-Allow-Headers: Content-Type');
    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
}

$method = strtoupper($_SERVER['REQUEST_METHOD'] ?? 'GET');
if ($method === 'OPTIONS') {
    http_response_code(204);
    exit;
}

// ---------------------------------------------------------------------------
//  Resolución de ruta limpia (?route=... o REQUEST_URI)
// ---------------------------------------------------------------------------

$routeParam = $_GET['route'] ?? null;
if (is_string($routeParam) && $routeParam !== '') {
    $uri = '/' . trim($routeParam, '/');
} else {
    $path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH);
    $path = is_string($path) ? $path : '/';

    $script = str_replace('\\', '/', $_SERVER['SCRIPT_NAME'] ?? '/finanzas/api/index.php');
    $base = rtrim(dirname($script), '/');
    if ($base !== '' && $base !== '.' && strpos($path, $base) === 0) {
        $path = substr($path, strlen($base));
    }

    foreach (['/finanzas/api', '/api'] as $prefix) {
        if (strpos($path, $prefix) === 0) {
            $path = substr($path, strlen($prefix));
            break;
        }
    }

    $uri = '/' . trim($path, '/');
    if ($uri === '/index.php') {
        $uri = '/';
    }
}

// ---------------------------------------------------------------------------
//  Helpers de dominio (siempre filtrados por usuario_id)
// ---------------------------------------------------------------------------

const KF_MEDIOS = [
    'Cuenta Bancaria / Débito',
    'Billetera / Físico',
    'Tarjeta de Crédito',
];

function kf_map_categoria(array $row): array
{
    return [
        'id' => (int) $row['id'],
        'nombre' => (string) $row['nombre'],
        'tipo' => (string) $row['tipo'],
        'icono' => (string) ($row['icono'] ?? 'category'),
        'color' => (string) ($row['color'] ?? '#0F766E'),
        'es_gasto_hormiga' => (bool) (int) $row['es_gasto_hormiga'],
        'activa' => (bool) (int) $row['activa'],
        'movimientos' => isset($row['movimientos']) ? (int) $row['movimientos'] : 0,
        'total' => isset($row['total']) ? round((float) $row['total'], 2) : 0.0,
        'creado_en' => $row['creado_en'] ?? null,
    ];
}

function kf_fetch_categoria(int $id, int $usuarioId): array
{
    $stmt = kf_pdo()->prepare(
        'SELECT c.id, c.nombre, c.tipo, c.icono, c.color, c.es_gasto_hormiga, c.activa, c.creado_en,
                COUNT(m.id) AS movimientos,
                COALESCE(SUM(m.monto), 0) AS total
           FROM categorias c
           LEFT JOIN movimientos m ON m.categoria_id = c.id AND m.usuario_id = c.usuario_id
          WHERE c.id = ? AND c.usuario_id = ?
          GROUP BY c.id, c.nombre, c.tipo, c.icono, c.color, c.es_gasto_hormiga, c.activa, c.creado_en'
    );
    $stmt->execute([$id, $usuarioId]);
    $row = $stmt->fetch();

    if (!is_array($row)) {
        kf_error('Categoría no encontrada.', 404);
    }

    return kf_map_categoria($row);
}

function kf_map_movimiento(array $row): array
{
    return [
        'id' => (int) $row['id'],
        'tipo' => (string) $row['tipo'],
        'monto' => round((float) $row['monto'], 2),
        'fecha' => (string) $row['fecha'],
        'periodo' => (string) $row['periodo'],
        'quincena' => (string) $row['quincena'],
        'categoria_id' => $row['categoria_id'] !== null ? (int) $row['categoria_id'] : null,
        'categoria' => $row['categoria_nombre'] ?? null,
        'categoria_icono' => $row['categoria_icono'] ?? null,
        'categoria_color' => $row['categoria_color'] ?? null,
        'es_gasto_hormiga' => isset($row['es_gasto_hormiga']) ? (bool) (int) $row['es_gasto_hormiga'] : false,
        'medio_pago' => (string) $row['medio_pago'],
        'nota' => $row['nota'] !== null ? (string) $row['nota'] : null,
        'creado_en' => $row['creado_en'] ?? null,
    ];
}

function kf_fetch_movimiento(int $id, int $usuarioId): array
{
    $stmt = kf_pdo()->prepare(
        'SELECT m.*, c.nombre AS categoria_nombre, c.icono AS categoria_icono,
                c.color AS categoria_color, c.es_gasto_hormiga
           FROM movimientos m
           LEFT JOIN categorias c ON c.id = m.categoria_id AND c.usuario_id = m.usuario_id
          WHERE m.id = ? AND m.usuario_id = ?'
    );
    $stmt->execute([$id, $usuarioId]);
    $row = $stmt->fetch();

    if (!is_array($row)) {
        kf_error('Movimiento no encontrado.', 404);
    }

    return kf_map_movimiento($row);
}

function kf_normalize_movimiento(array $data, ?array $current, int $usuarioId): array
{
    $tipo = (string) ($data['tipo'] ?? ($current['tipo'] ?? ''));
    if (!in_array($tipo, ['ingreso', 'egreso'], true)) {
        kf_error('El tipo debe ser "ingreso" o "egreso".', 422);
    }

    $montoRaw = $data['monto'] ?? ($current['monto'] ?? null);
    if (is_string($montoRaw)) {
        $montoRaw = str_replace(',', '.', trim($montoRaw));
    }
    if (!is_numeric($montoRaw)) {
        kf_error('El monto es obligatorio y debe ser numérico.', 422);
    }
    $monto = round((float) $montoRaw, 2);
    if ($monto <= 0) {
        kf_error('El monto debe ser mayor a 0.', 422);
    }
    if ($monto > 9999999999.99) {
        kf_error('El monto excede el límite permitido.', 422);
    }

    $fecha = (string) ($data['fecha'] ?? ($current['fecha'] ?? ''));
    if (!kf_valid_date($fecha)) {
        kf_error('La fecha es inválida (formato YYYY-MM-DD).', 422);
    }

    $periodo = trim((string) ($data['periodo'] ?? ($current['periodo'] ?? '')));
    if ($periodo === '') {
        $periodo = kf_periodo_from_date($fecha);
    }
    if (mb_strlen($periodo) > 20) {
        kf_error('El periodo no puede exceder 20 caracteres.', 422);
    }

    $quincena = (string) ($data['quincena'] ?? ($current['quincena'] ?? ''));
    if (!in_array($quincena, ['Quincena 1', 'Quincena 2'], true)) {
        $quincena = kf_quincena_from_date($fecha);
    }

    $medio = (string) ($data['medio_pago'] ?? ($current['medio_pago'] ?? ''));
    if (!in_array($medio, KF_MEDIOS, true)) {
        kf_error('Selecciona un medio de pago válido.', 422);
    }

    $categoriaId = null;
    if (array_key_exists('categoria_id', $data)) {
        $raw = $data['categoria_id'];
        if ($raw !== null && $raw !== '') {
            $categoriaId = (int) $raw;
        }
    } elseif ($current !== null && $current['categoria_id'] !== null) {
        $categoriaId = (int) $current['categoria_id'];
    }

    if ($categoriaId !== null) {
        $stmt = kf_pdo()->prepare('SELECT tipo FROM categorias WHERE id = ? AND usuario_id = ?');
        $stmt->execute([$categoriaId, $usuarioId]);
        $catTipo = $stmt->fetchColumn();
        if ($catTipo === false) {
            kf_error('La categoría seleccionada no existe.', 422);
        }
        if ((string) $catTipo !== $tipo) {
            kf_error('La categoría no corresponde al tipo de movimiento.', 422);
        }
    }

    $nota = array_key_exists('nota', $data)
        ? $data['nota']
        : ($current['nota'] ?? null);
    $nota = $nota === null ? null : trim((string) $nota);
    if ($nota === '') {
        $nota = null;
    }
    if ($nota !== null && mb_strlen($nota) > 255) {
        kf_error('La nota no puede exceder 255 caracteres.', 422);
    }

    return [
        'tipo' => $tipo,
        'monto' => $monto,
        'fecha' => $fecha,
        'periodo' => $periodo,
        'quincena' => $quincena,
        'categoria_id' => $categoriaId,
        'medio_pago' => $medio,
        'nota' => $nota,
    ];
}

function kf_periodos(int $usuarioId): array
{
    $stmt = kf_pdo()->prepare(
        'SELECT periodo, MAX(fecha) AS ultima
           FROM movimientos
          WHERE usuario_id = ?
          GROUP BY periodo
          ORDER BY ultima DESC'
    );
    $stmt->execute([$usuarioId]);

    return array_map(static fn (array $row): string => (string) $row['periodo'], $stmt->fetchAll());
}

function kf_normalize_username(string $raw): string
{
    return strtolower(trim($raw));
}

// ---------------------------------------------------------------------------
//  Rutas públicas de autenticación: /auth/register, /auth/login, /auth/logout
// ---------------------------------------------------------------------------

if ($uri === '/auth/register') {
    if ($method !== 'POST') {
        kf_error('Método no permitido.', 405);
    }

    $data = kf_body();
    $nombre = trim((string) ($data['nombre'] ?? ''));
    $username = kf_normalize_username((string) ($data['username'] ?? ''));
    $pin = (string) ($data['pin'] ?? '');
    $avatarColor = trim((string) ($data['avatar_color'] ?? '#0F766E'));

    if ($nombre === '' || mb_strlen($nombre) > 100) {
        kf_error('El nombre es obligatorio (máximo 100 caracteres).', 422);
    }
    if (!preg_match('/^[a-z0-9_.-]{3,60}$/', $username)) {
        kf_error('El usuario debe tener entre 3 y 60 caracteres (letras, números, ".", "_" o "-").', 422);
    }
    if (mb_strlen($pin) < 4 || mb_strlen($pin) > 64) {
        kf_error('El PIN o contraseña debe tener al menos 4 caracteres.', 422);
    }
    if (!kf_valid_hex_color($avatarColor)) {
        $avatarColor = '#0F766E';
    }

    $pdo = kf_pdo();
    $check = $pdo->prepare('SELECT id FROM usuarios WHERE username = ? LIMIT 1');
    $check->execute([$username]);
    if ($check->fetch()) {
        kf_error('Ese nombre de usuario ya está registrado. Elige otro.', 409);
    }

    $pinHash = password_hash($pin, PASSWORD_DEFAULT);

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare(
            'INSERT INTO usuarios (nombre, username, pin_hash, avatar_color, tema_preferido, color_acento)
             VALUES (?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([$nombre, $username, $pinHash, $avatarColor, 'system', $avatarColor]);
        $usuarioId = (int) $pdo->lastInsertId();

        kf_seed_default_categories($pdo, $usuarioId);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }

    kf_create_session($usuarioId);

    $stmt = $pdo->prepare(
        'SELECT id, nombre, username, avatar_color, tema_preferido, color_acento, creado_en
           FROM usuarios WHERE id = ?'
    );
    $stmt->execute([$usuarioId]);
    $user = kf_map_usuario($stmt->fetch());

    kf_json(['ok' => true, 'usuario' => $user], 201);
}

if ($uri === '/auth/login') {
    if ($method !== 'POST') {
        kf_error('Método no permitido.', 405);
    }

    $data = kf_body();
    $username = kf_normalize_username((string) ($data['username'] ?? ''));
    $pin = (string) ($data['pin'] ?? '');

    if ($username === '' || $pin === '') {
        kf_error('Ingresa tu usuario y PIN/contraseña.', 422);
    }

    $stmt = kf_pdo()->prepare(
        'SELECT id, nombre, username, pin_hash, avatar_color, tema_preferido, color_acento, creado_en
           FROM usuarios
          WHERE username = ?
          LIMIT 1'
    );
    $stmt->execute([$username]);
    $row = $stmt->fetch();

    if (!is_array($row) || !password_verify($pin, (string) $row['pin_hash'])) {
        kf_error('Usuario o PIN/contraseña incorrectos.', 401);
    }

    kf_create_session((int) $row['id']);

    kf_json(['ok' => true, 'usuario' => kf_map_usuario($row)]);
}

if ($uri === '/auth/logout') {
    if (!in_array($method, ['POST', 'DELETE'], true)) {
        kf_error('Método no permitido.', 405);
    }

    kf_destroy_session();
    kf_json(['ok' => true]);
}

// ---------------------------------------------------------------------------
//  Todas las rutas siguientes requieren sesión válida por cookie HttpOnly
// ---------------------------------------------------------------------------

$currentUser = kf_require_user();
$usuarioId = (int) $currentUser['id'];

// ---------------------------------------------------------------------------
//  /perfil
// ---------------------------------------------------------------------------

if ($uri === '/perfil') {
    if ($method === 'GET') {
        kf_json(['ok' => true, 'usuario' => $currentUser]);
    }

    if ($method === 'PUT') {
        $data = kf_body();
        $pdo = kf_pdo();

        $nombre = array_key_exists('nombre', $data)
            ? trim((string) $data['nombre'])
            : $currentUser['nombre'];
        if ($nombre === '' || mb_strlen($nombre) > 100) {
            kf_error('El nombre es obligatorio (máximo 100 caracteres).', 422);
        }

        $username = array_key_exists('username', $data)
            ? kf_normalize_username((string) $data['username'])
            : $currentUser['username'];
        if (!preg_match('/^[a-z0-9_.-]{3,60}$/', $username)) {
            kf_error('El usuario debe tener entre 3 y 60 caracteres (letras, números, ".", "_" o "-").', 422);
        }

        if ($username !== $currentUser['username']) {
            $check = $pdo->prepare('SELECT id FROM usuarios WHERE username = ? AND id <> ? LIMIT 1');
            $check->execute([$username, $usuarioId]);
            if ($check->fetch()) {
                kf_error('Ese nombre de usuario ya está en uso.', 409);
            }
        }

        $avatarColor = array_key_exists('avatar_color', $data)
            ? trim((string) $data['avatar_color'])
            : $currentUser['avatar_color'];
        if (!kf_valid_hex_color($avatarColor)) {
            kf_error('Color de avatar inválido (usa formato HEX #RRGGBB).', 422);
        }

        $tema = array_key_exists('tema_preferido', $data)
            ? (string) $data['tema_preferido']
            : $currentUser['tema_preferido'];
        if (!in_array($tema, ['system', 'light', 'dark'], true)) {
            kf_error('Tema inválido.', 422);
        }

        $acento = array_key_exists('color_acento', $data)
            ? trim((string) $data['color_acento'])
            : $currentUser['color_acento'];
        if (!kf_valid_hex_color($acento)) {
            kf_error('Color de acento inválido (usa formato HEX #RRGGBB).', 422);
        }

        $newPinHash = null;
        if (!empty($data['pin_nuevo'])) {
            $pinActual = (string) ($data['pin_actual'] ?? '');
            $pinNuevo = (string) $data['pin_nuevo'];

            if (mb_strlen($pinNuevo) < 4 || mb_strlen($pinNuevo) > 64) {
                kf_error('El nuevo PIN/contraseña debe tener al menos 4 caracteres.', 422);
            }

            $stmt = $pdo->prepare('SELECT pin_hash FROM usuarios WHERE id = ?');
            $stmt->execute([$usuarioId]);
            $currentHash = (string) $stmt->fetchColumn();

            if ($pinActual === '' || !password_verify($pinActual, $currentHash)) {
                kf_error('El PIN/contraseña actual es incorrecto.', 403);
            }

            $newPinHash = password_hash($pinNuevo, PASSWORD_DEFAULT);
        }

        if ($newPinHash !== null) {
            $stmt = $pdo->prepare(
                'UPDATE usuarios
                    SET nombre = ?, username = ?, avatar_color = ?, tema_preferido = ?, color_acento = ?, pin_hash = ?
                  WHERE id = ?'
            );
            $stmt->execute([$nombre, $username, $avatarColor, $tema, $acento, $newPinHash, $usuarioId]);
        } else {
            $stmt = $pdo->prepare(
                'UPDATE usuarios
                    SET nombre = ?, username = ?, avatar_color = ?, tema_preferido = ?, color_acento = ?
                  WHERE id = ?'
            );
            $stmt->execute([$nombre, $username, $avatarColor, $tema, $acento, $usuarioId]);
        }

        $stmt = $pdo->prepare(
            'SELECT id, nombre, username, avatar_color, tema_preferido, color_acento, creado_en
               FROM usuarios WHERE id = ?'
        );
        $stmt->execute([$usuarioId]);

        kf_json(['ok' => true, 'usuario' => kf_map_usuario($stmt->fetch())]);
    }

    kf_error('Método no permitido.', 405);
}

// ---------------------------------------------------------------------------
//  /categorias y /categorias/{id}
// ---------------------------------------------------------------------------

if ($uri === '/categorias') {
    if ($method === 'GET') {
        $stmt = kf_pdo()->prepare(
            "SELECT c.id, c.nombre, c.tipo, c.icono, c.color, c.es_gasto_hormiga, c.activa, c.creado_en,
                    COUNT(m.id) AS movimientos,
                    COALESCE(SUM(m.monto), 0) AS total
               FROM categorias c
               LEFT JOIN movimientos m ON m.categoria_id = c.id AND m.usuario_id = c.usuario_id
              WHERE c.usuario_id = ?
              GROUP BY c.id, c.nombre, c.tipo, c.icono, c.color, c.es_gasto_hormiga, c.activa, c.creado_en
              ORDER BY FIELD(c.tipo, 'ingreso', 'egreso'), c.nombre ASC"
        );
        $stmt->execute([$usuarioId]);

        kf_json([
            'ok' => true,
            'categorias' => array_map('kf_map_categoria', $stmt->fetchAll()),
        ]);
    }

    if ($method === 'POST') {
        $data = kf_body();
        $nombre = trim((string) ($data['nombre'] ?? ''));
        $tipo = (string) ($data['tipo'] ?? '');
        $icono = trim((string) ($data['icono'] ?? 'category'));
        $color = trim((string) ($data['color'] ?? '#0F766E'));

        if ($nombre === '' || mb_strlen($nombre) > 100) {
            kf_error('El nombre es obligatorio (máximo 100 caracteres).', 422);
        }
        if (!in_array($tipo, ['ingreso', 'egreso'], true)) {
            kf_error('El tipo debe ser "ingreso" o "egreso".', 422);
        }
        if (!preg_match('/^[a-z0-9_]{1,50}$/', $icono)) {
            $icono = 'category';
        }
        if (!kf_valid_hex_color($color)) {
            $color = '#0F766E';
        }

        $hormiga = ($tipo === 'egreso' && !empty($data['es_gasto_hormiga'])) ? 1 : 0;
        $activa = array_key_exists('activa', $data) ? (!empty($data['activa']) ? 1 : 0) : 1;

        try {
            $stmt = kf_pdo()->prepare(
                'INSERT INTO categorias (usuario_id, nombre, tipo, icono, color, es_gasto_hormiga, activa)
                 VALUES (?, ?, ?, ?, ?, ?, ?)'
            );
            $stmt->execute([$usuarioId, $nombre, $tipo, $icono, $color, $hormiga, $activa]);
        } catch (PDOException $e) {
            if ($e->getCode() === '23000') {
                kf_error('Ya existe una categoría con ese nombre.', 409);
            }
            throw $e;
        }

        kf_json(['ok' => true, 'categoria' => kf_fetch_categoria((int) kf_pdo()->lastInsertId(), $usuarioId)], 201);
    }

    kf_error('Método no permitido.', 405);
}

if (preg_match('#^/categorias/(\d+)$#', $uri, $matches)) {
    $catId = (int) $matches[1];

    if ($method === 'GET') {
        $categoria = kf_fetch_categoria($catId, $usuarioId);

        $stmt = kf_pdo()->prepare(
            'SELECT m.*, c.nombre AS categoria_nombre, c.icono AS categoria_icono,
                    c.color AS categoria_color, c.es_gasto_hormiga
               FROM movimientos m
               LEFT JOIN categorias c ON c.id = m.categoria_id AND c.usuario_id = m.usuario_id
              WHERE m.usuario_id = ? AND m.categoria_id = ?
              ORDER BY m.fecha DESC, m.id DESC
              LIMIT 500'
        );
        $stmt->execute([$usuarioId, $catId]);
        $movimientos = array_map('kf_map_movimiento', $stmt->fetchAll());

        // Total de movimientos del mismo tipo para porcentaje global
        $stmtTot = kf_pdo()->prepare(
            'SELECT COALESCE(SUM(monto), 0) FROM movimientos WHERE usuario_id = ? AND tipo = ?'
        );
        $stmtTot->execute([$usuarioId, $categoria['tipo']]);
        $totalTipo = (float) $stmtTot->fetchColumn();

        kf_json([
            'ok' => true,
            'categoria' => $categoria,
            'porcentaje' => kf_pct((float) $categoria['total'], $totalTipo),
            'movimientos' => $movimientos,
        ]);
    }

    if ($method === 'PUT') {
        $data = kf_body();
        $current = kf_fetch_categoria($catId, $usuarioId);

        $nombre = array_key_exists('nombre', $data)
            ? trim((string) $data['nombre'])
            : $current['nombre'];
        $tipo = array_key_exists('tipo', $data)
            ? (string) $data['tipo']
            : $current['tipo'];
        $icono = array_key_exists('icono', $data)
            ? trim((string) $data['icono'])
            : $current['icono'];
        $color = array_key_exists('color', $data)
            ? trim((string) $data['color'])
            : $current['color'];

        if ($nombre === '' || mb_strlen($nombre) > 100) {
            kf_error('El nombre es obligatorio (máximo 100 caracteres).', 422);
        }
        if (!in_array($tipo, ['ingreso', 'egreso'], true)) {
            kf_error('El tipo debe ser "ingreso" o "egreso".', 422);
        }
        if (!preg_match('/^[a-z0-9_]{1,50}$/', $icono)) {
            $icono = $current['icono'];
        }
        if (!kf_valid_hex_color($color)) {
            $color = $current['color'];
        }

        $hormiga = array_key_exists('es_gasto_hormiga', $data)
            ? (!empty($data['es_gasto_hormiga']) ? 1 : 0)
            : ($current['es_gasto_hormiga'] ? 1 : 0);
        if ($tipo === 'ingreso') {
            $hormiga = 0;
        }
        $activa = array_key_exists('activa', $data)
            ? (!empty($data['activa']) ? 1 : 0)
            : ($current['activa'] ? 1 : 0);

        try {
            $stmt = kf_pdo()->prepare(
                'UPDATE categorias
                    SET nombre = ?, tipo = ?, icono = ?, color = ?, es_gasto_hormiga = ?, activa = ?
                  WHERE id = ? AND usuario_id = ?'
            );
            $stmt->execute([$nombre, $tipo, $icono, $color, $hormiga, $activa, $catId, $usuarioId]);
        } catch (PDOException $e) {
            if ($e->getCode() === '23000') {
                kf_error('Ya existe una categoría con ese nombre.', 409);
            }
            throw $e;
        }

        kf_json(['ok' => true, 'categoria' => kf_fetch_categoria($catId, $usuarioId)]);
    }

    if ($method === 'DELETE') {
        $stmt = kf_pdo()->prepare('DELETE FROM categorias WHERE id = ? AND usuario_id = ?');
        $stmt->execute([$catId, $usuarioId]);

        if ($stmt->rowCount() === 0) {
            kf_error('Categoría no encontrada.', 404);
        }

        kf_json(['ok' => true]);
    }

    kf_error('Método no permitido.', 405);
}

// ---------------------------------------------------------------------------
//  /movimientos y /movimientos/{id}
// ---------------------------------------------------------------------------

if ($uri === '/movimientos') {
    if ($method === 'GET') {
        $conditions = ['m.usuario_id = ?'];
        $params = [$usuarioId];

        $periodo = trim((string) ($_GET['periodo'] ?? ''));
        if ($periodo !== '' && $periodo !== 'all') {
            $conditions[] = 'm.periodo = ?';
            $params[] = $periodo;
        }

        $quincena = trim((string) ($_GET['quincena'] ?? ''));
        if (in_array($quincena, ['Quincena 1', 'Quincena 2'], true)) {
            $conditions[] = 'm.quincena = ?';
            $params[] = $quincena;
        }

        $tipo = trim((string) ($_GET['tipo'] ?? ''));
        if (in_array($tipo, ['ingreso', 'egreso'], true)) {
            $conditions[] = 'm.tipo = ?';
            $params[] = $tipo;
        }

        $categoriaId = (int) ($_GET['categoria_id'] ?? 0);
        if ($categoriaId > 0) {
            $conditions[] = 'm.categoria_id = ?';
            $params[] = $categoriaId;
        }

        $medio = trim((string) ($_GET['medio_pago'] ?? ''));
        if (in_array($medio, KF_MEDIOS, true)) {
            $conditions[] = 'm.medio_pago = ?';
            $params[] = $medio;
        }

        $desde = trim((string) ($_GET['desde'] ?? ''));
        if ($desde !== '' && kf_valid_date($desde)) {
            $conditions[] = 'm.fecha >= ?';
            $params[] = $desde;
        }

        $hasta = trim((string) ($_GET['hasta'] ?? ''));
        if ($hasta !== '' && kf_valid_date($hasta)) {
            $conditions[] = 'm.fecha <= ?';
            $params[] = $hasta;
        }

        $q = trim((string) ($_GET['q'] ?? ''));
        if ($q !== '') {
            $like = '%' . $q . '%';
            $conditions[] = '(m.nota LIKE ? OR c.nombre LIKE ?)';
            $params[] = $like;
            $params[] = $like;
        }

        $where = implode(' AND ', $conditions);
        $limit = max(1, min(1000, (int) ($_GET['limit'] ?? 200)));
        $offset = max(0, (int) ($_GET['offset'] ?? 0));

        $pdo = kf_pdo();

        $countStmt = $pdo->prepare(
            "SELECT COUNT(*) AS total,
                    COALESCE(SUM(CASE WHEN m.tipo = 'ingreso' THEN m.monto ELSE 0 END), 0) AS ingresos,
                    COALESCE(SUM(CASE WHEN m.tipo = 'egreso' THEN m.monto ELSE 0 END), 0) AS egresos
               FROM movimientos m
               LEFT JOIN categorias c ON c.id = m.categoria_id AND c.usuario_id = m.usuario_id
              WHERE {$where}"
        );
        $countStmt->execute($params);
        $agg = $countStmt->fetch() ?: ['total' => 0, 'ingresos' => 0, 'egresos' => 0];

        $listStmt = $pdo->prepare(
            "SELECT m.*, c.nombre AS categoria_nombre, c.icono AS categoria_icono,
                    c.color AS categoria_color, c.es_gasto_hormiga
               FROM movimientos m
               LEFT JOIN categorias c ON c.id = m.categoria_id AND c.usuario_id = m.usuario_id
              WHERE {$where}
              ORDER BY m.fecha DESC, m.id DESC
              LIMIT {$limit} OFFSET {$offset}"
        );
        $listStmt->execute($params);

        kf_json([
            'ok' => true,
            'movimientos' => array_map('kf_map_movimiento', $listStmt->fetchAll()),
            'total' => (int) $agg['total'],
            'totales' => [
                'ingresos' => kf_money($agg['ingresos']),
                'egresos' => kf_money($agg['egresos']),
            ],
            'limit' => $limit,
            'offset' => $offset,
            'periodos' => kf_periodos($usuarioId),
        ]);
    }

    if ($method === 'POST') {
        $data = kf_body();
        $mov = kf_normalize_movimiento($data, null, $usuarioId);

        $stmt = kf_pdo()->prepare(
            'INSERT INTO movimientos (usuario_id, tipo, monto, fecha, periodo, quincena, categoria_id, medio_pago, nota)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([
            $usuarioId,
            $mov['tipo'],
            $mov['monto'],
            $mov['fecha'],
            $mov['periodo'],
            $mov['quincena'],
            $mov['categoria_id'],
            $mov['medio_pago'],
            $mov['nota'],
        ]);

        kf_json([
            'ok' => true,
            'movimiento' => kf_fetch_movimiento((int) kf_pdo()->lastInsertId(), $usuarioId),
        ], 201);
    }

    kf_error('Método no permitido.', 405);
}

if (preg_match('#^/movimientos/(\d+)$#', $uri, $matches)) {
    $movId = (int) $matches[1];

    if ($method === 'GET') {
        kf_json(['ok' => true, 'movimiento' => kf_fetch_movimiento($movId, $usuarioId)]);
    }

    if ($method === 'PUT') {
        $data = kf_body();
        $current = kf_fetch_movimiento($movId, $usuarioId);
        $mov = kf_normalize_movimiento($data, $current, $usuarioId);

        $stmt = kf_pdo()->prepare(
            'UPDATE movimientos
                SET tipo = ?, monto = ?, fecha = ?, periodo = ?, quincena = ?,
                    categoria_id = ?, medio_pago = ?, nota = ?
              WHERE id = ? AND usuario_id = ?'
        );
        $stmt->execute([
            $mov['tipo'],
            $mov['monto'],
            $mov['fecha'],
            $mov['periodo'],
            $mov['quincena'],
            $mov['categoria_id'],
            $mov['medio_pago'],
            $mov['nota'],
            $movId,
            $usuarioId,
        ]);

        kf_json(['ok' => true, 'movimiento' => kf_fetch_movimiento($movId, $usuarioId)]);
    }

    if ($method === 'DELETE') {
        $stmt = kf_pdo()->prepare('DELETE FROM movimientos WHERE id = ? AND usuario_id = ?');
        $stmt->execute([$movId, $usuarioId]);

        if ($stmt->rowCount() === 0) {
            kf_error('Movimiento no encontrado.', 404);
        }

        kf_json(['ok' => true]);
    }

    kf_error('Método no permitido.', 405);
}

// ---------------------------------------------------------------------------
//  /resumen
// ---------------------------------------------------------------------------

if ($uri === '/resumen' && $method === 'GET') {
    $periodo = trim((string) ($_GET['periodo'] ?? 'all'));

    $where = 'm.usuario_id = ?';
    $params = [$usuarioId];
    if ($periodo !== '' && $periodo !== 'all') {
        $where .= ' AND m.periodo = ?';
        $params[] = $periodo;
    }

    $pdo = kf_pdo();

    // Totales
    $stmt = $pdo->prepare(
        "SELECT COALESCE(SUM(CASE WHEN m.tipo = 'ingreso' THEN m.monto ELSE 0 END), 0) AS ingresos,
                COALESCE(SUM(CASE WHEN m.tipo = 'egreso' THEN m.monto ELSE 0 END), 0) AS egresos
           FROM movimientos m
          WHERE {$where}"
    );
    $stmt->execute($params);
    $tot = $stmt->fetch() ?: ['ingresos' => 0, 'egresos' => 0];

    $ingresos = round((float) $tot['ingresos'], 2);
    $egresos = round((float) $tot['egresos'], 2);
    $balance = round($ingresos - $egresos, 2);

    // Gastos hormiga
    $stmt = $pdo->prepare(
        "SELECT COALESCE(SUM(m.monto), 0) AS monto
           FROM movimientos m
          INNER JOIN categorias c ON c.id = m.categoria_id AND c.usuario_id = m.usuario_id
          WHERE {$where} AND m.tipo = 'egreso' AND c.es_gasto_hormiga = 1"
    );
    $stmt->execute($params);
    $hormigaMonto = round((float) $stmt->fetchColumn(), 2);

    // Desglose por medio de pago
    $stmt = $pdo->prepare(
        "SELECT m.medio_pago,
                SUM(CASE WHEN m.tipo = 'ingreso' THEN m.monto ELSE 0 END) AS ingresos,
                SUM(CASE WHEN m.tipo = 'egreso' THEN m.monto ELSE 0 END) AS egresos
           FROM movimientos m
          WHERE {$where}
          GROUP BY m.medio_pago"
    );
    $stmt->execute($params);
    $mediosMap = [];
    foreach ($stmt->fetchAll() as $row) {
        $mediosMap[(string) $row['medio_pago']] = [
            'ingresos' => round((float) $row['ingresos'], 2),
            'egresos' => round((float) $row['egresos'], 2),
        ];
    }

    $medios = [];
    foreach (KF_MEDIOS as $nombreMedio) {
        $ing = $mediosMap[$nombreMedio]['ingresos'] ?? 0.0;
        $egr = $mediosMap[$nombreMedio]['egresos'] ?? 0.0;
        $medios[] = [
            'medio_pago' => $nombreMedio,
            'ingresos' => $ing,
            'egresos' => $egr,
            'balance' => round($ing - $egr, 2),
            'pct_gasto' => kf_pct($egr, $egresos),
        ];
    }

    // Desglose por categoría (egresos)
    $stmt = $pdo->prepare(
        "SELECT c.id,
                COALESCE(c.nombre, 'Sin categoría') AS nombre,
                COALESCE(c.icono, 'category') AS icono,
                COALESCE(c.color, '#64748B') AS color,
                COALESCE(c.es_gasto_hormiga, 0) AS es_gasto_hormiga,
                SUM(m.monto) AS total
           FROM movimientos m
           LEFT JOIN categorias c ON c.id = m.categoria_id AND c.usuario_id = m.usuario_id
          WHERE {$where} AND m.tipo = 'egreso'
          GROUP BY c.id, c.nombre, c.icono, c.color, c.es_gasto_hormiga
          ORDER BY total DESC"
    );
    $stmt->execute($params);

    $categorias = [];
    foreach ($stmt->fetchAll() as $row) {
        $totalCat = round((float) $row['total'], 2);
        $categorias[] = [
            'id' => $row['id'] !== null ? (int) $row['id'] : null,
            'nombre' => (string) $row['nombre'],
            'icono' => (string) $row['icono'],
            'color' => (string) $row['color'],
            'total' => $totalCat,
            'pct' => kf_pct($totalCat, $egresos),
            'es_gasto_hormiga' => (bool) (int) $row['es_gasto_hormiga'],
        ];
    }

    // Serie histórica: últimos 12 meses (independiente del periodo elegido)
    $inicio = (new DateTimeImmutable('now'))
        ->modify('first day of this month')
        ->modify('-11 months');

    $stmt = $pdo->prepare(
        "SELECT DATE_FORMAT(fecha, '%Y-%m') AS ym,
                SUM(CASE WHEN tipo = 'ingreso' THEN monto ELSE 0 END) AS ingresos,
                SUM(CASE WHEN tipo = 'egreso' THEN monto ELSE 0 END) AS egresos
           FROM movimientos
          WHERE usuario_id = ? AND fecha >= ?
          GROUP BY ym"
    );
    $stmt->execute([$usuarioId, $inicio->format('Y-m-d')]);

    $serieMap = [];
    foreach ($stmt->fetchAll() as $row) {
        $serieMap[(string) $row['ym']] = [
            'ingresos' => round((float) $row['ingresos'], 2),
            'egresos' => round((float) $row['egresos'], 2),
        ];
    }

    $serie = [];
    $cursor = $inicio;
    for ($i = 0; $i < 12; $i++) {
        $ym = $cursor->format('Y-m');
        $ing = $serieMap[$ym]['ingresos'] ?? 0.0;
        $egr = $serieMap[$ym]['egresos'] ?? 0.0;
        $serie[] = [
            'periodo' => kf_periodo_from_date($cursor->format('Y-m-d')),
            'ingresos' => $ing,
            'egresos' => $egr,
            'ahorro' => round($ing - $egr, 2),
        ];
        $cursor = $cursor->modify('+1 month');
    }

    kf_json([
        'ok' => true,
        'periodo' => $periodo,
        'totales' => [
            'ingresos' => $ingresos,
            'egresos' => $egresos,
            'balance' => $balance,
            'tasa_ahorro' => kf_pct($balance, $ingresos),
        ],
        'hormiga' => [
            'monto' => $hormigaMonto,
            'pct_egresos' => kf_pct($hormigaMonto, $egresos),
            'pct_ingresos' => kf_pct($hormigaMonto, $ingresos),
        ],
        'medios' => $medios,
        'categorias' => $categorias,
        'serie' => $serie,
        'periodos' => kf_periodos($usuarioId),
    ]);
}

kf_error('Ruta no encontrada.', 404);
