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

function kf_ensure_avatar_column(PDO $pdo): void
{
    static $checked = false;
    if ($checked) {
        return;
    }
    $checked = true;

    if (!$pdo->query("SHOW COLUMNS FROM usuarios LIKE 'email'")->fetch()) {
        $pdo->exec('ALTER TABLE usuarios ADD COLUMN email VARCHAR(120) NULL DEFAULT NULL AFTER username');
        $pdo->exec('ALTER TABLE usuarios ADD UNIQUE KEY uq_usuarios_email (email)');
    }
    if (!$pdo->query("SHOW COLUMNS FROM usuarios LIKE 'avatar_url'")->fetch()) {
        $pdo->exec('ALTER TABLE usuarios ADD COLUMN avatar_url VARCHAR(255) NULL DEFAULT NULL AFTER avatar_color');
    }
    if (!$pdo->query("SHOW COLUMNS FROM categorias LIKE 'presupuesto_mensual'")->fetch()) {
        $pdo->exec('ALTER TABLE categorias ADD COLUMN presupuesto_mensual DECIMAL(12,2) NULL DEFAULT NULL AFTER es_gasto_hormiga');
    }
    if (!$pdo->query("SHOW COLUMNS FROM movimientos LIKE 'comprobante_url'")->fetch()) {
        $pdo->exec('ALTER TABLE movimientos ADD COLUMN comprobante_url VARCHAR(255) NULL DEFAULT NULL AFTER nota');
    }

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS transferencias (
          id INT UNSIGNED NOT NULL AUTO_INCREMENT,
          usuario_id INT UNSIGNED NOT NULL,
          monto DECIMAL(12,2) NOT NULL,
          fecha DATE NOT NULL,
          periodo VARCHAR(20) NOT NULL,
          origen ENUM('Cuenta Bancaria / Débito','Billetera / Físico','Tarjeta de Crédito') NOT NULL,
          destino ENUM('Cuenta Bancaria / Débito','Billetera / Físico','Tarjeta de Crédito') NOT NULL,
          nota VARCHAR(255) NULL,
          creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          KEY idx_transf_usuario (usuario_id),
          KEY idx_transf_fecha (fecha),
          CONSTRAINT fk_transf_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE ON UPDATE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS recurrentes (
          id INT UNSIGNED NOT NULL AUTO_INCREMENT,
          usuario_id INT UNSIGNED NOT NULL,
          nombre VARCHAR(100) NOT NULL,
          tipo ENUM('ingreso','egreso') NOT NULL DEFAULT 'egreso',
          monto DECIMAL(12,2) NOT NULL,
          categoria_id INT UNSIGNED NULL,
          medio_pago ENUM('Cuenta Bancaria / Débito','Billetera / Físico','Tarjeta de Crédito') NOT NULL DEFAULT 'Cuenta Bancaria / Débito',
          dia_corte TINYINT UNSIGNED NOT NULL DEFAULT 1,
          activo TINYINT(1) NOT NULL DEFAULT 1,
          ultimo_aplicado DATE NULL DEFAULT NULL,
          creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          KEY idx_rec_usuario (usuario_id),
          CONSTRAINT fk_rec_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE ON UPDATE CASCADE,
          CONSTRAINT fk_rec_categoria FOREIGN KEY (categoria_id) REFERENCES categorias (id) ON DELETE SET NULL ON UPDATE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );

    $pdo->exec(
        "CREATE TABLE IF NOT EXISTS metas (
          id INT UNSIGNED NOT NULL AUTO_INCREMENT,
          usuario_id INT UNSIGNED NOT NULL,
          nombre VARCHAR(100) NOT NULL,
          monto_objetivo DECIMAL(12,2) NOT NULL,
          monto_actual DECIMAL(12,2) NOT NULL DEFAULT 0.00,
          icono VARCHAR(50) NOT NULL DEFAULT 'savings',
          color VARCHAR(20) NOT NULL DEFAULT '#0F766E',
          fecha_limite DATE NULL DEFAULT NULL,
          completada TINYINT(1) NOT NULL DEFAULT 0,
          creado_en TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
          PRIMARY KEY (id),
          KEY idx_metas_usuario (usuario_id),
          CONSTRAINT fk_metas_usuario FOREIGN KEY (usuario_id) REFERENCES usuarios (id) ON DELETE CASCADE ON UPDATE CASCADE
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci"
    );
}

function kf_cursor_secret(): string
{
    $cfg = kf_config();
    return hash('sha256', (string) ($cfg['DB_PASS'] ?? '') . '::kf_cursor::v1');
}

function kf_encode_cursor(string $fecha, int $id): string
{
    $payload = $fecha . '|' . $id;
    $sig = substr(hash_hmac('sha256', $payload, kf_cursor_secret()), 0, 16);
    return rtrim(strtr(base64_encode($payload . '|' . $sig), '+/', '-_'), '=');
}

function kf_decode_cursor(string $cursor): ?array
{
    if ($cursor === '' || strlen($cursor) > 100) {
        return null;
    }
    $raw = base64_decode(strtr($cursor, '-_', '+/'), true);
    if ($raw === false) {
        return null;
    }
    $parts = explode('|', $raw);
    if (count($parts) !== 3) {
        return null;
    }
    [$fecha, $idStr, $sig] = $parts;
    if (!kf_valid_date($fecha) || !ctype_digit($idStr)) {
        return null;
    }
    $expected = substr(hash_hmac('sha256', $fecha . '|' . $idStr, kf_cursor_secret()), 0, 16);
    if (!hash_equals($expected, $sig)) {
        return null;
    }
    return ['fecha' => $fecha, 'id' => (int) $idStr];
}

function kf_current_token_hash(): ?string
{
    $token = $_COOKIE[KF_SESSION_COOKIE] ?? '';
    if (!is_string($token) || !preg_match('/^[a-f0-9]{64}$/', $token)) {
        return null;
    }
    return hash('sha256', $token);
}

function kf_map_usuario(array $row): array
{
    $avatarUrl = isset($row['avatar_url']) && $row['avatar_url'] !== '' ? (string) $row['avatar_url'] : null;
    if ($avatarUrl !== null && strpos($avatarUrl, '/finanzas/uploads/avatars/') === 0) {
        $avatarUrl = '/finanzas/api/archivos/avatars/' . basename($avatarUrl);
    }

    return [
        'id' => (int) $row['id'],
        'nombre' => (string) $row['nombre'],
        'username' => (string) $row['username'],
        'email' => isset($row['email']) && $row['email'] !== '' ? (string) $row['email'] : null,
        'avatar_color' => (string) ($row['avatar_color'] ?? '#0F766E'),
        'avatar_url' => $avatarUrl,
        'tema_preferido' => (string) ($row['tema_preferido'] ?? 'system'),
        'color_acento' => (string) ($row['color_acento'] ?? '#0F766E'),
        'puede_eliminar_categorias' => ((int) $row['id'] === 1) || (strtolower((string) $row['username']) === 'kevscl'),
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

    $pdo = kf_pdo();
    kf_ensure_avatar_column($pdo);

    $tokenHash = hash('sha256', $token);
    $stmt = $pdo->prepare(
        'SELECT u.id, u.nombre, u.username, u.email, u.avatar_color, u.avatar_url, u.tema_preferido, u.color_acento, u.creado_en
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
