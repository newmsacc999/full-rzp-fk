<?php
// razorpay_verify.php
// GET /razorpay_verify.php?order_id=...&payment_id=...&signature=...
// Verifies the Razorpay payment signature server-side (with the secret key).
// Returns { valid: true } only when the signature matches — never trust the
// browser's "success" alone.

require_once __DIR__ . '/load_env.php';

// CORS: reflect the calling origin so it works for both local dev and the live site.
$origin = isset($_SERVER['HTTP_ORIGIN']) ? $_SERVER['HTTP_ORIGIN'] : '';
header('Access-Control-Allow-Origin: ' . ($origin !== '' ? $origin : '*'));
header('Vary: Origin');
header('Content-Type: application/json');

$orderId   = isset($_GET['order_id'])   ? $_GET['order_id']   : '';
$paymentId = isset($_GET['payment_id']) ? $_GET['payment_id'] : '';
$signature = isset($_GET['signature'])  ? $_GET['signature']  : '';

if ($orderId === '' || $paymentId === '' || $signature === '') {
    http_response_code(400);
    echo json_encode(['valid' => false, 'message' => 'order_id, payment_id and signature are required.']);
    exit;
}

// Razorpay signature = HMAC-SHA256(order_id + "|" + payment_id, key_secret).
$expected = hash_hmac('sha256', $orderId . '|' . $paymentId, $_ENV['RAZORPAY_KEY_SECRET']);

echo json_encode(['valid' => hash_equals($expected, $signature)]);
