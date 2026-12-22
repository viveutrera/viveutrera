<?php
declare(strict_types=1);

namespace ViveUtrera\Acogida;

const MAX_AUDIO_INPUT = 20 * 1024 * 1024;
const AUDIO_FORMATS = [
    'audio/mpeg' => 'mp3', 'audio/wav' => 'wav', 'audio/x-wav' => 'wav',
    'audio/vnd.wave' => 'wav', 'audio/mp4' => 'mov', 'audio/x-m4a' => 'mov',
    'video/mp4' => 'mov', 'audio/ogg' => 'ogg', 'application/ogg' => 'ogg',
    'audio/flac' => 'flac', 'audio/x-flac' => 'flac', 'audio/webm' => 'matroska', 'video/webm' => 'matroska',
];

function encoderPath(): ?string
{
    if (!function_exists('proc_open') || !function_exists('proc_terminate')) return null;
    $paths = [getenv('ACOGIDA_FFMPEG_PATH'), '/usr/bin/ffmpeg', '/usr/local/bin/ffmpeg'];
    foreach ($paths as $path) {
        if (is_string($path) && is_file($path) && is_executable($path)) return $path;
    }
    return null;
}

/** Validate contiguous MPEG Layer III frames without requiring a particular encoding profile. */
function readMp3(string $file): ?array
{
    $data = file_get_contents($file);
    if (!$data) return null;
    $end = strlen($data);
    $start = 0;
    if ($end >= 10 && substr($data, 0, 3) === 'ID3') {
        $tag = 0;
        for ($i = 6; $i < 10; $i++) {
            $byte = ord($data[$i]);
            if ($byte > 127) return null;
            $tag = ($tag << 7) | $byte;
        }
        $start = 10 + $tag;
        if (substr($data, $start, 3) === '3DI') $start += 10;
    }
    if ($end - $start >= 128 && substr($data, $end - 128, 3) === 'TAG') $end -= 128;

    $rates = [44100, 48000, 32000];
    $mpeg1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
    $mpeg2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
    $frames = 0;
    $seconds = 0.0;
    for ($offset = $start; $offset + 4 <= $end;) {
        $b = ord($data[$offset + 1]);
        $c = ord($data[$offset + 2]);
        $version = ($b >> 3) & 3;
        $rateIndex = ($c >> 2) & 3;
        $bitrateIndex = $c >> 4;
        if (ord($data[$offset]) !== 255 || ($b & 224) !== 224 || ($b & 6) !== 2
            || $version === 1 || $rateIndex === 3 || $bitrateIndex === 0 || $bitrateIndex === 15) return null;

        $rate = intdiv($rates[$rateIndex], $version === 3 ? 1 : ($version === 2 ? 2 : 4));
        $samples = $version === 3 ? 1152 : 576;
        $bitrate = ($version === 3 ? $mpeg1 : $mpeg2)[$bitrateIndex];
        $offset += intdiv($samples * $bitrate * 125, $rate) + (($c >> 1) & 1);
        $seconds += $samples / $rate;
        $frames++;
    }
    if ($frames < 2 || $offset !== $end) return null;
    return [substr($data, $start, $end - $start), round($seconds, 3)];
}


