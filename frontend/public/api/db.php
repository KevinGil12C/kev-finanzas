<?php
declare(strict_types=1);

/**
 * KevFinanzas · Capa compartida de conexión, sesiones por cookie HttpOnly y utilidades.
 * Requiere PHP 8.0+ con la extensión PDO MySQL.
 */

const KF_SESSION_COOKIE = 'kevfinanzas_session';
const KF_COOKIE_PATH = '/finanzas/';

// ---------------------------------------------------------------------------
//  Respuestas JSON
// ---------------------------------------------------------------------------

function kf_json(array $data, int $status = 200): void
{
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function kf_error(string $message, int $status = 400, array $extra = []): void
{
    kf_json(['ok' => false, 'error' => $message] + $extra, $status);
}

// ---------------------------------------------------------------------------
//  Configuración
// ---------------------------------------------------------------------------

function kf_config(): array
{
    static $config = null;

    if (is_array($config)) {
        return $config;
    }

    $path = __DIR__ . '/config.php';
    if (!is_file($path)) {
        kf_error(
            'Falta api/config.php. Copia config.example.php, renómbralo y configura tus credenciales.',
            500
        );
    }

    $loaded = require $path;
    if (!is_array($loaded)) {
        kf_error('api/config.php debe devolver un arreglo de configuración.', 500);
    }

    $config = $loaded + [
        'DB_HOST' => 'localhost',
        'SESSION_DAYS' => 30,
        'APP_TZ' => 'America/Mexico_City',
    ];

    if (!empty($config['APP_TZ'])) {
        date_default_timezone_set((string) $config['APP_TZ']);
    }

    return $config;
}

// ---------------------------------------------------------------------------
//  Conexión PDO (singleton)
// ---------------------------------------------------------------------------

function kf_pdo(): PDO
{
    static $pdo = null;

    if ($pdo instanceof PDO) {
        return $pdo;
    }

    $config = kf_config();
    $dsn = sprintf(
        'mysql:host=%s;dbname=%s;charset=utf8mb4',
        (string) $config['DB_HOST'],
        (string) $config['DB_NAME']
    );

    $pdo = new PDO($dsn, (string) $config['DB_USER'], (string) $config['DB_PASS'], [
        PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
        PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        PDO::ATTR_EMULATE_PREPARES => false,
        PDO::ATTR_STRINGIFY_FETCHES => false,
    ]);

    return $pdo;
}

// ---------------------------------------------------------------------------
//  Sesiones Multi-Perfil por Cookie HttpOnly
// ---------------------------------------------------------------------------

function kf_is_https(): bool
{
    return (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
        || (($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? '') === 'https');
}

function kf_session_days(): int
{
    $days = (int) (kf_config()['SESSION_DAYS'] ?? 30);
    return $days > 0 ? $days : 30;
}

function kf_map_usuario(array $row): array
{
    return [
        'id' => (int) $row['id'],
        'nombre' => (string) $row['nombre'],
        'username' => (string) $row['username'],
        'avatar_color' => (string) ($row['avatar_color'] ?? '#0F766E'),
        'tema_preferido' => (string) ($row['tema_preferido'] ?? 'system'),
        'color_acento' => (string) ($row['color_acento'] ?? '#0F766E'),
        'creado_en' => $row['creado_en'] ?? null,
    ];
}

function kf_current_user(): ?array
{
    static $cached = false;
    if ($cached !== false) {
        return $cached;
    }

    $token = $_COOKIE[KF_SESSION_COOKIE] ?? '';
    if (!is_string($token) || !preg_match('/^[a-f0-9]{64}$/', $token)) {
        $cached = null;
        return null;
    }

    $tokenHash = hash('sha256', $token);
    $stmt = kf_pdo()->prepare(
        'SELECT u.id, u.nombre, u.username, u.avatar_color, u.tema_preferido, u.color_acento, u.creado_en
           FROM sesiones s
           INNER JOIN usuarios u ON u.id = s.usuario_id
          WHERE s.token_hash = ? AND s.expira_en > NOW()
          LIMIT 1'
    );
    $stmt->execute([$tokenHash]);
    $row = $stmt->fetch();

    if (!is_array($row)) {
        $cached = null;
        return null;
    }

    $cached = kf_map_usuario($row);
    return $cached;
}

function kf_require_user(): array
{
    $user = kf_current_user();
    if ($user === null) {
        kf_error('Sesión no iniciada o expirada. Inicia sesión para continuar.', 401);
    }

    return $user;
}

function kf_create_session(int $usuarioId): void
{
    $token = bin2hex(random_bytes(32));
    $tokenHash = hash('sha256', $token);
    $days = kf_session_days();
    $expiresAt = (new DateTimeImmutable('now'))
        ->modify("+{$days} days")
        ->format('Y-m-d H:i:s');
    $userAgent = mb_substr((string) ($_SERVER['HTTP_USER_AGENT'] ?? ''), 0, 255) ?: null;

    // Limpiar sesiones expiradas del usuario ocasionalmente
    $pdo = kf_pdo();
    $pdo->prepare('DELETE FROM sesiones WHERE usuario_id = ? AND expira_en <= NOW()')->execute([$usuarioId]);

    $stmt = $pdo->prepare(
        'INSERT INTO sesiones (usuario_id, token_hash, user_agent, expira_en) VALUES (?, ?, ?, ?)'
    );
    $stmt->execute([$usuarioId, $tokenHash, $userAgent, $expiresAt]);

    setcookie(KF_SESSION_COOKIE, $token, [
        'expires' => time() + 60 * 60 * 24 * $days,
        'path' => KF_COOKIE_PATH,
        'secure' => kf_is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

function kf_destroy_session(): void
{
    $token = $_COOKIE[KF_SESSION_COOKIE] ?? '';
    if (is_string($token) && preg_match('/^[a-f0-9]{64}$/', $token)) {
        $tokenHash = hash('sha256', $token);
        kf_pdo()->prepare('DELETE FROM sesiones WHERE token_hash = ?')->execute([$tokenHash]);
    }

    setcookie(KF_SESSION_COOKIE, '', [
        'expires' => time() - 3600,
        'path' => KF_COOKIE_PATH,
        'secure' => kf_is_https(),
        'httponly' => true,
        'samesite' => 'Lax',
    ]);
}

// ---------------------------------------------------------------------------
//  Categorías iniciales por usuario (13 base)
// ---------------------------------------------------------------------------

function kf_seed_default_categories(PDO $pdo, int $usuarioId): void
{
    $defaults = [
        ['Ingreso Quincenal', 'ingreso', 'payments', '#059669', 0],
        ['Ingreso Extra / Bono', 'ingreso', 'redeem', '#10B981', 0],
        ['Vivienda / Renta', 'egreso', 'home', '#1E293B', 0],
        ['Luz, Agua y Gas', 'egreso', 'bolt', '#D97706', 0],
        ['Internet, Cable y Streaming', 'egreso', 'router', '#2563EB', 0],
        ['Recargas y Plan Celular', 'egreso', 'smartphone', '#0284C7', 0],
        ['Suscripciones y Apps', 'egreso', 'subscriptions', '#4F46E5', 0],
        ['Gym y Suplementos', 'egreso', 'fitness_center', '#0F766E', 0],
        ['Despensa y Comida', 'egreso', 'shopping_cart', '#16A34A', 0],
        ['Transporte / Movilidad', 'egreso', 'directions_bus', '#475569', 0],
        ['Gasto Hormiga: Snacks / Bebidas', 'egreso', 'local_drink', '#EA580C', 1],
        ['Gasto Hormiga: Comida Calle / Café', 'egreso', 'local_cafe', '#DC2626', 1],
        ['Salidas y Entretenimiento', 'egreso', 'celebration', '#7C3AED', 0],
    ];

    $stmt = $pdo->prepare(
        'INSERT INTO categorias (usuario_id, nombre, tipo, icono, color, es_gasto_hormiga, activa)
         VALUES (?, ?, ?, ?, ?, ?, 1)'
    );

    foreach ($defaults as [$nombre, $tipo, $icono, $color, $hormiga]) {
        $stmt->execute([$usuarioId, $nombre, $tipo, $icono, $color, $hormiga]);
    }
}

// ---------------------------------------------------------------------------
//  Entrada / validación / formato
// ---------------------------------------------------------------------------

function kf_body(): array
{
    $raw = file_get_contents('php://input');
    if ($raw === false || trim($raw) === '') {
        return [];
    }

    $data = json_decode($raw, true);
    if (!is_array($data)) {
        kf_error('El cuerpo de la solicitud no es JSON válido.', 400);
    }

    return $data;
}

function kf_valid_date(string $value): bool
{
    if (!preg_match('/^\d{4}-\d{2}-\d{2}$/', $value)) {
        return false;
    }

    $date = DateTimeImmutable::createFromFormat('!Y-m-d', $value);

    return $date instanceof DateTimeImmutable && $date->format('Y-m-d') === $value;
}

function kf_valid_hex_color(string $value): bool
{
    return (bool) preg_match('/^#[0-9A-Fa-f]{6}$/', $value);
}

function kf_periodo_from_date(string $fecha): string
{
    $meses = [
        1 => 'Ene', 2 => 'Feb', 3 => 'Mar', 4 => 'Abr',
        5 => 'May', 6 => 'Jun', 7 => 'Jul', 8 => 'Ago',
        9 => 'Sep', 10 => 'Oct', 11 => 'Nov', 12 => 'Dic',
    ];

    $date = new DateTimeImmutable($fecha);

    return $meses[(int) $date->format('n')] . ' ' . $date->format('Y');
}

function kf_quincena_from_date(string $fecha): string
{
    $date = new DateTimeImmutable($fecha);

    return (int) $date->format('j') <= 15 ? 'Quincena 1' : 'Quincena 2';
}

function kf_pct(float $part, float $whole): float
{
    if ($whole <= 0) {
        return 0.0;
    }

    return round(($part / $whole) * 100, 2);
}

function kf_money($value): float
{
    return round((float) $value, 2);
}
