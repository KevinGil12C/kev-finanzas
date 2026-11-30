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
require __DIR__ . '/mailer.php';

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
        'presupuesto_mensual' => isset($row['presupuesto_mensual']) && $row['presupuesto_mensual'] !== null
            ? round((float) $row['presupuesto_mensual'], 2)
            : null,
        'activa' => (bool) (int) $row['activa'],
        'movimientos' => isset($row['movimientos']) ? (int) $row['movimientos'] : 0,
        'total' => isset($row['total']) ? round((float) $row['total'], 2) : 0.0,
        'creado_en' => $row['creado_en'] ?? null,
    ];
}

function kf_fetch_categoria(int $id, int $usuarioId): array
{
    $stmt = kf_pdo()->prepare(
        'SELECT c.id, c.nombre, c.tipo, c.icono, c.color, c.es_gasto_hormiga, c.presupuesto_mensual, c.activa, c.creado_en,
                COUNT(m.id) AS movimientos,
                COALESCE(SUM(m.monto), 0) AS total
           FROM categorias c
           LEFT JOIN movimientos m ON m.categoria_id = c.id AND m.usuario_id = c.usuario_id
          WHERE c.id = ? AND c.usuario_id = ?
          GROUP BY c.id, c.nombre, c.tipo, c.icono, c.color, c.es_gasto_hormiga, c.presupuesto_mensual, c.activa, c.creado_en'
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
    $comprobanteUrl = isset($row['comprobante_url']) && $row['comprobante_url'] !== '' ? (string) $row['comprobante_url'] : null;
    if ($comprobanteUrl !== null && strpos($comprobanteUrl, '/finanzas/uploads/recibos/') === 0) {
        $comprobanteUrl = '/finanzas/api/archivos/recibos/' . basename($comprobanteUrl);
    }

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
        'comprobante_url' => $comprobanteUrl,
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
    $email = kf_normalize_username((string) ($data['email'] ?? ''));
    $username = kf_normalize_username((string) ($data['username'] ?? ''));
    $pin = (string) ($data['pin'] ?? '');
    $avatarColor = trim((string) ($data['avatar_color'] ?? '#0F766E'));

    if ($nombre === '' || mb_strlen($nombre) > 100) {
        kf_error('El nombre es obligatorio (máximo 100 caracteres).', 422);
    }
    if (mb_strlen($email) > 120 || !filter_var($email, FILTER_VALIDATE_EMAIL)) {
        kf_error('Ingresa un correo electrónico válido.', 422);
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
    kf_ensure_avatar_column($pdo);
    $check = $pdo->prepare('SELECT id FROM usuarios WHERE username = ? OR email = ? LIMIT 1');
    $check->execute([$username, $email]);
    if ($check->fetch()) {
        kf_error('Ese usuario o correo ya está registrado.', 409);
    }

    $pinHash = password_hash($pin, PASSWORD_DEFAULT);

    $pdo->beginTransaction();
    try {
        $stmt = $pdo->prepare(
            'INSERT INTO usuarios (nombre, username, email, pin_hash, avatar_color, tema_preferido, color_acento)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([$nombre, $username, $email, $pinHash, $avatarColor, 'system', $avatarColor]);
        $usuarioId = (int) $pdo->lastInsertId();

        kf_seed_default_categories($pdo, $usuarioId);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }

    kf_create_session($usuarioId);

    $stmt = $pdo->prepare(
        'SELECT id, nombre, username, email, avatar_color, avatar_url, tema_preferido, color_acento, creado_en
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
        kf_error('Ingresa tu usuario o correo y PIN/contraseña.', 422);
    }

    $pdo = kf_pdo();
    kf_ensure_avatar_column($pdo);
    $stmt = $pdo->prepare(
        'SELECT id, nombre, username, email, pin_hash, avatar_color, avatar_url, tema_preferido, color_acento, creado_en
           FROM usuarios
          WHERE username = ? OR email = ?
          LIMIT 1'
    );
    $stmt->execute([$username, $username]);
    $row = $stmt->fetch();

    if (!is_array($row) || !password_verify($pin, (string) $row['pin_hash'])) {
        kf_error('Usuario/correo o PIN/contraseña incorrectos.', 401);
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

if ($uri === '/auth/forgot-password') {
    if ($method !== 'POST') {
        kf_error('Método no permitido.', 405);
    }

    $data = kf_body();
    $email = kf_normalize_username((string) ($data['email'] ?? $data['username'] ?? ''));
    if (!filter_var($email, FILTER_VALIDATE_EMAIL)) {
        kf_error('Ingresa un correo electrónico válido.', 422);
    }

    $pdo = kf_pdo();
    kf_ensure_avatar_column($pdo);
    $stmt = $pdo->prepare('SELECT id, nombre, username, email, pin_hash FROM usuarios WHERE email = ? OR username = ? LIMIT 1');
    $stmt->execute([$email, $email]);
    $row = $stmt->fetch();

    if (is_array($row)) {
        $destEmail = !empty($row['email']) ? (string) $row['email'] : (string) $row['username'];
        if (filter_var($destEmail, FILTER_VALIDATE_EMAIL)) {
            $jwt = kf_jwt_encode([
                'sub' => (int) $row['id'],
                'email' => $destEmail,
                'purpose' => 'reset_pin',
                'pvh' => substr(hash('sha256', (string) $row['pin_hash']), 0, 12),
            ], 900);

            $scheme = kf_is_https() ? 'https' : 'http';
            $host = $_SERVER['HTTP_HOST'] ?? 'kevscl.com';
            $resetUrl = $scheme . '://' . $host . '/finanzas/reset-password?token=' . urlencode($jwt);

            kf_send_reset_email($destEmail, (string) $row['nombre'], $resetUrl);
        }
    }

    kf_json([
        'ok' => true,
        'message' => 'Si el correo está registrado, recibirás un enlace de recuperación válido por 15 minutos.',
    ]);
}

if ($uri === '/auth/reset-password') {
    if ($method !== 'POST') {
        kf_error('Método no permitido.', 405);
    }

    $data = kf_body();
    $token = trim((string) ($data['token'] ?? ''));
    $pinNuevo = (string) ($data['pin_nuevo'] ?? '');

    if ($token === '') {
        kf_error('Token de recuperación faltante.', 422);
    }
    if (mb_strlen($pinNuevo) < 4 || mb_strlen($pinNuevo) > 64) {
        kf_error('El nuevo PIN/contraseña debe tener entre 4 y 64 caracteres.', 422);
    }

    $claims = kf_jwt_decode($token);
    if ($claims === null || ($claims['purpose'] ?? '') !== 'reset_pin') {
        kf_error('El enlace de recuperación es inválido o ya expiró.', 400);
    }

    $uid = (int) ($claims['sub'] ?? 0);
    $pvh = (string) ($claims['pvh'] ?? '');
    if ($uid <= 0 || $pvh === '') {
        kf_error('Token de recuperación inválido.', 400);
    }

    $pdo = kf_pdo();
    $stmt = $pdo->prepare('SELECT id, pin_hash FROM usuarios WHERE id = ? LIMIT 1');
    $stmt->execute([$uid]);
    $row = $stmt->fetch();

    if (!is_array($row)) {
        kf_error('Usuario no encontrado.', 404);
    }

    $expectedPvh = substr(hash('sha256', (string) $row['pin_hash']), 0, 12);
    if (!hash_equals($expectedPvh, $pvh)) {
        kf_error('Este enlace ya fue utilizado. Solicita uno nuevo si lo necesitas.', 400);
    }

    $newHash = password_hash($pinNuevo, PASSWORD_DEFAULT);
    $pdo->prepare('UPDATE usuarios SET pin_hash = ? WHERE id = ?')->execute([$newHash, $uid]);

    $cerrarSesiones = !array_key_exists('cerrar_sesiones', $data) || !empty($data['cerrar_sesiones']);
    $cerradas = 0;
    if ($cerrarSesiones) {
        $delStmt = $pdo->prepare('DELETE FROM sesiones WHERE usuario_id = ?');
        $delStmt->execute([$uid]);
        $cerradas = $delStmt->rowCount();
    }

    kf_json([
        'ok' => true,
        'cerradas' => $cerradas,
        'message' => $cerrarSesiones
            ? 'Tu PIN/contraseña se actualizó y se cerraron tus demás sesiones.'
            : 'Tu PIN/contraseña se actualizó manteniendo tus sesiones abiertas.',
    ]);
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

        $email = array_key_exists('email', $data)
            ? kf_normalize_username((string) $data['email'])
            : ($currentUser['email'] ?? null);
        if ($email !== null && $email !== '' && (mb_strlen($email) > 120 || !filter_var($email, FILTER_VALIDATE_EMAIL))) {
            kf_error('Ingresa un correo electrónico válido.', 422);
        }
        if ($email === '') {
            $email = null;
        }

        if ($username !== $currentUser['username']) {
            $check = $pdo->prepare('SELECT id FROM usuarios WHERE username = ? AND id <> ? LIMIT 1');
            $check->execute([$username, $usuarioId]);
            if ($check->fetch()) {
                kf_error('Ese nombre de usuario ya está en uso.', 409);
            }
        }
        if ($email !== null && $email !== ($currentUser['email'] ?? null)) {
            $check = $pdo->prepare('SELECT id FROM usuarios WHERE email = ? AND id <> ? LIMIT 1');
            $check->execute([$email, $usuarioId]);
            if ($check->fetch()) {
                kf_error('Ese correo electrónico ya está en uso.', 409);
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
                    SET nombre = ?, username = ?, email = ?, avatar_color = ?, tema_preferido = ?, color_acento = ?, pin_hash = ?
                  WHERE id = ?'
            );
            $stmt->execute([$nombre, $username, $email, $avatarColor, $tema, $acento, $newPinHash, $usuarioId]);
        } else {
            $stmt = $pdo->prepare(
                'UPDATE usuarios
                    SET nombre = ?, username = ?, email = ?, avatar_color = ?, tema_preferido = ?, color_acento = ?
                  WHERE id = ?'
            );
            $stmt->execute([$nombre, $username, $email, $avatarColor, $tema, $acento, $usuarioId]);
        }

        $stmt = $pdo->prepare(
            'SELECT id, nombre, username, email, avatar_color, avatar_url, tema_preferido, color_acento, creado_en
               FROM usuarios WHERE id = ?'
        );
        $stmt->execute([$usuarioId]);

        kf_json(['ok' => true, 'usuario' => kf_map_usuario($stmt->fetch())]);
    }

    kf_error('Método no permitido.', 405);
}

// ---------------------------------------------------------------------------
//  /perfil/avatar
// ---------------------------------------------------------------------------

if ($uri === '/perfil/avatar') {
    $uploadBase = dirname(__DIR__) . '/uploads/avatars';

    $deleteOldAvatar = static function (?string $url) use ($uploadBase): void {
        if (!$url) {
            return;
        }
        $basename = basename(parse_url($url, PHP_URL_PATH) ?: '');
        if ($basename !== '' && preg_match('/^u\d+_[a-f0-9]+\.(jpg|png|webp)$/', $basename)) {
            $oldPath = $uploadBase . '/' . $basename;
            if (is_file($oldPath)) {
                @unlink($oldPath);
            }
        }
    };

    if ($method === 'POST') {
        if (!isset($_FILES['avatar']) || !is_array($_FILES['avatar'])) {
            kf_error('No se recibió ninguna imagen.', 422);
        }

        $file = $_FILES['avatar'];
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            kf_error('Error al subir la imagen.', 422);
        }

        $size = (int) ($file['size'] ?? 0);
        if ($size <= 0 || $size > 2 * 1024 * 1024) {
            kf_error('La imagen debe pesar máximo 2 MB.', 422);
        }

        $tmp = (string) ($file['tmp_name'] ?? '');
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime = $finfo->file($tmp);

        $extMap = [
            'image/jpeg' => 'jpg',
            'image/png' => 'png',
            'image/webp' => 'webp',
        ];
        if (!is_string($mime) || !isset($extMap[$mime])) {
            kf_error('Formato no válido. Usa JPG, PNG o WebP.', 422);
        }

        if (@getimagesize($tmp) === false) {
            kf_error('El archivo no es una imagen válida.', 422);
        }

        if (!is_dir($uploadBase) && !mkdir($uploadBase, 0755, true) && !is_dir($uploadBase)) {
            kf_error('No se pudo crear el directorio de avatares.', 500);
        }

        $uploadsRoot = dirname($uploadBase);
        $htaccessPath = $uploadsRoot . '/.htaccess';
        @file_put_contents($htaccessPath, "Require all denied\n");

        $filename = sprintf('u%d_%s.%s', $usuarioId, bin2hex(random_bytes(8)), $extMap[$mime]);
        $dest = $uploadBase . '/' . $filename;

        if (!move_uploaded_file($tmp, $dest)) {
            kf_error('No se pudo guardar la imagen en el servidor.', 500);
        }

        $deleteOldAvatar($currentUser['avatar_url'] ?? null);
        $avatarUrl = '/finanzas/api/archivos/avatars/' . $filename;

        $pdo = kf_pdo();
        $pdo->prepare('UPDATE usuarios SET avatar_url = ? WHERE id = ?')->execute([$avatarUrl, $usuarioId]);

        $stmt = $pdo->prepare(
            'SELECT id, nombre, username, avatar_color, avatar_url, tema_preferido, color_acento, creado_en
               FROM usuarios WHERE id = ?'
        );
        $stmt->execute([$usuarioId]);

        kf_json(['ok' => true, 'usuario' => kf_map_usuario($stmt->fetch())]);
    }

    if ($method === 'DELETE') {
        $deleteOldAvatar($currentUser['avatar_url'] ?? null);

        $pdo = kf_pdo();
        $pdo->prepare('UPDATE usuarios SET avatar_url = NULL WHERE id = ?')->execute([$usuarioId]);

        $stmt = $pdo->prepare(
            'SELECT id, nombre, username, avatar_color, avatar_url, tema_preferido, color_acento, creado_en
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
            "SELECT c.id, c.nombre, c.tipo, c.icono, c.color, c.es_gasto_hormiga, c.presupuesto_mensual, c.activa, c.creado_en,
                    COUNT(m.id) AS movimientos,
                    COALESCE(SUM(m.monto), 0) AS total
               FROM categorias c
               LEFT JOIN movimientos m ON m.categoria_id = c.id AND m.usuario_id = c.usuario_id
              WHERE c.usuario_id = ?
              GROUP BY c.id, c.nombre, c.tipo, c.icono, c.color, c.es_gasto_hormiga, c.presupuesto_mensual, c.activa, c.creado_en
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
        $presupuesto = null;
        if ($tipo === 'egreso' && isset($data['presupuesto_mensual']) && $data['presupuesto_mensual'] !== '' && $data['presupuesto_mensual'] !== null) {
            $pVal = round((float) $data['presupuesto_mensual'], 2);
            if ($pVal > 0) {
                $presupuesto = $pVal;
            }
        }
        $activa = array_key_exists('activa', $data) ? (!empty($data['activa']) ? 1 : 0) : 1;

        try {
            $stmt = kf_pdo()->prepare(
                'INSERT INTO categorias (usuario_id, nombre, tipo, icono, color, es_gasto_hormiga, presupuesto_mensual, activa)
                 VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
            );
            $stmt->execute([$usuarioId, $nombre, $tipo, $icono, $color, $hormiga, $presupuesto, $activa]);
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
        $presupuesto = $current['presupuesto_mensual'] ?? null;
        if (array_key_exists('presupuesto_mensual', $data)) {
            $rawP = $data['presupuesto_mensual'];
            if ($rawP === null || $rawP === '') {
                $presupuesto = null;
            } else {
                $pVal = round((float) $rawP, 2);
                $presupuesto = $pVal > 0 ? $pVal : null;
            }
        }
        if ($tipo === 'ingreso') {
            $presupuesto = null;
        }
        $activa = array_key_exists('activa', $data)
            ? (!empty($data['activa']) ? 1 : 0)
            : ($current['activa'] ? 1 : 0);

        try {
            $stmt = kf_pdo()->prepare(
                'UPDATE categorias
                    SET nombre = ?, tipo = ?, icono = ?, color = ?, es_gasto_hormiga = ?, presupuesto_mensual = ?, activa = ?
                  WHERE id = ? AND usuario_id = ?'
            );
            $stmt->execute([$nombre, $tipo, $icono, $color, $hormiga, $presupuesto, $activa, $catId, $usuarioId]);
        } catch (PDOException $e) {
            if ($e->getCode() === '23000') {
                kf_error('Ya existe una categoría con ese nombre.', 409);
            }
            throw $e;
        }

        kf_json(['ok' => true, 'categoria' => kf_fetch_categoria($catId, $usuarioId)]);
    }

    if ($method === 'DELETE') {
        if (empty($currentUser['puede_eliminar_categorias'])) {
            kf_error('Solo el administrador puede eliminar categorías. Puedes desactivarlas con el interruptor.', 403);
        }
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
        $limit = max(1, min(1000, (int) ($_GET['limit'] ?? 50)));
        $cursorRaw = trim((string) ($_GET['cursor'] ?? ''));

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

        $listWhere = $where;
        $listParams = $params;
        if ($cursorRaw !== '') {
            $decoded = kf_decode_cursor($cursorRaw);
            if ($decoded === null) {
                kf_error('Cursor de paginación inválido.', 400);
            }
            $listWhere .= ' AND (m.fecha < ? OR (m.fecha = ? AND m.id < ?))';
            $listParams[] = $decoded['fecha'];
            $listParams[] = $decoded['fecha'];
            $listParams[] = $decoded['id'];
        }

        $fetchLimit = $limit + 1;
        $listStmt = $pdo->prepare(
            "SELECT m.*, c.nombre AS categoria_nombre, c.icono AS categoria_icono,
                    c.color AS categoria_color, c.es_gasto_hormiga
               FROM movimientos m
               LEFT JOIN categorias c ON c.id = m.categoria_id AND c.usuario_id = m.usuario_id
              WHERE {$listWhere}
              ORDER BY m.fecha DESC, m.id DESC
              LIMIT {$fetchLimit}"
        );
        $listStmt->execute($listParams);
        $rows = $listStmt->fetchAll();

        $hasMore = count($rows) > $limit;
        if ($hasMore) {
            array_pop($rows);
        }
        $nextCursor = null;
        if ($hasMore && !empty($rows)) {
            $last = $rows[count($rows) - 1];
            $nextCursor = kf_encode_cursor((string) $last['fecha'], (int) $last['id']);
        }

        kf_json([
            'ok' => true,
            'movimientos' => array_map('kf_map_movimiento', $rows),
            'total' => (int) $agg['total'],
            'totales' => [
                'ingresos' => kf_money($agg['ingresos']),
                'egresos' => kf_money($agg['egresos']),
            ],
            'limit' => $limit,
            'has_more' => $hasMore,
            'next_cursor' => $nextCursor,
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

if ($uri === '/movimientos/plantillas' && $method === 'GET') {
    $stmt = kf_pdo()->prepare(
        "SELECT m.tipo, m.monto, m.categoria_id, m.medio_pago, m.nota,
                c.nombre AS categoria, c.icono AS categoria_icono, c.color AS categoria_color,
                COUNT(*) AS usos, MAX(m.fecha) AS ultima_fecha
           FROM movimientos m
           LEFT JOIN categorias c ON c.id = m.categoria_id AND c.usuario_id = m.usuario_id
          WHERE m.usuario_id = ?
          GROUP BY m.tipo, m.monto, m.categoria_id, m.medio_pago, m.nota, c.nombre, c.icono, c.color
          ORDER BY usos DESC, ultima_fecha DESC
          LIMIT 6"
    );
    $stmt->execute([$usuarioId]);

    $plantillas = array_map(static function (array $row): array {
        return [
            'tipo' => (string) $row['tipo'],
            'monto' => round((float) $row['monto'], 2),
            'categoria_id' => $row['categoria_id'] !== null ? (int) $row['categoria_id'] : null,
            'categoria' => $row['categoria'] ?? null,
            'categoria_icono' => $row['categoria_icono'] ?? null,
            'categoria_color' => $row['categoria_color'] ?? null,
            'medio_pago' => (string) $row['medio_pago'],
            'nota' => $row['nota'] !== null ? (string) $row['nota'] : null,
        ];
    }, $stmt->fetchAll());

    kf_json(['ok' => true, 'plantillas' => $plantillas]);
}

if (preg_match('#^/movimientos/(\d+)/comprobante$#', $uri, $matches)) {
    $movId = (int) $matches[1];
    $current = kf_fetch_movimiento($movId, $usuarioId);
    $uploadBase = dirname(__DIR__) . '/uploads/recibos';

    $deleteOldReceipt = static function (?string $url) use ($uploadBase): void {
        if (!$url) {
            return;
        }
        $basename = basename(parse_url($url, PHP_URL_PATH) ?: '');
        if ($basename !== '' && preg_match('/^r\d+_[a-f0-9]+\.(jpg|png|webp)$/', $basename)) {
            $oldPath = $uploadBase . '/' . $basename;
            if (is_file($oldPath)) {
                @unlink($oldPath);
            }
        }
    };

    if ($method === 'POST') {
        if (!isset($_FILES['comprobante']) || !is_array($_FILES['comprobante'])) {
            kf_error('No se recibió ninguna imagen.', 422);
        }
        $file = $_FILES['comprobante'];
        if (($file['error'] ?? UPLOAD_ERR_NO_FILE) !== UPLOAD_ERR_OK) {
            kf_error('Error al subir el comprobante.', 422);
        }
        $size = (int) ($file['size'] ?? 0);
        if ($size <= 0 || $size > 3 * 1024 * 1024) {
            kf_error('El comprobante debe pesar máximo 3 MB.', 422);
        }
        $tmp = (string) ($file['tmp_name'] ?? '');
        $finfo = new finfo(FILEINFO_MIME_TYPE);
        $mime = $finfo->file($tmp);
        $extMap = ['image/jpeg' => 'jpg', 'image/png' => 'png', 'image/webp' => 'webp'];
        if (!is_string($mime) || !isset($extMap[$mime]) || @getimagesize($tmp) === false) {
            kf_error('Formato no válido. Usa JPG, PNG o WebP.', 422);
        }
        if (!is_dir($uploadBase) && !mkdir($uploadBase, 0755, true) && !is_dir($uploadBase)) {
            kf_error('No se pudo crear el directorio de recibos.', 500);
        }
        $uploadsRoot = dirname($uploadBase);
        $htaccessPath = $uploadsRoot . '/.htaccess';
        @file_put_contents($htaccessPath, "Require all denied\n");
        $filename = sprintf('r%d_%s.%s', $usuarioId, bin2hex(random_bytes(8)), $extMap[$mime]);
        if (!move_uploaded_file($tmp, $uploadBase . '/' . $filename)) {
            kf_error('No se pudo guardar el comprobante.', 500);
        }
        $deleteOldReceipt($current['comprobante_url'] ?? null);
        $url = '/finanzas/api/archivos/recibos/' . $filename;
        kf_pdo()->prepare('UPDATE movimientos SET comprobante_url = ? WHERE id = ? AND usuario_id = ?')
            ->execute([$url, $movId, $usuarioId]);

        kf_json(['ok' => true, 'movimiento' => kf_fetch_movimiento($movId, $usuarioId)]);
    }

    if ($method === 'DELETE') {
        $deleteOldReceipt($current['comprobante_url'] ?? null);
        kf_pdo()->prepare('UPDATE movimientos SET comprobante_url = NULL WHERE id = ? AND usuario_id = ?')
            ->execute([$movId, $usuarioId]);
        kf_json(['ok' => true, 'movimiento' => kf_fetch_movimiento($movId, $usuarioId)]);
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
    $quincena = trim((string) ($_GET['quincena'] ?? 'all'));

    $where = 'm.usuario_id = ?';
    $params = [$usuarioId];
    $tWhere = 't.usuario_id = ?';
    $tParams = [$usuarioId];

    if ($periodo !== '' && $periodo !== 'all') {
        $where .= ' AND m.periodo = ?';
        $params[] = $periodo;
        $tWhere .= ' AND t.periodo = ?';
        $tParams[] = $periodo;
    }

    if (in_array($quincena, ['Quincena 1', 'Quincena 2'], true)) {
        $where .= ' AND m.quincena = ?';
        $params[] = $quincena;
        if ($quincena === 'Quincena 1') {
            $tWhere .= ' AND DAY(t.fecha) <= 15';
        } else {
            $tWhere .= ' AND DAY(t.fecha) > 15';
        }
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

    // Ajustar saldos por medio de pago con transferencias (sin afectar ingresos/egresos)
    $tStmt = $pdo->prepare(
        "SELECT t.origen, t.destino, SUM(t.monto) AS total
           FROM transferencias t
          WHERE {$tWhere}
          GROUP BY t.origen, t.destino"
    );
    $tStmt->execute($tParams);
    $transfAdj = [];
    foreach ($tStmt->fetchAll() as $tRow) {
        $amt = round((float) $tRow['total'], 2);
        $orig = (string) $tRow['origen'];
        $dest = (string) $tRow['destino'];
        $transfAdj[$orig] = ($transfAdj[$orig] ?? 0.0) - $amt;
        $transfAdj[$dest] = ($transfAdj[$dest] ?? 0.0) + $amt;
    }

    $medios = [];
    foreach (KF_MEDIOS as $nombreMedio) {
        $ing = $mediosMap[$nombreMedio]['ingresos'] ?? 0.0;
        $egr = $mediosMap[$nombreMedio]['egresos'] ?? 0.0;
        $adj = $transfAdj[$nombreMedio] ?? 0.0;
        $medios[] = [
            'medio_pago' => $nombreMedio,
            'ingresos' => $ing,
            'egresos' => $egr,
            'balance' => round($ing - $egr + $adj, 2),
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
                c.presupuesto_mensual,
                SUM(m.monto) AS total
           FROM movimientos m
           LEFT JOIN categorias c ON c.id = m.categoria_id AND c.usuario_id = m.usuario_id
          WHERE {$where} AND m.tipo = 'egreso'
          GROUP BY c.id, c.nombre, c.icono, c.color, c.es_gasto_hormiga, c.presupuesto_mensual
          ORDER BY total DESC"
    );
    $stmt->execute($params);

    $categorias = [];
    foreach ($stmt->fetchAll() as $row) {
        $totalCat = round((float) $row['total'], 2);
        $presupuesto = $row['presupuesto_mensual'] !== null ? round((float) $row['presupuesto_mensual'], 2) : null;
        $categorias[] = [
            'id' => $row['id'] !== null ? (int) $row['id'] : null,
            'nombre' => (string) $row['nombre'],
            'icono' => (string) $row['icono'],
            'color' => (string) $row['color'],
            'total' => $totalCat,
            'pct' => kf_pct($totalCat, $egresos),
            'es_gasto_hormiga' => (bool) (int) $row['es_gasto_hormiga'],
            'presupuesto_mensual' => $presupuesto,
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
        'quincena' => $quincena,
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

// ---------------------------------------------------------------------------
//  /sesiones y /sesiones/otras
// ---------------------------------------------------------------------------

if ($uri === '/sesiones' && $method === 'GET') {
    $currentHash = kf_current_token_hash();
    $stmt = kf_pdo()->prepare(
        'SELECT id, token_hash, user_agent, expira_en, creado_en
           FROM sesiones
          WHERE usuario_id = ? AND expira_en > NOW()
          ORDER BY creado_en DESC'
    );
    $stmt->execute([$usuarioId]);

    $sesiones = array_map(static function (array $row) use ($currentHash): array {
        return [
            'id' => (int) $row['id'],
            'user_agent' => (string) ($row['user_agent'] ?? 'Navegador desconocido'),
            'es_actual' => $currentHash !== null && hash_equals($currentHash, (string) $row['token_hash']),
            'expira_en' => (string) $row['expira_en'],
            'creado_en' => (string) $row['creado_en'],
        ];
    }, $stmt->fetchAll());

    kf_json(['ok' => true, 'sesiones' => $sesiones]);
}

if ($uri === '/sesiones/otras' && $method === 'DELETE') {
    $currentHash = kf_current_token_hash();
    if ($currentHash !== null) {
        $stmt = kf_pdo()->prepare('DELETE FROM sesiones WHERE usuario_id = ? AND token_hash <> ?');
        $stmt->execute([$usuarioId, $currentHash]);
    } else {
        $stmt = kf_pdo()->prepare('DELETE FROM sesiones WHERE usuario_id = ?');
        $stmt->execute([$usuarioId]);
    }

    kf_json(['ok' => true, 'cerradas' => $stmt->rowCount()]);
}

if (preg_match('#^/sesiones/(\d+)$#', $uri, $matches) && $method === 'DELETE') {
    $stmt = kf_pdo()->prepare('DELETE FROM sesiones WHERE id = ? AND usuario_id = ?');
    $stmt->execute([(int) $matches[1], $usuarioId]);
    if ($stmt->rowCount() === 0) {
        kf_error('Sesión no encontrada.', 404);
    }
    kf_json(['ok' => true]);
}

// ---------------------------------------------------------------------------
//  /transferencias y /transferencias/{id}
// ---------------------------------------------------------------------------

if ($uri === '/transferencias') {
    if ($method === 'GET') {
        $stmt = kf_pdo()->prepare(
            'SELECT id, monto, fecha, periodo, origen, destino, nota, creado_en
               FROM transferencias
              WHERE usuario_id = ?
              ORDER BY fecha DESC, id DESC
              LIMIT 100'
        );
        $stmt->execute([$usuarioId]);
        $rows = array_map(static fn (array $r): array => [
            'id' => (int) $r['id'],
            'monto' => round((float) $r['monto'], 2),
            'fecha' => (string) $r['fecha'],
            'periodo' => (string) $r['periodo'],
            'origen' => (string) $r['origen'],
            'destino' => (string) $r['destino'],
            'nota' => $r['nota'] !== null ? (string) $r['nota'] : null,
            'creado_en' => (string) $r['creado_en'],
        ], $stmt->fetchAll());

        kf_json(['ok' => true, 'transferencias' => $rows]);
    }

    if ($method === 'POST') {
        $data = kf_body();
        $monto = round((float) ($data['monto'] ?? 0), 2);
        $fecha = (string) ($data['fecha'] ?? date('Y-m-d'));
        $origen = (string) ($data['origen'] ?? '');
        $destino = (string) ($data['destino'] ?? '');
        $nota = trim((string) ($data['nota'] ?? '')) ?: null;

        if ($monto <= 0) {
            kf_error('El monto debe ser mayor a 0.', 422);
        }
        if (!kf_valid_date($fecha)) {
            kf_error('Fecha inválida.', 422);
        }
        if (!in_array($origen, KF_MEDIOS, true) || !in_array($destino, KF_MEDIOS, true)) {
            kf_error('Medios de pago inválidos.', 422);
        }
        if ($origen === $destino) {
            kf_error('El origen y el destino deben ser distintos.', 422);
        }

        $periodo = kf_periodo_from_date($fecha);
        $pdo = kf_pdo();
        $stmt = $pdo->prepare(
            'INSERT INTO transferencias (usuario_id, monto, fecha, periodo, origen, destino, nota)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([$usuarioId, $monto, $fecha, $periodo, $origen, $destino, $nota]);

        kf_json(['ok' => true, 'id' => (int) $pdo->lastInsertId()], 201);
    }

    kf_error('Método no permitido.', 405);
}

if (preg_match('#^/transferencias/(\d+)$#', $uri, $matches) && $method === 'DELETE') {
    $stmt = kf_pdo()->prepare('DELETE FROM transferencias WHERE id = ? AND usuario_id = ?');
    $stmt->execute([(int) $matches[1], $usuarioId]);
    if ($stmt->rowCount() === 0) {
        kf_error('Transferencia no encontrada.', 404);
    }
    kf_json(['ok' => true]);
}

// ---------------------------------------------------------------------------
//  /recurrentes, /recurrentes/{id}, /recurrentes/{id}/aplicar
// ---------------------------------------------------------------------------

if ($uri === '/recurrentes') {
    if ($method === 'GET') {
        $stmt = kf_pdo()->prepare(
            'SELECT r.*, c.nombre AS categoria_nombre, c.icono AS categoria_icono, c.color AS categoria_color
               FROM recurrentes r
               LEFT JOIN categorias c ON c.id = r.categoria_id AND c.usuario_id = r.usuario_id
              WHERE r.usuario_id = ?
              ORDER BY r.activo DESC, r.dia_corte ASC, r.nombre ASC'
        );
        $stmt->execute([$usuarioId]);
        $rows = array_map(static fn (array $r): array => [
            'id' => (int) $r['id'],
            'nombre' => (string) $r['nombre'],
            'tipo' => (string) $r['tipo'],
            'monto' => round((float) $r['monto'], 2),
            'categoria_id' => $r['categoria_id'] !== null ? (int) $r['categoria_id'] : null,
            'categoria' => $r['categoria_nombre'] ?? null,
            'categoria_icono' => $r['categoria_icono'] ?? null,
            'categoria_color' => $r['categoria_color'] ?? null,
            'medio_pago' => (string) $r['medio_pago'],
            'dia_corte' => (int) $r['dia_corte'],
            'activo' => (bool) (int) $r['activo'],
            'ultimo_aplicado' => $r['ultimo_aplicado'] !== null ? (string) $r['ultimo_aplicado'] : null,
        ], $stmt->fetchAll());

        kf_json(['ok' => true, 'recurrentes' => $rows]);
    }

    if ($method === 'POST') {
        $data = kf_body();
        $nombre = trim((string) ($data['nombre'] ?? ''));
        $tipo = (string) ($data['tipo'] ?? 'egreso');
        $monto = round((float) ($data['monto'] ?? 0), 2);
        $categoriaId = !empty($data['categoria_id']) ? (int) $data['categoria_id'] : null;
        $medio = (string) ($data['medio_pago'] ?? KF_MEDIOS[0]);
        $dia = max(1, min(31, (int) ($data['dia_corte'] ?? 1)));

        if ($nombre === '' || mb_strlen($nombre) > 100) {
            kf_error('El nombre es obligatorio.', 422);
        }
        if (!in_array($tipo, ['ingreso', 'egreso'], true) || $monto <= 0) {
            kf_error('Tipo o monto inválido.', 422);
        }
        if (!in_array($medio, KF_MEDIOS, true)) {
            kf_error('Medio de pago inválido.', 422);
        }
        if ($categoriaId !== null) {
            $chk = kf_pdo()->prepare('SELECT id FROM categorias WHERE id = ? AND usuario_id = ?');
            $chk->execute([$categoriaId, $usuarioId]);
            if (!$chk->fetch()) {
                kf_error('Categoría no encontrada.', 422);
            }
        }

        $pdo = kf_pdo();
        $stmt = $pdo->prepare(
            'INSERT INTO recurrentes (usuario_id, nombre, tipo, monto, categoria_id, medio_pago, dia_corte, activo)
             VALUES (?, ?, ?, ?, ?, ?, ?, 1)'
        );
        $stmt->execute([$usuarioId, $nombre, $tipo, $monto, $categoriaId, $medio, $dia]);
        kf_json(['ok' => true, 'id' => (int) $pdo->lastInsertId()], 201);
    }

    kf_error('Método no permitido.', 405);
}

if (preg_match('#^/recurrentes/(\d+)/aplicar$#', $uri, $matches) && $method === 'POST') {
    $recId = (int) $matches[1];
    $pdo = kf_pdo();
    $stmt = $pdo->prepare('SELECT * FROM recurrentes WHERE id = ? AND usuario_id = ?');
    $stmt->execute([$recId, $usuarioId]);
    $rec = $stmt->fetch();
    if (!is_array($rec)) {
        kf_error('Recurrente no encontrado.', 404);
    }

    $fecha = date('Y-m-d');
    $periodo = kf_periodo_from_date($fecha);
    $quincena = kf_quincena_from_date($fecha);

    $pdo->beginTransaction();
    try {
        $ins = $pdo->prepare(
            'INSERT INTO movimientos (usuario_id, tipo, monto, fecha, periodo, quincena, categoria_id, medio_pago, nota)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $ins->execute([
            $usuarioId,
            $rec['tipo'],
            $rec['monto'],
            $fecha,
            $periodo,
            $quincena,
            $rec['categoria_id'],
            $rec['medio_pago'],
            $rec['nombre'],
        ]);
        $movId = (int) $pdo->lastInsertId();
        $pdo->prepare('UPDATE recurrentes SET ultimo_aplicado = ? WHERE id = ? AND usuario_id = ?')
            ->execute([$fecha, $recId, $usuarioId]);
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        throw $e;
    }

    kf_json(['ok' => true, 'movimiento' => kf_fetch_movimiento($movId, $usuarioId)], 201);
}

if (preg_match('#^/recurrentes/(\d+)$#', $uri, $matches) && $method === 'DELETE') {
    $stmt = kf_pdo()->prepare('DELETE FROM recurrentes WHERE id = ? AND usuario_id = ?');
    $stmt->execute([(int) $matches[1], $usuarioId]);
    if ($stmt->rowCount() === 0) {
        kf_error('Recurrente no encontrado.', 404);
    }
    kf_json(['ok' => true]);
}

// ---------------------------------------------------------------------------
//  /metas, /metas/{id}, /metas/{id}/abonar
// ---------------------------------------------------------------------------

if ($uri === '/metas') {
    if ($method === 'GET') {
        $stmt = kf_pdo()->prepare(
            'SELECT * FROM metas WHERE usuario_id = ? ORDER BY completada ASC, creado_en DESC'
        );
        $stmt->execute([$usuarioId]);
        $rows = array_map(static fn (array $r): array => [
            'id' => (int) $r['id'],
            'nombre' => (string) $r['nombre'],
            'monto_objetivo' => round((float) $r['monto_objetivo'], 2),
            'monto_actual' => round((float) $r['monto_actual'], 2),
            'icono' => (string) ($r['icono'] ?? 'savings'),
            'color' => (string) ($r['color'] ?? '#0F766E'),
            'fecha_limite' => $r['fecha_limite'] !== null ? (string) $r['fecha_limite'] : null,
            'completada' => (bool) (int) $r['completada'],
        ], $stmt->fetchAll());

        kf_json(['ok' => true, 'metas' => $rows]);
    }

    if ($method === 'POST') {
        $data = kf_body();
        $nombre = trim((string) ($data['nombre'] ?? ''));
        $objetivo = round((float) ($data['monto_objetivo'] ?? 0), 2);
        $actual = max(0.0, round((float) ($data['monto_actual'] ?? 0), 2));
        $icono = trim((string) ($data['icono'] ?? 'savings'));
        $color = trim((string) ($data['color'] ?? '#0F766E'));
        $fechaLimite = !empty($data['fecha_limite']) && kf_valid_date((string) $data['fecha_limite'])
            ? (string) $data['fecha_limite']
            : null;

        if ($nombre === '' || $objetivo <= 0) {
            kf_error('Nombre y monto objetivo mayor a 0 son obligatorios.', 422);
        }
        if (!preg_match('/^[a-z0-9_]{1,50}$/', $icono)) {
            $icono = 'savings';
        }
        if (!kf_valid_hex_color($color)) {
            $color = '#0F766E';
        }

        $completada = $actual >= $objetivo ? 1 : 0;
        $pdo = kf_pdo();
        $stmt = $pdo->prepare(
            'INSERT INTO metas (usuario_id, nombre, monto_objetivo, monto_actual, icono, color, fecha_limite, completada)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)'
        );
        $stmt->execute([$usuarioId, $nombre, $objetivo, $actual, $icono, $color, $fechaLimite, $completada]);
        kf_json(['ok' => true, 'id' => (int) $pdo->lastInsertId()], 201);
    }

    kf_error('Método no permitido.', 405);
}

if (preg_match('#^/metas/(\d+)/abonar$#', $uri, $matches) && $method === 'POST') {
    $metaId = (int) $matches[1];
    $data = kf_body();
    $abono = round((float) ($data['monto'] ?? 0), 2);
    if ($abono <= 0) {
        kf_error('El abono debe ser mayor a 0.', 422);
    }

    $pdo = kf_pdo();
    $stmt = $pdo->prepare('SELECT * FROM metas WHERE id = ? AND usuario_id = ?');
    $stmt->execute([$metaId, $usuarioId]);
    $meta = $stmt->fetch();
    if (!is_array($meta)) {
        kf_error('Meta no encontrada.', 404);
    }

    $nuevoActual = round((float) $meta['monto_actual'] + $abono, 2);
    $completada = $nuevoActual >= (float) $meta['monto_objetivo'] ? 1 : 0;

    $pdo->prepare('UPDATE metas SET monto_actual = ?, completada = ? WHERE id = ? AND usuario_id = ?')
        ->execute([$nuevoActual, $completada, $metaId, $usuarioId]);

    kf_json(['ok' => true, 'monto_actual' => $nuevoActual, 'completada' => (bool) $completada]);
}

if (preg_match('#^/metas/(\d+)/retirar$#', $uri, $matches) && $method === 'POST') {
    $metaId = (int) $matches[1];
    $data = kf_body();
    $retiro = round((float) ($data['monto'] ?? 0), 2);
    if ($retiro <= 0) {
        kf_error('El monto a retirar debe ser mayor a 0.', 422);
    }

    $pdo = kf_pdo();
    $stmt = $pdo->prepare('SELECT * FROM metas WHERE id = ? AND usuario_id = ?');
    $stmt->execute([$metaId, $usuarioId]);
    $meta = $stmt->fetch();
    if (!is_array($meta)) {
        kf_error('Meta no encontrada.', 404);
    }

    $nuevoActual = max(0.0, round((float) $meta['monto_actual'] - $retiro, 2));
    $completada = $nuevoActual >= (float) $meta['monto_objetivo'] ? 1 : 0;

    $pdo->prepare('UPDATE metas SET monto_actual = ?, completada = ? WHERE id = ? AND usuario_id = ?')
        ->execute([$nuevoActual, $completada, $metaId, $usuarioId]);

    kf_json(['ok' => true, 'monto_actual' => $nuevoActual, 'completada' => (bool) $completada]);
}

if (preg_match('#^/metas/(\d+)$#', $uri, $matches)) {
    $metaId = (int) $matches[1];

    if ($method === 'PUT') {
        $pdo = kf_pdo();
        $stmt = $pdo->prepare('SELECT * FROM metas WHERE id = ? AND usuario_id = ?');
        $stmt->execute([$metaId, $usuarioId]);
        $current = $stmt->fetch();
        if (!is_array($current)) {
            kf_error('Meta no encontrada.', 404);
        }

        $data = kf_body();
        $nombre = array_key_exists('nombre', $data) ? trim((string) $data['nombre']) : (string) $current['nombre'];
        $objetivo = array_key_exists('monto_objetivo', $data)
            ? round((float) $data['monto_objetivo'], 2)
            : round((float) $current['monto_objetivo'], 2);
        $actual = array_key_exists('monto_actual', $data)
            ? max(0.0, round((float) $data['monto_actual'], 2))
            : round((float) $current['monto_actual'], 2);
        $icono = array_key_exists('icono', $data) ? trim((string) $data['icono']) : (string) $current['icono'];
        $color = array_key_exists('color', $data) ? trim((string) $data['color']) : (string) $current['color'];
        $fechaLimite = array_key_exists('fecha_limite', $data)
            ? (!empty($data['fecha_limite']) && kf_valid_date((string) $data['fecha_limite']) ? (string) $data['fecha_limite'] : null)
            : ($current['fecha_limite'] !== null ? (string) $current['fecha_limite'] : null);

        if ($nombre === '' || $objetivo <= 0) {
            kf_error('Nombre y monto objetivo mayor a 0 son obligatorios.', 422);
        }
        if (!preg_match('/^[a-z0-9_]{1,50}$/', $icono)) {
            $icono = 'savings';
        }
        if (!kf_valid_hex_color($color)) {
            $color = '#0F766E';
        }

        $completada = $actual >= $objetivo ? 1 : 0;
        $pdo->prepare(
            'UPDATE metas
                SET nombre = ?, monto_objetivo = ?, monto_actual = ?, icono = ?, color = ?, fecha_limite = ?, completada = ?
              WHERE id = ? AND usuario_id = ?'
        )->execute([$nombre, $objetivo, $actual, $icono, $color, $fechaLimite, $completada, $metaId, $usuarioId]);

        kf_json(['ok' => true]);
    }

    if ($method === 'DELETE') {
        $stmt = kf_pdo()->prepare('DELETE FROM metas WHERE id = ? AND usuario_id = ?');
        $stmt->execute([$metaId, $usuarioId]);
        if ($stmt->rowCount() === 0) {
            kf_error('Meta no encontrada.', 404);
        }
        kf_json(['ok' => true]);
    }

    kf_error('Método no permitido.', 405);
}

// ---------------------------------------------------------------------------
//  /archivos/{tipo}/{archivo} — Descarga privada autenticada por usuario
// ---------------------------------------------------------------------------

if (preg_match('#^/archivos/(avatars|recibos)/([a-zA-Z0-9_.-]+)$#', $uri, $matches) && $method === 'GET') {
    $tipo = $matches[1];
    $archivo = $matches[2];
    $prefix = $tipo === 'avatars' ? 'u' : 'r';

    if (!preg_match('/^' . $prefix . '(\d+)_[a-f0-9]+\.(jpg|png|webp)$/', $archivo, $fileMatch)) {
        kf_error('Archivo no encontrado.', 404);
    }

    $ownerId = (int) $fileMatch[1];
    if ($ownerId !== $usuarioId) {
        kf_error('No tienes permiso para acceder a este archivo.', 403);
    }

    $ext = $fileMatch[2];
    $baseDir = realpath(dirname(__DIR__) . '/uploads/' . $tipo);
    $filePath = $baseDir !== false ? realpath($baseDir . '/' . $archivo) : false;

    if ($baseDir === false || $filePath === false || strpos($filePath, $baseDir . DIRECTORY_SEPARATOR) !== 0 || !is_file($filePath)) {
        kf_error('Archivo no encontrado.', 404);
    }

    $mimeMap = ['jpg' => 'image/jpeg', 'png' => 'image/png', 'webp' => 'image/webp'];
    header('Content-Type: ' . $mimeMap[$ext]);
    header('Content-Length: ' . (string) filesize($filePath));
    header('Cache-Control: private, max-age=86400');
    header('X-Content-Type-Options: nosniff');
    readfile($filePath);
    exit;
}

kf_error('Ruta no encontrada.', 404);
