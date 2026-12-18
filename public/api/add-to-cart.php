<?php
// POST /api/add-to-cart.php  {product_id, quantity}  ->  {cart_url}
// Re-checks brand, expiry and seats against the live store before asking WooCommerce for a cart. A price is never read from the request.
declare(strict_types=1);
require __DIR__ . '/_lib.php';

if (($_SERVER['REQUEST_METHOD'] ?? '') !== 'POST') tt_fail(405, 'Method not allowed');
tt_rate_limit('cart', 20);
$body = json_decode((string) file_get_contents('php://input'), true);
$id = is_array($body) && isset($body['product_id']) ? preg_replace('/\D/', '', (string) $body['product_id']) : '';
$qty = is_array($body) && isset($body['quantity']) ? (int) $body['quantity'] : 0;
if ($id === '') tt_fail(400, 'Missing product_id');
if ($qty < 1 || $qty > 5) tt_fail(400, 'Quantity must be between 1 and 5');

$r = tt_find(tt_live(), $id);
if ($r === null) tt_fail(404, 'This trip is not available.');
$s = tt_state($r);
if ($s['expired']) tt_fail(410, 'Booking for this trip has closed.');
if (!$s['bookable']) tt_fail(409, 'This trip has no seats left.');
if ($s['available'] !== null && $qty > $s['available']) tt_fail(409, 'Only ' . $s['available'] . ' seat(s) left.');

$c = tt_config();
$ch = curl_init($c['cart_api_url'] ?? 'https://www.letsgoforacamp.com/lgfc-apis/add-to-cart');
curl_setopt_array($ch, [
    CURLOPT_RETURNTRANSFER => true, CURLOPT_POST => true, CURLOPT_TIMEOUT => 20, CURLOPT_CONNECTTIMEOUT => 6,
    CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'api-key: ' . ($c['cart_api_key'] ?? '')],
    CURLOPT_POSTFIELDS => json_encode(['items' => [['product_id' => (int) $id, 'quantity' => $qty]]]),
]);
$raw = curl_exec($ch);
$code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
$err = curl_error($ch);
if ($raw === false) tt_fail(502, 'Could not reach the booking service. Please try again.', 'cart curl: ' . $err);
$p = json_decode((string) $raw, true);
if ($code < 200 || $code >= 300) {
    $m = is_array($p) && isset($p['error']) && is_string($p['error']) ? $p['error'] : (is_array($p) && isset($p['message']) && is_string($p['message']) ? $p['message'] : 'Booking service error');
    tt_fail(502, $m, 'cart upstream ' . $code . ': ' . substr((string) $raw, 0, 300));
}
$url = is_array($p) && isset($p['cart_url']) && is_string($p['cart_url']) ? $p['cart_url'] : '';
$host = strtolower((string) parse_url($url, PHP_URL_HOST));
if ($url === '' || !preg_match('/(^|\.)letsgoforacamp\.com$/', $host)) tt_fail(502, 'Booking service returned an unexpected response.', 'cart payload: ' . substr((string) $raw, 0, 300));
tt_json(['cart_url' => $url]);
