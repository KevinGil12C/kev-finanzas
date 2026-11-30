<?php
declare(strict_types=1);

use PHPMailer\PHPMailer\Exception as MailException;
use PHPMailer\PHPMailer\PHPMailer;

require_once __DIR__ . '/lib/PHPMailer/Exception.php';
require_once __DIR__ . '/lib/PHPMailer/PHPMailer.php';
require_once __DIR__ . '/lib/PHPMailer/SMTP.php';

// ---------------------------------------------------------------------------
//  JWT (HS256) para recuperación de contraseña
// ---------------------------------------------------------------------------

function kf_b64url_encode(string $data): string
{
    return rtrim(strtr(base64_encode($data), '+/', '-_'), '=');
}

function kf_b64url_decode(string $data): ?string
{
    $pad = strlen($data) % 4;
    if ($pad > 0) {
        $data .= str_repeat('=', 4 - $pad);
    }
    $decoded = base64_decode(strtr($data, '-_', '+/'), true);
    return $decoded === false ? null : $decoded;
}

function kf_jwt_secret(): string
{
    $cfg = kf_config();
    $custom = trim((string) ($cfg['JWT_SECRET'] ?? ''));
    if ($custom !== '') {
        return $custom;
    }
    return hash('sha256', (string) ($cfg['DB_PASS'] ?? '') . '::KevFinanzas::JWT::v1');
}

function kf_jwt_encode(array $payload, int $ttlSeconds = 900): string
{
    $now = time();
    $header = ['alg' => 'HS256', 'typ' => 'JWT'];
    $claims = $payload + [
        'iat' => $now,
        'exp' => $now + $ttlSeconds,
    ];

    $segments = [
        kf_b64url_encode((string) json_encode($header, JSON_UNESCAPED_SLASHES)),
        kf_b64url_encode((string) json_encode($claims, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE)),
    ];
    $signingInput = implode('.', $segments);
    $signature = hash_hmac('sha256', $signingInput, kf_jwt_secret(), true);
    $segments[] = kf_b64url_encode($signature);

    return implode('.', $segments);
}

function kf_jwt_decode(string $jwt): ?array
{
    $parts = explode('.', trim($jwt));
    if (count($parts) !== 3) {
        return null;
    }

    [$h64, $p64, $s64] = $parts;
    $headerRaw = kf_b64url_decode($h64);
    $payloadRaw = kf_b64url_decode($p64);
    $sigRaw = kf_b64url_decode($s64);

    if ($headerRaw === null || $payloadRaw === null || $sigRaw === null) {
        return null;
    }

    $header = json_decode($headerRaw, true);
    $payload = json_decode($payloadRaw, true);
    if (!is_array($header) || !is_array($payload) || ($header['alg'] ?? '') !== 'HS256') {
        return null;
    }

    $expected = hash_hmac('sha256', $h64 . '.' . $p64, kf_jwt_secret(), true);
    if (!hash_equals($expected, $sigRaw)) {
        return null;
    }

    $exp = (int) ($payload['exp'] ?? 0);
    if ($exp <= time()) {
        return null;
    }

    return $payload;
}

// ---------------------------------------------------------------------------
//  PHPMailer (SMTP sin SSL para evitar errores de certificado)
// ---------------------------------------------------------------------------

