<?php
declare(strict_types=1);

namespace ViveUtrera\Acogida;

require __DIR__ . '/audio.php';

const MAX_IMAGE_BYTES = 250 * 1024;
const MAX_IMAGE_EDGE = 1440;

final class MediaError extends \RuntimeException
{
    public function __construct(public readonly int $status, string $message)
    {
        parent::__construct($message);
    }
}

function supabase(array $config, string $function, string $token, array $params): array
{
    return supabaseRequest($config, '/rest/v1/rpc/' . $function, $token, $params);
}

function supabaseRequest(array $config, string $path, string $token, ?array $params = null): array
{
    $handle = curl_init($config['url'] . $path);
    curl_setopt_array($handle, [
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_CONNECTTIMEOUT => 4,
        CURLOPT_TIMEOUT => 12,
        CURLOPT_HTTPHEADER => [
            'apikey: ' . $config['public_key'],
            'Authorization: Bearer ' . $token,
            'Content-Type: application/json',
        ],
    ]);
    if ($params !== null) {
        curl_setopt($handle, CURLOPT_POST, true);
        curl_setopt($handle, CURLOPT_POSTFIELDS, json_encode($params ?: (object) [], JSON_THROW_ON_ERROR));
    }
    $body = curl_exec($handle);
    $status = (int) curl_getinfo($handle, CURLINFO_RESPONSE_CODE);
    return [$status, is_string($body) ? json_decode($body, true) : null];
}

function token(): string
{
    $authorization = $_SERVER['HTTP_AUTHORIZATION'] ?? '';
    if ($authorization === '' && function_exists('getallheaders')) {
        foreach (getallheaders() as $name => $value) {
            if (strcasecmp($name, 'Authorization') === 0) {
                $authorization = $value;
                break;
            }
        }
    }
    if (!preg_match('/^Bearer ([A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)$/iD', $authorization, $parts)) {
        throw new MediaError(401, 'Inicia sesión para modificar contenido multimedia.');
    }
    return $parts[1];
}

function childDirectory(string $parent, string $name, bool $create = false): ?string
{
    $path = $parent . DIRECTORY_SEPARATOR . $name;
    if (is_link($path)) return null;
    if (!is_dir($path) && $create) @mkdir($path, 0755);
    $real = realpath($path);
    if ($real === false || !is_dir($real) || dirname($real) !== $parent || basename($real) !== $name) {
        return null;
    }
    return $real;
}

