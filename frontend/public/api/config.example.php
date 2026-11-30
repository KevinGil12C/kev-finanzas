<?php
/**
 * KevFinanzas · Configuración de la API
 *
 * 1. Renombra este archivo a: config.php
 * 2. Ajusta los datos de tu base de datos MySQL y SMTP en cPanel (Neubox).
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

    // Secreto para firmar tokens JWT de recuperación de contraseña.
    'JWT_SECRET' => 'cambia_esta_clave_secreta_larga_y_aleatoria',

    // Credenciales SMTP para recuperación de contraseña (sin SSL).
    'MAIL_HOST' => 'mail.kevscl.com',
    'MAIL_PORT' => 587,
    'MAIL_USER' => 'noreply@kevscl.com',
    'MAIL_PASS' => 'cambia_esta_contrasena_correo',
    'MAIL_FROM' => 'noreply@kevscl.com',
    'MAIL_FROM_NAME' => 'KevFinanzas',
];