function kf_send_reset_email(string $toEmail, string $toName, string $resetUrl): void
{
    $cfg = kf_config();
    $host = trim((string) ($cfg['MAIL_HOST'] ?? ''));
    $port = (int) ($cfg['MAIL_PORT'] ?? 587);
    $user = trim((string) ($cfg['MAIL_USER'] ?? ''));
    $pass = (string) ($cfg['MAIL_PASS'] ?? '');
    $from = trim((string) ($cfg['MAIL_FROM'] ?? $user));
    $fromName = trim((string) ($cfg['MAIL_FROM_NAME'] ?? 'KevFinanzas'));

    if ($host === '' || $user === '' || $pass === '') {
        kf_error('El servidor de correo SMTP no está configurado en api/config.php.', 500);
    }

    $safeName = htmlspecialchars($toName, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $safeUrl = htmlspecialchars($resetUrl, ENT_QUOTES | ENT_SUBSTITUTE, 'UTF-8');
    $year = date('Y');

    $htmlBody = <<<HTML
<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>Recupera tu acceso — KevFinanzas</title>
</head>
<body style="margin:0;padding:0;background-color:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,Helvetica,Arial,sans-serif;color:#0f172a;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f8fafc;padding:32px 16px;">
    <tr>
      <td align="center">
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:520px;background-color:#ffffff;border:1px solid #e2e8f0;border-radius:16px;overflow:hidden;">
          <tr>
            <td style="background-color:#0f172a;padding:24px 28px;">
              <p style="margin:0;font-size:18px;font-weight:700;color:#ffffff;letter-spacing:-0.02em;">KevFinanzas</p>
              <p style="margin:4px 0 0;font-size:12px;color:#94a3b8;">Seguridad de cuenta y recuperación de acceso</p>
            </td>
          </tr>
          <tr>
            <td style="padding:28px;">
              <h1 style="margin:0 0 12px;font-size:20px;font-weight:600;color:#0f172a;">Hola, {$safeName}</h1>
              <p style="margin:0 0 18px;font-size:14px;line-height:1.6;color:#475569;">
                Recibimos una solicitud para restablecer el PIN o contraseña de tu perfil en <strong>KevFinanzas</strong>.
                Haz clic en el siguiente botón para crear una nueva clave de acceso:
              </p>
              <table role="presentation" cellspacing="0" cellpadding="0" style="margin:24px 0;">
                <tr>
                  <td align="center" style="border-radius:12px;background-color:#0f766e;">
                    <a href="{$safeUrl}" target="_blank" style="display:inline-block;padding:13px 26px;font-size:14px;font-weight:600;color:#ffffff;text-decoration:none;border-radius:12px;">
                      Restablecer PIN / contraseña
                    </a>
                  </td>
                </tr>
              </table>
              <p style="margin:0 0 12px;font-size:12px;line-height:1.6;color:#64748b;">
                Este enlace es de un solo uso y expirará en <strong>15 minutos</strong>. Si no solicitaste este cambio, puedes ignorar este correo de forma segura; tu cuenta no sufrirá modificaciones.
              </p>
              <div style="margin-top:20px;padding:12px 14px;background-color:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
                <p style="margin:0 0 4px;font-size:11px;font-weight:600;color:#64748b;">Si el botón no funciona, copia y pega este enlace:</p>
                <p style="margin:0;font-size:11px;word-break:break-all;color:#0f766e;">{$safeUrl}</p>
              </div>
            </td>
          </tr>
          <tr>
            <td style="border-top:1px solid #e2e8f0;background-color:#f8fafc;padding:16px 28px;font-size:11px;color:#94a3b8;">
              © {$year} KevFinanzas · <a href="https://kevscl.com/finanzas/" style="color:#0f766e;text-decoration:none;">kevscl.com/finanzas</a> · Soporte: developer@kevscl.com
            </td>
          </tr>
        </table>
      </td>
    </tr>
  </table>
</body>
</html>
HTML;

    $textBody = "Hola {$toName},\n\n"
        . "Recibimos una solicitud para restablecer tu PIN o contraseña en KevFinanzas.\n"
        . "Abre este enlace en los próximos 15 minutos:\n{$resetUrl}\n\n"
        . "Si no solicitaste este cambio, ignora este mensaje.\n";

    $mail = new PHPMailer(true);
    try {
        $mail->isSMTP();
        $mail->Host = $host;
        $mail->SMTPAuth = true;
        $mail->Username = $user;
        $mail->Password = $pass;
        $mail->Port = $port;
        $mail->Timeout = 10;

        // Sin verificación SSL para evitar errores de certificado en hosting compartido
        $mail->SMTPSecure = '';
        $mail->SMTPAutoTLS = true;
        $mail->SMTPOptions = [
            'ssl' => [
                'verify_peer' => false,
                'verify_peer_name' => false,
                'allow_self_signed' => true,
            ],
        ];

        $mail->CharSet = 'UTF-8';
        $mail->setFrom($from, $fromName);
        $mail->addAddress($toEmail, $toName);
        $mail->isHTML(true);
        $mail->Subject = 'Restablece tu acceso — KevFinanzas';
        $mail->Body = $htmlBody;
        $mail->AltBody = $textBody;

        $mail->send();
    } catch (MailException $e) {
        error_log('[KevFinanzas][Mailer] ' . $e->getMessage() . ' | ' . $mail->ErrorInfo);
        kf_error(
            sprintf(
                'No se pudo enviar el correo vía %s:%d (%s). Revisa tus credenciales SMTP en api/config.php.',
                $host,
                $port,
                $mail->ErrorInfo ?: $e->getMessage()
            ),
            500
        );
    }
}