function uploadImage(string $root, string $location): array
{
    $upload = $_FILES['image'] ?? null;
    if (!is_array($upload) || $upload['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($upload['tmp_name'])) {
        throw new MediaError(400, 'No se recibió una fotografía válida.');
    }
    $size = filesize($upload['tmp_name']);
    if ($size === false || $size <= 0 || $size > MAX_IMAGE_BYTES) {
        throw new MediaError(413, 'La fotografía optimizada no puede superar 250 KiB.');
    }
    $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($upload['tmp_name']);
    $dimensions = @getimagesize($upload['tmp_name']);
    if ($mime !== 'image/webp' || !$dimensions || $dimensions[2] !== IMAGETYPE_WEBP
        || min($dimensions[0], $dimensions[1]) < 1 || max($dimensions[0], $dimensions[1]) > MAX_IMAGE_EDGE) {
        throw new MediaError(415, 'La fotografía debe ser WebP y medir como máximo 1440 píxeles por lado.');
    }

    $images = childDirectory($root, 'images', true);
    $directory = $images ? childDirectory($images, $location, true) : null;
    if (!$directory || !is_writable($directory)) {
        throw new MediaError(503, 'La carpeta de fotografías no tiene permisos de escritura.');
    }
    $name = bin2hex(random_bytes(16)) . '.webp';
    $localPath = $directory . DIRECTORY_SEPARATOR . $name;
    if (!move_uploaded_file($upload['tmp_name'], $localPath)) {
        throw new MediaError(500, 'No se pudo guardar la fotografía.');
    }
    @chmod($localPath, 0644);
    return ['/media/acogida/images/' . $location . '/' . $name, $localPath];
}

function removePrevious(string $root, string $location, ?string $previous): bool
{
    $prefix = '/media/acogida/images/' . $location . '/';
    if ($previous === null || !str_starts_with($previous, $prefix)) return true;
    $name = substr($previous, strlen($prefix));
    if (!preg_match('/^[a-f0-9]{32}\.webp$/D', $name)) return true;

    $images = childDirectory($root, 'images');
    $directory = $images ? childDirectory($images, $location) : null;
    if (!$directory) return !file_exists($root . '/images/' . $location);
    $file = $directory . DIRECTORY_SEPARATOR . $name;
    return !is_link($file) && (!file_exists($file) || (is_file($file) && @unlink($file)));
}

function requireAdmin(array $config): string
{
    $accessToken = token();
    [$status, $isAdmin] = supabase($config, 'acogida_is_admin', $accessToken, []);
    if ($status === 401) throw new MediaError(401, 'Tu sesión ha caducado. Vuelve a iniciar sesión.');
    if ($status === 403 || ($status === 200 && $isAdmin === false)) {
        throw new MediaError(403, 'Tu cuenta no tiene permiso para modificar contenido multimedia.');
    }
    if ($status !== 200 || $isAdmin !== true) throw new MediaError(503, 'No se pudo comprobar tu permiso en Supabase.');
    return $accessToken;
}

function changeImage(array $config, string $root): array
{
    $accessToken = requireAdmin($config);

    $location = $_POST['location'] ?? '';
    $expected = $_POST['expected'] ?? '';
    $operation = $_POST['operation'] ?? '';
    if (!is_string($location) || !preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/D', $location)
        || !is_string($expected) || strlen($expected) > 500 || !in_array($operation, ['upload', 'remove'], true)) {
        throw new MediaError(400, 'La solicitud de fotografía no es válida.');
    }

    [$imagePath, $localPath] = $operation === 'upload' ? uploadImage($root, $location) : [null, null];
    [$status, $result] = supabase($config, 'acogida_change_location_photo', $accessToken, [
        'p_location' => $location,
        'p_expected_path' => $expected === '' ? null : $expected,
        'p_new_path' => $imagePath,
    ]);

    if ($status !== 200 || !is_array($result) || !array_key_exists('imagePath', $result) || $result['imagePath'] !== $imagePath) {
        // A timeout can occur after commit. Retain the new bytes unless the database explicitly rejected the change.
        if ($localPath && $status >= 400 && $status < 500 && $status !== 408 && !@unlink($localPath)) {
            error_log('Acogida: no se pudo limpiar una fotografía rechazada.');
        }
        if ($status === 409) throw new MediaError(409, 'La fotografía ha cambiado. Actualiza la ficha y vuelve a intentarlo.');
        if ($status === 404) throw new MediaError(404, 'No se encontró la localización o falta aplicar la migración de fotografías.');
        if ($status === 401 || $status === 403) throw new MediaError($status, 'La sesión ha caducado o tu cuenta no tiene permiso.');
        throw new MediaError(503, 'No se pudo confirmar el cambio. Recarga la ficha antes de volver a intentarlo.');
    }

    $previous = $result['previousPath'] ?? null;
    $cleaned = $previous === $imagePath || removePrevious($root, $location, $previous);
    if (!$cleaned) error_log('Acogida: no se pudo limpiar una fotografía sustituida.');
    return ['imagePath' => $imagePath, 'cleaned' => $cleaned];
}

function deleteLocation(array $config, string $root): array
{
    $accessToken = requireAdmin($config);
    $location = $_POST['location'] ?? null;
    if (!isId($location)) throw new MediaError(400, 'Selecciona una localización válida.');

    [$status, $data] = supabase($config, 'acogida_delete_location', $accessToken, ['p_location' => $location]);
    if ($status === 404) throw new MediaError(404, 'No se encontró la localización o falta aplicar la migración de Supabase.');
    if ($status === 401 || $status === 403) throw new MediaError($status, 'La sesión ha caducado o falta el permiso.');
    if ($status !== 200 || !is_array($data) || !array_key_exists('imagePath', $data)
        || !is_array($data['audioPaths'] ?? null)) {
        throw new MediaError(503, 'No se pudo confirmar la eliminación. Recarga el listado antes de reintentar.');
    }

    $cleaned = removePrevious($root, $location, $data['imagePath']);
    foreach ($data['audioPaths'] as $path) {
        if (!removeOldAudio($root, $location, $path)) $cleaned = false;
    }
    if (!$cleaned) error_log('Acogida: quedan archivos tras eliminar una localización.');
    return ['cleaned' => $cleaned];
}

ini_set('display_errors', '0');
header('Content-Type: application/json; charset=utf-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

try {
    $config = require __DIR__ . '/media-config.php';
    $media = $config['media_directory'];
    $root = realpath($media);
    $checks = [
        'curl' => function_exists('curl_init'),
        'fileinfo' => class_exists(\finfo::class),
        'media_exists' => $root !== false && is_dir($root),
        'media_writable' => $root !== false && is_writable($root),
        'media_not_symlink' => !is_link($media),
    ];
    $ready = !in_array(false, $checks, true);
    $action = $_GET['action'] ?? '';
    $method = $_SERVER['REQUEST_METHOD'] ?? 'GET';
    if ($action === 'health' && $method === 'GET') {
        http_response_code($ready ? 200 : 503);
        $result = ['ok' => $ready, 'checks' => $checks, 'audio' => encoderPath() !== null ? 'ffmpeg' : 'mp3'];
    } elseif (in_array($action, ['photo', 'audio', 'delete-location'], true) && $method === 'POST') {
        if (!$ready) throw new MediaError(503, 'El alojamiento multimedia de Acogida todavía no está preparado.');
        $result = match ($action) {
            'photo' => changeImage($config, $root),
            'audio' => changeAudio($config, $root),
            'delete-location' => deleteLocation($config, $root),
        };
    } else {
        throw new MediaError(405, 'Operación multimedia no disponible.');
    }
} catch (MediaError $error) {
    http_response_code($error->status);
    $result = ['error' => $error->getMessage()];
} catch (\Throwable $error) {
    error_log('Acogida multimedia: ' . get_class($error));
    http_response_code(500);
    $result = ['error' => 'No se pudo completar la operación multimedia.'];
}
echo json_encode($result, JSON_UNESCAPED_UNICODE | JSON_INVALID_UTF8_SUBSTITUTE);
