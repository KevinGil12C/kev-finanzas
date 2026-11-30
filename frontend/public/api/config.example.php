<?php
/**
 * KevFinanzas · Configuración de la API
 *
 * 1. Renombra este archivo a: config.php
 * 2. Ajusta los datos de tu base de datos MySQL en cPanel (Neubox).
 * 3. NO subas config.php al repositorio (ya está en .gitignore).
 */
return [
    'DB_HOST' => 'localhost',
    'DB_NAME' => 'kevfinanzas',
    'DB_USER' => 'kevfinanzas_user',
    'DB_PASS' => 'cambia_esta_contrasena',

    // Duración de la cookie de sesión en días.
    'SESSION_DAYS' => 30,

    // Zona horaria para el cálculo de periodo y quincena.
    'APP_TZ' => 'America/Mexico_City',
];
