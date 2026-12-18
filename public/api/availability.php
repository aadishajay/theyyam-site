<?php
// GET /api/availability.php?ids=79742,79750  ->  {items:{<id>:{expired,expires_at,available,bookable}}}
// Unknown or other-brand ids are simply left out. The page treats a missing entry like a failed call: keep what it has.
declare(strict_types=1);
require __DIR__ . '/_lib.php';

if (($_SERVER['REQUEST_METHOD'] ?? 'GET') !== 'GET') tt_fail(405, 'Method not allowed');
tt_rate_limit('av', 60);
$ids = array_slice(array_filter(array_map('trim', explode(',', (string) ($_GET['ids'] ?? ''))), fn($v) => preg_match('/^\d{1,10}$/', $v) === 1), 0, 25);
if (!$ids) tt_fail(400, 'Missing ids');
$live = tt_live();
$items = [];
foreach ($ids as $id) {
    $r = tt_find($live, $id);
    if ($r !== null) $items[$id] = tt_state($r);
}
tt_json(['items' => $items, 'now' => (new DateTimeImmutable('now', new DateTimeZone('Asia/Kolkata')))->format(DATE_ATOM)]);
