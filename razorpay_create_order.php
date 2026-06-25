<?php
// razorpay_create_order.php
// GET /razorpay_create_order.php?amount=...&name=...&phone=...
// Creates a Razorpay Order server-side (secret key never leaves the server) and
// returns { orderId, amount }. The frontend opens the in-page Razorpay popup with
// this orderId — no hosted-page redirect.

require_once __DIR__ . '/load_env.php';

// The SPA and this PHP backend are on different origins, so the browser needs CORS
// to read this response. Reflect the calling origin so it works for both local dev
// (localhost) and the live site without any config change.
$origin = isset($_SERVER['HTTP_ORIGIN']) ? $_SERVER['HTTP_ORIGIN'] : '';
header('Access-Control-Allow-Origin: ' . ($origin !== '' ? $origin : '*'));
header('Vary: Origin');
header('Content-Type: application/json');

$amount = isset($_GET['amount']) ? $_GET['amount'] : null;
if (!$amount || !is_numeric($amount) || $amount <= 0) {
    http_response_code(400);
    echo json_encode(['error' => 'invalid_amount', 'message' => 'A valid amount is required.']);
    exit;
}

$payload = [
    'amount'   => (int) round(((float) $amount) * 100), // Razorpay uses paise
    'currency' => 'INR',
    'receipt'  => 'rcpt_' . time() . '_' . rand(1000, 9999),
];

$ch = curl_init('https://api.razorpay.com/v1/orders');
curl_setopt($ch, CURLOPT_RETURNTRANSFER, true);
curl_setopt($ch, CURLOPT_POST, true);
curl_setopt($ch, CURLOPT_POSTFIELDS, json_encode($payload));
curl_setopt($ch, CURLOPT_HTTPHEADER, ['Content-Type: application/json']);
curl_setopt($ch, CURLOPT_USERPWD, $_ENV['RAZORPAY_KEY_ID'] . ':' . $_ENV['RAZORPAY_KEY_SECRET']);

$response = curl_exec($ch);
if ($response === false) {
    error_log('Razorpay create-order cURL error: ' . curl_error($ch));
    http_response_code(502);
    echo json_encode(['error' => 'network_error', 'message' => 'Could not reach Razorpay.']);
    exit;
}
$httpStatus = curl_getinfo($ch, CURLINFO_HTTP_CODE);
curl_close($ch);

$body = json_decode($response, true);

if ($httpStatus >= 200 && $httpStatus < 300 && !empty($body['id'])) {
    echo json_encode([
        'orderId' => $body['id'],
        'amount'  => $body['amount'], // paise, authoritative
    ]);
    exit;
}

$detail = isset($body['error']['description']) ? $body['error']['description'] : 'Unknown error';
error_log('Razorpay create-order failed: ' . $detail . ' | raw: ' . $response);
http_response_code(502);
echo json_encode(['error' => 'create_failed', 'message' => $detail]);