function convertAudio(string $encoder, string $original, string $demuxer): array
{
    $output = tempnam(sys_get_temp_dir(), 'acogida-audio-');
    if ($output === false) throw new MediaError(503, 'No se pudo preparar la conversión de audio.');
    try {
        $nullFile = PHP_OS_FAMILY === 'Windows' ? 'NUL' : '/dev/null';
        $process = @proc_open([
            $encoder, '-nostdin', '-v', 'error', '-y', '-protocol_whitelist', 'file,pipe',
            '-f', $demuxer, '-threads', '1', '-i', $original, '-map', '0:a:0',
            '-map_metadata', '-1', '-map_chapters', '-1', '-fs', (string) (MAX_AUDIO_INPUT + 1),
            '-ac', '1', '-ar', '24000', '-c:a', 'libmp3lame', '-b:a', '64k',
            '-write_xing', '0', '-id3v2_version', '0', '-f', 'mp3', $output,
        ], [0 => ['file', $nullFile, 'r'], 1 => ['file', $nullFile, 'w'], 2 => ['file', $nullFile, 'w']], $pipes);
        if (!is_resource($process)) throw new MediaError(503, 'FFmpeg no se pudo ejecutar. Sube el archivo en MP3.');

        $deadline = microtime(true) + 30;
        do {
            $status = proc_get_status($process);
            if (!$status['running']) break;
            if (microtime(true) >= $deadline) {
                proc_terminate($process, 9);
                proc_close($process);
                throw new MediaError(422, 'La conversión tardó demasiado. Sube el archivo en MP3.');
            }
            usleep(50000);
        } while (true);
        proc_close($process);
        clearstatcache(true, $output);
        if (filesize($output) > MAX_AUDIO_INPUT) {
            throw new MediaError(413, 'El audio convertido supera el límite de subida del alojamiento.');
        }
        $voice = $status['exitcode'] === 0 ? readMp3($output) : null;
        if ($voice === null) throw new MediaError(422, 'No se pudo convertir la grabación. Prueba con un archivo MP3.');
        return $voice;
    } finally {
        @unlink($output);
    }
}

function uploadAudio(string $root, string $location, string $languageCode): array
{
    $upload = $_FILES['audio'] ?? null;
    if (!is_array($upload)) throw new MediaError(400, 'No se recibió el archivo de audio.');
    if (in_array($upload['error'], [UPLOAD_ERR_INI_SIZE, UPLOAD_ERR_FORM_SIZE], true)) {
        throw new MediaError(413, 'El archivo original supera el límite de subida.');
    }
    if ($upload['error'] !== UPLOAD_ERR_OK || !is_uploaded_file($upload['tmp_name'])) {
        throw new MediaError(400, 'No se recibió un audio válido.');
    }

    $source = $upload['tmp_name'];
    $size = filesize($source);
    if ($size === false || $size <= 0 || $size > MAX_AUDIO_INPUT) {
        throw new MediaError(413, 'El archivo original no puede superar 20 MiB.');
    }
    $mime = (new \finfo(FILEINFO_MIME_TYPE))->file($source);
    $format = AUDIO_FORMATS[$mime] ?? null;
    if (!$format) throw new MediaError(415, 'Formato de audio no admitido.');

    $voice = $format === 'mp3' ? readMp3($source) : null;
    if ($voice === null) {
        $encoder = encoderPath();
        if (!$encoder) throw new MediaError(415, 'Selecciona un archivo MP3 válido.');
        $voice = convertAudio($encoder, $source, $format);
    }
    [$bytes, $duration] = $voice;

    $audio = childDirectory($root, 'audio', true);
    $language = $audio ? childDirectory($audio, $languageCode, true) : null;
    $directory = $language ? childDirectory($language, $location, true) : null;
    if (!$directory || !is_writable($directory)) {
        throw new MediaError(503, 'La carpeta de audios no tiene permisos de escritura.');
    }

    $name = bin2hex(random_bytes(16)) . '.mp3';
    $local = $directory . DIRECTORY_SEPARATOR . $name;
    $stored = file_put_contents($local, $bytes, LOCK_EX);
    if ($stored !== strlen($bytes)) {
        @unlink($local);
        throw new MediaError(500, 'No se pudo guardar el audio.');
    }
    @chmod($local, 0644);
    return ['/media/acogida/audio/' . $languageCode . '/' . $location . '/' . $name, $local, $duration, $stored];
}

function removeOldAudio(string $root, string $location, ?string $previous): bool
{
    if ($previous === null || !preg_match(
        '#^/media/acogida/audio/([A-Za-z0-9-]+)/' . $location . '/([a-f0-9]{32}\.mp3)$#D', $previous, $parts
    )) return true;

    $audio = childDirectory($root, 'audio');
    $language = $audio ? childDirectory($audio, $parts[1]) : null;
    $directory = $language ? childDirectory($language, $location) : null;
    if (!$directory) return false;
    $file = $directory . DIRECTORY_SEPARATOR . $parts[2];
    return !is_link($file) && (!file_exists($file) || (is_file($file) && @unlink($file)));
}

function isId(mixed $value): bool
{
    return is_string($value) && preg_match('/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/D', $value) === 1;
}

