<?php
// Shared helpers for the group-trip endpoints. Same origin as the site, so the cart key never reaches a browser.
declare(strict_types=1);

/** Settings come from an env file kept outside the web root (private/.env, uploaded by scripts/deploy-hostinger.sh). TT_ENV overrides the path for local tests. */
function tt_config(): array {
    static $c = null;
    if ($c !== null) return $c;
    $path = getenv('TT_ENV') ?: __DIR__ . '/../../private/.env';
    $env = [];
    if (is_file($path)) {
        foreach (file($path, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [] as $line) {
            $line = trim($line);
            if ($line === '' || $line[0] === '#' || strpos($line, '=') === false) continue;
            [$k, $v] = explode('=', $line, 2);
            $env[trim($k)] = trim(trim($v), "\"'");
        }
    }
    $c = [
        'trip_api_auth' => $env['TRIP_SYNC_API_AUTH'] ?? '',
        'trip_api_url' => $env['TRIP_SYNC_API_URL'] ?? 'https://www.letsgoforacamp.com/lgfc-admin/TripDetailsApi',
        'cart_api_key' => $env['CART_API_KEY'] ?? '',
        'cart_api_url' => $env['CART_API_URL'] ?? 'https://www.letsgoforacamp.com/lgfc-apis/add-to-cart',
        'cache_dir' => $env['CACHE_DIR'] ?? dirname($path) . '/cache',
    ];
    return $c;
}

function tt_json(array $data, int $status = 200): void {
    http_response_code($status);
    header('Content-Type: application/json; charset=utf-8');
    header('Cache-Control: no-store');
    echo json_encode($data, JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE);
    exit;
}

function tt_fail(int $status, string $message, ?string $log = null): void {
    if ($log !== null) error_log('[theyyamtrips] ' . $log);
    tt_json(['error' => $message], $status);
}

function tt_cache_dir(): string {
    $d = tt_config()['cache_dir'] ?? (sys_get_temp_dir() . '/theyyamtrips-cache');
    if (!is_dir($d)) @mkdir($d, 0700, true);
    return $d;
}

/** The store's live trip list (60 s cache). A failed fetch falls back to a cache under 10 min old; it is never read as "zero seats". */
function tt_live(): array {
    $file = tt_cache_dir() . '/tripdetails.json';
    $age = is_file($file) ? time() - (int) filemtime($file) : PHP_INT_MAX;
    if ($age < 60) {
        $d = json_decode((string) file_get_contents($file), true);
        if (is_array($d)) return $d;
    }
    $c = tt_config();
    $ch = curl_init(($c['trip_api_url'] ?? 'https://www.letsgoforacamp.com/lgfc-admin/TripDetailsApi') . '/tripdetails');
    curl_setopt_array($ch, [CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 20, CURLOPT_CONNECTTIMEOUT => 6, CURLOPT_HTTPHEADER => ['Authorization: ' . ($c['trip_api_auth'] ?? '')]]);
    $raw = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $d = $raw !== false && $code === 200 ? json_decode((string) $raw, true) : null;
    if (is_array($d)) {
        @file_put_contents($file, json_encode($d), LOCK_EX);
        return $d;
    }
    if ($age < 600) {
        $old = json_decode((string) file_get_contents($file), true);
        if (is_array($old)) return $old;
    }
    tt_fail(502, 'Live availability is not reachable right now.', 'tripdetails upstream failed, http ' . $code);
}

/** The record for one product, only if it belongs to the TheyyamTrips brand. */
function tt_find(array $live, string $id): ?array {
    foreach ($live as $r) {
        if ((string) ($r['id'] ?? '') === $id && strcasecmp((string) ($r['brand'] ?? ''), 'TheyyamTrips') === 0) return $r;
    }
    return null;
}

/** Expiry instant (IST). Falls back to the end of the last trip day when the store has no expiry set. */
function tt_expiry(array $r): ?DateTimeImmutable {
    $tz = new DateTimeZone('Asia/Kolkata');
    $raw = trim((string) ($r['_expiration-date'] ?? ''));
    if ($raw !== '') {
        $d = DateTimeImmutable::createFromFormat('F j, Y, g:i a', $raw, $tz);
        if ($d) return $d;
    }
    $to = (string) ($r['trip_to_date'] ?? '');
    if (preg_match('/^\d{8}$/', $to)) return DateTimeImmutable::createFromFormat('Ymd H:i:s', $to . ' 23:59:59', $tz) ?: null;
    return null;
}

function tt_state(array $r): array {
    $exp = tt_expiry($r);
    $expired = $exp === null ? false : $exp->getTimestamp() <= time();
    $seats = isset($r['vacancy']) && $r['vacancy'] !== '' ? (int) $r['vacancy'] : (isset($r['_stock']) && $r['_stock'] !== '' ? (int) $r['_stock'] : null);
    $inStock = ($r['_stock_status'] ?? 'instock') !== 'outofstock';
    return [
        'id' => (string) $r['id'],
        'expired' => $expired,
        'expires_at' => $exp ? $exp->format(DATE_ATOM) : null,
        'available' => $seats,
        'bookable' => !$expired && $inStock && ($seats === null || $seats > 0),
    ];
}

/** 30 requests per minute per client. */
function tt_rate_limit(string $bucket, int $max = 30): void {
    $ip = $_SERVER['REMOTE_ADDR'] ?? '0';
    $f = tt_cache_dir() . '/rl-' . $bucket . '-' . md5($ip) . '.json';
    $now = time();
    $d = is_file($f) ? json_decode((string) file_get_contents($f), true) : null;
    $hits = is_array($d) ? array_values(array_filter($d, fn($t) => $t > $now - 60)) : [];
    if (count($hits) >= $max) tt_fail(429, 'Too many requests. Please wait a minute.');
    $hits[] = $now;
    @file_put_contents($f, json_encode($hits), LOCK_EX);
}
