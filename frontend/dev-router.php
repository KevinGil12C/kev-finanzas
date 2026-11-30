<?php
/**
 * Router para el servidor embebido de PHP (solo desarrollo).
 *
 * Uso:
 *   php -S localhost:8000 -t public dev-router.php
 *
 * El frontend se sirve con Vite (npm run dev) y las llamadas /finanzas/api se
 * redirigen aquí mediante el proxy configurado en vite.config.ts.
 */

$path = parse_url($_SERVER['REQUEST_URI'] ?? '/', PHP_URL_PATH) ?: '/';

if (strpos($path, '/finanzas/api') === 0 || strpos($path, '/api') === 0) {
    require __DIR__ . '/public/api/index.php';
    return true;
}

http_response_code(404);
header('Content-Type: application/json; charset=utf-8');
echo json_encode(['ok' => false, 'error' => 'Servidor de desarrollo: usa Vite para el frontend.']);

return true;