function changeAudio(array $config, string $root): array
{
    if (empty($_POST) && (int) ($_SERVER['CONTENT_LENGTH'] ?? 0) > MAX_AUDIO_INPUT) {
        throw new MediaError(413, 'El archivo supera el límite de subida del alojamiento.');
    }
    $accessToken = requireAdmin($config);
    $operation = $_POST['operation'] ?? '';
    $location = $_POST['location'] ?? null;
    $id = $_POST['id'] ?? '';
    $expected = $_POST['expected'] ?? '';
    $language = $_POST['language'] ?? null;

    if (!isId($location) || ($id !== '' && !isId($id)) || !is_string($expected)
        || ($id !== '' && !preg_match('/^\d{4}-\d\d-\d\dT[\d:.]+(?:Z|[+-]\d\d:\d\d)$/D', $expected))
        || !in_array($operation, ['save', 'remove'], true) || ($operation === 'remove' && $id === '')) {
        throw new MediaError(400, 'La solicitud de audio no es válida.');
    }

    $details = [];
    $path = $local = null;
    if ($operation === 'save') {
        $title = $_POST['title'] ?? '';
        $description = $_POST['description'] ?? '';
        $position = filter_var($_POST['position'] ?? '0', FILTER_VALIDATE_INT, [
            'options' => ['min_range' => 0, 'max_range' => 2147483647],
        ]);
        if (!isId($language) || !is_string($title) || trim($title) === '' || strlen($title) > 640
            || !is_string($description) || strlen($description) > 8000 || $position === false) {
            throw new MediaError(400, 'Completa el idioma, el título y el orden del audio.');
        }
        $details = ['title' => $title, 'description' => $description, 'position' => $position, 'active' => ($_POST['active'] ?? '') === 'true'];
        if (isset($_FILES['audio'])) {
            [$status, $rows] = supabaseRequest($config, '/rest/v1/acogida_languages?select=code&id=eq.' . $language, $accessToken);
            if ($status !== 200 || !is_array($rows)) throw new MediaError(503, 'No se pudo comprobar el idioma en Supabase.');
            $code = $rows[0]['code'] ?? null;
            if (!is_string($code) || !preg_match('/^[A-Za-z0-9-]+$/D', $code)) throw new MediaError(400, 'El idioma no está en el catálogo.');
            [$path, $local, $details['duration'], $details['bytes']] = uploadAudio($root, $location, $code);
        } elseif ($id === '') {
            throw new MediaError(400, 'Selecciona un archivo de audio.');
        }
    }

    [$status, $result] = supabase($config, 'acogida_change_location_audio', $accessToken, [
        'p_location' => $location, 'p_audio' => $id ?: null, 'p_expected_at' => $expected ?: null,
        'p_operation' => $operation, 'p_language' => $operation === 'save' ? $language : null,
        'p_details' => $details, 'p_new_path' => $path,
    ]);
    if ($status !== 200 || !is_array($result) || !array_key_exists('audio', $result)
        || ($path !== null && ($result['audio']['file_path'] ?? null) !== $path)) {
        if ($local && $status >= 400 && $status < 500 && $status !== 408 && !@unlink($local)) {
            error_log('Acogida: no se pudo limpiar un audio rechazado.');
        }
        if ($status === 400) throw new MediaError(400, 'Revisa los datos. Para cambiar de idioma, adjunta una grabación.');
        if ($status === 409) throw new MediaError(409, 'El audio ha cambiado. Recarga la ficha.');
        if ($status === 404) throw new MediaError(404, 'El audio no existe o falta la migración de Supabase.');
        if ($status === 401 || $status === 403) throw new MediaError($status, 'La sesión ha caducado o falta el permiso.');
        throw new MediaError(503, 'No se pudo confirmar el cambio. Recarga la ficha antes de reintentar.');
    }

    $previous = $result['previousPath'] ?? null;
    $cleaned = $previous === ($result['audio']['file_path'] ?? null) || removeOldAudio($root, $location, $previous);
    if (!$cleaned) error_log('Acogida: no se pudo limpiar un audio sustituido.');
    return ['audio' => $result['audio'], 'cleaned' => $cleaned];
}
