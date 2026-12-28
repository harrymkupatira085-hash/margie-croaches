<?php
declare(strict_types=1);

header('Content-Type: application/json; charset=utf-8');

$allowedOrigins = [
    'http://127.0.0.1:5173',
    'http://localhost:5173',
    'http://127.0.0.1',
    'http://localhost',
];
$envOrigins = getenv('MARGIE_ALLOWED_ORIGINS') ?: '';
if ($envOrigins !== '') {
    foreach (explode(',', $envOrigins) as $candidate) {
        $normalized = rtrim(trim($candidate), '/');
        if ($normalized !== '' && !in_array($normalized, $allowedOrigins, true)) {
            $allowedOrigins[] = $normalized;
        }
    }
}

$origin = rtrim((string) ($_SERVER['HTTP_ORIGIN'] ?? ''), '/');
$isAllowedOrigin = $origin !== '' && in_array($origin, $allowedOrigins, true);
if ($isAllowedOrigin) {
    header("Access-Control-Allow-Origin: $origin");
    header('Vary: Origin');
    header('Access-Control-Allow-Credentials: true');
    header('Access-Control-Allow-Headers: Content-Type');
    header('Access-Control-Allow-Methods: GET, POST, PUT, DELETE, OPTIONS');
}
if (($_SERVER['REQUEST_METHOD'] ?? '') === 'OPTIONS') {
    http_response_code(204);
    exit;
}

$forwardedProto = strtolower((string) ($_SERVER['HTTP_X_FORWARDED_PROTO'] ?? ''));
$isHttps = (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off') || $forwardedProto === 'https';
$originHost = $isAllowedOrigin ? (string) (parse_url($origin, PHP_URL_HOST) ?? '') : '';
$serverHost = strtolower((string) preg_replace('/:\d+$/', '', (string) ($_SERVER['HTTP_HOST'] ?? '')));
$isCrossOrigin = $isAllowedOrigin && $originHost !== '' && strtolower($originHost) !== $serverHost;
$useCrossSiteCookie = $isCrossOrigin && $isHttps;

session_set_cookie_params([
    'lifetime' => 0,
    'path' => '/',
    'httponly' => true,
    'samesite' => $useCrossSiteCookie ? 'None' : 'Lax',
    'secure' => $useCrossSiteCookie ? true : $isHttps,
]);
session_start();

$host = getenv('MARGIE_DB_HOST') ?: '127.0.0.1';
$dbname = getenv('MARGIE_DB_NAME') ?: 'margie_crochets';
$dbUser = getenv('MARGIE_DB_USER') ?: 'root';
$dbPass = getenv('MARGIE_DB_PASS') ?: '';

try {
    $pdo = new PDO(
        "mysql:host=$host;dbname=$dbname;charset=utf8mb4",
        $dbUser,
        $dbPass,
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
        ]
    );
} catch (Throwable $error) {
    error_log('Margie Crochets DB error: ' . $error->getMessage());
    http_response_code(500);
    echo json_encode([
        'detail' => 'Database connection failed. Make sure Apache and MySQL are running in XAMPP and database.sql has been imported.',
    ]);
    exit;
}

const VALID_STATUSES = ['pending', 'confirmed', 'making', 'completed', 'unavailable', 'cancelled'];
const DEFAULT_SETTINGS = [
    'store_name' => 'Margie Crochets',
    'tagline' => 'Handmade with Love by Margie',
    'location' => 'Malawi',
    'currency' => 'MK',
    'announcement' => 'Handmade to order in Malawi · Custom colours & sizes welcome · Pay via Airtel Money or TNM Mpamba',
    'whatsapp_number' => '265888864266',
    'display_phone' => '+265 88 886 4266',
    'airtel_number' => '0888864266',
    'tnm_number' => '0998364366',
];

function respond($data, int $status = 200): void
{
    http_response_code($status);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function jsonBody(): array
{
    $raw = file_get_contents('php://input');
    if (!$raw) {
        return [];
    }
    $decoded = json_decode($raw, true);
    return is_array($decoded) ? $decoded : [];
}

function getSettings(PDO $pdo): array
{
    $settings = DEFAULT_SETTINGS;
    try {
        $rows = $pdo->query('SELECT setting_key, setting_value FROM store_settings')->fetchAll();
        foreach ($rows as $row) {
            if (array_key_exists($row['setting_key'], $settings)) {
                $settings[$row['setting_key']] = $row['setting_value'];
            }
        }
    } catch (Throwable $e) {
        // Fallback to defaults if store_settings table is not yet migrated
    }
    return $settings;
}

function formatProduct(array $row): array
{
    $colorOptions = [];
    if (!empty($row['color_options'])) {
        $decoded = json_decode((string) $row['color_options'], true);
        if (is_array($decoded)) {
            $colorOptions = array_values(array_filter(array_map('trim', array_map('strval', $decoded))));
        } else {
            $colorOptions = array_values(array_filter(array_map('trim', explode(',', (string) $row['color_options']))));
        }
    }
    $imageUrl = (string) ($row['image_url'] ?? '');
    if (str_starts_with($imageUrl, '/images/')) {
        $imageUrl = '.' . $imageUrl;
    }

    return [
        'id' => (int) $row['id'],
        'name' => (string) $row['name'],
        'category' => (string) ($row['category'] ?? 'Beanies'),
        'price' => ($row['price'] === null || $row['price'] === '') ? null : (float) $row['price'],
        'available' => (bool) $row['available'],
        'image' => $imageUrl,
        'image_url' => $imageUrl,
        'badge' => ($row['badge'] ?? '') !== '' ? (string) $row['badge'] : null,
        'description' => (string) ($row['description'] ?? ''),
        'colorOptions' => $colorOptions,
        'sort_order' => (int) ($row['sort_order'] ?? 0),
    ];
}

function hasAdminAccount(PDO $pdo): bool
{
    $stmt = $pdo->query("SELECT COUNT(*) AS cnt FROM users WHERE role = 'admin'");
    return (int) ($stmt->fetch()['cnt'] ?? 0) > 0;
}

function requireAdmin(PDO $pdo): array
{
    if (empty($_SESSION['user_id'])) {
        respond(['detail' => 'Please log in as admin'], 401);
    }
    $stmt = $pdo->prepare('SELECT id, full_name, phone, email, role FROM users WHERE id = ?');
    $stmt->execute([(int) $_SESSION['user_id']]);
    $user = $stmt->fetch();
    if (!$user || $user['role'] !== 'admin') {
        respond(['detail' => 'Admin access required'], 403);
    }
    return $user;
}

function normalizePhoneForWhatsApp(string $raw): string
{
    $digits = preg_replace('/\D/', '', $raw) ?? '';
    if (strlen($digits) === 10 && str_starts_with($digits, '0')) {
        return '265' . substr($digits, 1);
    }
    return $digits;
}

function buildCustomerStatusWhatsApp(array $order, string $storeName): ?string
{
    $contact = trim((string) ($order['contact'] ?? ''));
    if (!preg_match('/^[+()\d\s.-]+$/', $contact)) {
        return null;
    }
    $phone = normalizePhoneForWhatsApp($contact);
    if (strlen($phone) < 9) {
        return null;
    }
    $code = $order['order_code'] ?: ('#' . $order['id']);
    $statusMessages = [
        'pending' => "your order $code is pending review.",
        'confirmed' => "your order $code has been confirmed! We will start preparing it once payment is verified.",
        'making' => "great news! Margie is now crocheting your order $code.",
        'completed' => "your order $code is ready / completed! Thank you for supporting $storeName.",
        'unavailable' => "sorry, one or more items in order $code are currently unavailable. Let's chat about alternatives!",
        'cancelled' => "your order $code has been cancelled. Let us know if you need help placing a new order.",
    ];
    $line = $statusMessages[$order['status']] ?? "your order $code status is now {$order['status']}.";
    $text = rawurlencode("Hello {$order['customer_name']}, $line");
    return "https://wa.me/$phone?text=$text";
}

function loadOrderWithItems(PDO $pdo, array $orderRow): array
{
    $itemsStmt = $pdo->prepare(
        'SELECT id, product_id, product_name, unit_price, quantity, color, note
         FROM order_items WHERE order_id = ? ORDER BY id'
    );
    $itemsStmt->execute([(int) $orderRow['id']]);
    $items = array_map(static function (array $item): array {
        return [
            'id' => (int) $item['id'],
            'product_id' => $item['product_id'] === null ? null : (int) $item['product_id'],
            'product_name' => (string) $item['product_name'],
            'unit_price' => ($item['unit_price'] === null || $item['unit_price'] === '') ? null : (float) $item['unit_price'],
            'quantity' => (int) $item['quantity'],
            'color' => $item['color'] ?: null,
            'note' => $item['note'] ?: null,
        ];
    }, $itemsStmt->fetchAll());

    return [
        'id' => (int) $orderRow['id'],
        'order_code' => (string) ($orderRow['order_code'] ?: ('MC-' . str_pad((string) $orderRow['id'], 4, '0', STR_PAD_LEFT))),
        'customer_name' => (string) $orderRow['customer_name'],
        'contact' => (string) $orderRow['contact'],
        'payment_method' => (string) $orderRow['payment_method'],
        'delivery_location' => (string) $orderRow['delivery_location'],
        'order_notes' => $orderRow['order_notes'] ?: null,
        'estimated_total' => ($orderRow['estimated_total'] === null || $orderRow['estimated_total'] === '') ? null : (float) $orderRow['estimated_total'],
        'has_unpriced_items' => (bool) ($orderRow['has_unpriced_items'] ?? false),
        'status' => (string) $orderRow['status'],
        'created_at' => (string) $orderRow['created_at'],
        'updated_at' => (string) ($orderRow['updated_at'] ?? $orderRow['created_at']),
        'items' => $items,
    ];
}

function normalizeColorInput($value): string
{
    if (is_array($value)) {
        $list = array_values(array_filter(array_map('trim', array_map('strval', $value))));
    } else {
        $list = array_values(array_filter(array_map('trim', explode(',', (string) $value))));
    }
    return json_encode(array_slice($list, 0, 12), JSON_UNESCAPED_UNICODE) ?: '[]';
}

function validateImageUrl(string $url): string
{
    $trimmed = trim($url);
    if ($trimmed === '') {
        return '';
    }
    if (
        str_starts_with($trimmed, './images/') ||
        str_starts_with($trimmed, './api/uploads/') ||
        str_starts_with($trimmed, '/images/') ||
        str_starts_with($trimmed, '/margie-crochets/') ||
        preg_match('#^https?://#i', $trimmed)
    ) {
        return $trimmed;
    }
    respond(['detail' => 'Image URL must be a relative path (./images/...) or an http(s) URL'], 422);
    return '';
}

$action = (string) ($_GET['action'] ?? '');
$method = (string) ($_SERVER['REQUEST_METHOD'] ?? 'GET');

// ---------- HEALTH & SETTINGS ----------
if ($action === 'health' && $method === 'GET') {
    respond(['ok' => true, 'database' => $dbname, 'has_admin' => hasAdminAccount($pdo)]);
}

if ($action === 'settings' && $method === 'GET') {
    respond(['settings' => getSettings($pdo)]);
}

if ($action === 'settings' && $method === 'PUT') {
    requireAdmin($pdo);
    $body = jsonBody();
    $allowedKeys = array_keys(DEFAULT_SETTINGS);
    $stmt = $pdo->prepare(
        'INSERT INTO store_settings (setting_key, setting_value) VALUES (?, ?)
         ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)'
    );
    foreach ($allowedKeys as $key) {
        if (array_key_exists($key, $body)) {
            $val = trim((string) $body[$key]);
            if ($key === 'whatsapp_number') {
                $val = normalizePhoneForWhatsApp($val);
                if (strlen($val) < 9 || strlen($val) > 16) {
                    respond(['detail' => 'Enter a valid WhatsApp number (e.g. 265888864266)'], 422);
                }
            }
            if ($val === '' && in_array($key, ['store_name', 'currency'], true)) {
                respond(['detail' => 'Store name and currency cannot be empty'], 422);
            }
            $stmt->execute([$key, mb_substr($val, 0, 500)]);
        }
    }
    respond(['ok' => true, 'settings' => getSettings($pdo)]);
}

// ---------- AUTH ----------
if ($action === 'session' && $method === 'GET') {
    $hasAdmin = hasAdminAccount($pdo);
    if (!empty($_SESSION['user_id'])) {
        $stmt = $pdo->prepare('SELECT id, full_name, phone, email, role FROM users WHERE id = ?');
        $stmt->execute([(int) $_SESSION['user_id']]);
        $user = $stmt->fetch();
        if ($user && $user['role'] === 'admin') {
            $user['id'] = (int) $user['id'];
            respond(['user' => $user, 'has_admin' => $hasAdmin]);
        }
    }
    respond(['user' => null, 'has_admin' => $hasAdmin]);
}

if ($action === 'setup_admin' && $method === 'POST') {
    if (hasAdminAccount($pdo)) {
        respond(['detail' => 'An admin account already exists. Please sign in instead.'], 403);
    }
    $body = jsonBody();
    $fullName = trim((string) ($body['full_name'] ?? ''));
    $phone = trim((string) ($body['phone'] ?? ''));
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $password = (string) ($body['password'] ?? '');

    if ($fullName === '' || !filter_var($email, FILTER_VALIDATE_EMAIL) || strlen($password) < 8) {
        respond(['detail' => 'Enter your name, a valid email, and a password of at least 8 characters'], 422);
    }
    $hash = password_hash($password, PASSWORD_DEFAULT);
    $stmt = $pdo->prepare(
        "INSERT INTO users (full_name, phone, email, password_hash, role) VALUES (?, ?, ?, ?, 'admin')"
    );
    $stmt->execute([$fullName, $phone, $email, $hash]);
    $userId = (int) $pdo->lastInsertId();
    session_regenerate_id(true);
    $_SESSION['user_id'] = $userId;
    respond([
        'user' => [
            'id' => $userId,
            'full_name' => $fullName,
            'phone' => $phone,
            'email' => $email,
            'role' => 'admin',
        ],
    ], 201);
}

if ($action === 'login' && $method === 'POST') {
    $body = jsonBody();
    $email = strtolower(trim((string) ($body['email'] ?? '')));
    $password = (string) ($body['password'] ?? '');
    if (!filter_var($email, FILTER_VALIDATE_EMAIL) || $password === '') {
        respond(['detail' => 'Enter your email and password'], 422);
    }
    $stmt = $pdo->prepare('SELECT id, full_name, phone, email, password_hash, role FROM users WHERE email = ?');
    $stmt->execute([$email]);
    $user = $stmt->fetch();
    if (!$user || !password_verify($password, (string) $user['password_hash'])) {
        respond(['detail' => 'Incorrect email or password'], 401);
    }
    if ($user['role'] !== 'admin') {
        respond(['detail' => 'Admin access only'], 403);
    }
    session_regenerate_id(true);
    $_SESSION['user_id'] = (int) $user['id'];
    respond([
        'user' => [
            'id' => (int) $user['id'],
            'full_name' => (string) $user['full_name'],
            'phone' => (string) $user['phone'],
            'email' => (string) $user['email'],
            'role' => 'admin',
        ],
    ]);
}

if ($action === 'logout' && $method === 'POST') {
    $_SESSION = [];
    if (ini_get('session.use_cookies')) {
        $params = session_get_cookie_params();
        setcookie(
            session_name(),
            '',
            time() - 42000,
            $params['path'],
            $params['domain'],
            (bool) $params['secure'],
            (bool) $params['httponly']
        );
    }
    session_destroy();
    respond(['ok' => true]);
}

if ($action === 'change_password' && $method === 'POST') {
    $admin = requireAdmin($pdo);
    $body = jsonBody();
    $current = (string) ($body['current_password'] ?? '');
    $newPass = (string) ($body['new_password'] ?? '');
    if (strlen($newPass) < 8) {
        respond(['detail' => 'New password must be at least 8 characters'], 422);
    }
    $stmt = $pdo->prepare('SELECT password_hash FROM users WHERE id = ?');
    $stmt->execute([(int) $admin['id']]);
    $row = $stmt->fetch();
    if (!$row || !password_verify($current, (string) $row['password_hash'])) {
        respond(['detail' => 'Current password is incorrect'], 401);
    }
    $update = $pdo->prepare('UPDATE users SET password_hash = ? WHERE id = ?');
    $update->execute([password_hash($newPass, PASSWORD_DEFAULT), (int) $admin['id']]);
    respond(['ok' => true]);
}

// ---------- PRODUCTS ----------
if ($action === 'products' && $method === 'GET') {
    $stmt = $pdo->query('SELECT * FROM products ORDER BY sort_order ASC, id ASC');
    $products = array_map('formatProduct', $stmt->fetchAll());
    respond(['products' => $products]);
}

if ($action === 'products' && $method === 'POST') {
    requireAdmin($pdo);
    $body = jsonBody();
    $name = trim((string) ($body['name'] ?? ''));
    $category = trim((string) ($body['category'] ?? 'Beanies')) ?: 'Beanies';
    $priceRaw = $body['price'] ?? null;
    $price = ($priceRaw === '' || $priceRaw === null) ? null : max(0, (float) $priceRaw);
    $available = array_key_exists('available', $body) ? (int) (bool) $body['available'] : 1;
    $imageUrl = validateImageUrl((string) ($body['image_url'] ?? $body['image'] ?? ''));
    $badge = trim((string) ($body['badge'] ?? '')) ?: null;
    $description = trim((string) ($body['description'] ?? ''));
    $colorOptions = normalizeColorInput($body['colorOptions'] ?? $body['color_options'] ?? []);
    $sortOrder = (int) ($body['sort_order'] ?? 0);

    if ($name === '' || mb_strlen($name) > 150) {
        respond(['detail' => 'Enter a product name (up to 150 characters)'], 422);
    }

    $stmt = $pdo->prepare(
        'INSERT INTO products (name, category, price, available, image_url, badge, description, color_options, sort_order)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
    );
    $stmt->execute([$name, $category, $price, $available, $imageUrl ?: null, $badge, $description, $colorOptions, $sortOrder]);
    $newId = (int) $pdo->lastInsertId();
    $rowStmt = $pdo->prepare('SELECT * FROM products WHERE id = ?');
    $rowStmt->execute([$newId]);
    respond(['ok' => true, 'product' => formatProduct($rowStmt->fetch())], 201);
}

if ($action === 'products' && $method === 'PUT') {
    requireAdmin($pdo);
    $id = (int) ($_GET['id'] ?? 0);
    if ($id < 1) {
        respond(['detail' => 'Invalid product ID'], 422);
    }
    $body = jsonBody();
    $sets = [];
    $params = [];

    if (array_key_exists('name', $body)) {
        $name = trim((string) $body['name']);
        if ($name === '' || mb_strlen($name) > 150) {
            respond(['detail' => 'Product name must be 1–150 characters'], 422);
        }
        $sets[] = 'name = ?';
        $params[] = $name;
    }
    if (array_key_exists('category', $body)) {
        $sets[] = 'category = ?';
        $params[] = trim((string) $body['category']) ?: 'Beanies';
    }
    if (array_key_exists('price', $body)) {
        $val = $body['price'];
        $sets[] = 'price = ?';
        $params[] = ($val === '' || $val === null) ? null : max(0, (float) $val);
    }
    if (array_key_exists('available', $body)) {
        $sets[] = 'available = ?';
        $params[] = (int) (bool) $body['available'];
    }
    if (array_key_exists('image_url', $body) || array_key_exists('image', $body)) {
        $rawImg = (string) ($body['image_url'] ?? $body['image'] ?? '');
        $cleanImg = validateImageUrl($rawImg);
        $sets[] = 'image_url = ?';
        $params[] = $cleanImg ?: null;
    }
    if (array_key_exists('badge', $body)) {
        $badge = trim((string) ($body['badge'] ?? ''));
        $sets[] = 'badge = ?';
        $params[] = $badge !== '' ? mb_substr($badge, 0, 40) : null;
    }
    if (array_key_exists('description', $body)) {
        $sets[] = 'description = ?';
        $params[] = trim((string) $body['description']);
    }
    if (array_key_exists('colorOptions', $body) || array_key_exists('color_options', $body)) {
        $sets[] = 'color_options = ?';
        $params[] = normalizeColorInput($body['colorOptions'] ?? $body['color_options']);
    }
    if (array_key_exists('sort_order', $body)) {
        $sets[] = 'sort_order = ?';
        $params[] = (int) $body['sort_order'];
    }

    if (!$sets) {
        respond(['detail' => 'No valid product changes supplied'], 422);
    }
    $params[] = $id;
    $stmt = $pdo->prepare('UPDATE products SET ' . implode(', ', $sets) . ' WHERE id = ?');
    $stmt->execute($params);

    $rowStmt = $pdo->prepare('SELECT * FROM products WHERE id = ?');
    $rowStmt->execute([$id]);
    $row = $rowStmt->fetch();
    if (!$row) {
        respond(['detail' => 'Product not found'], 404);
    }
    respond(['ok' => true, 'product' => formatProduct($row)]);
}

if ($action === 'products' && $method === 'DELETE') {
    requireAdmin($pdo);
    $id = (int) ($_GET['id'] ?? 0);
    if ($id < 1) {
        respond(['detail' => 'Invalid product ID'], 422);
    }
    $stmt = $pdo->prepare('DELETE FROM products WHERE id = ?');
    $stmt->execute([$id]);
    respond(['ok' => true]);
}

// ---------- IMAGE UPLOAD ----------
if ($action === 'upload' && $method === 'POST') {
    requireAdmin($pdo);
    if (empty($_FILES['file']) || $_FILES['file']['error'] !== UPLOAD_ERR_OK) {
        respond(['detail' => 'Please choose an image file to upload'], 422);
    }
    $file = $_FILES['file'];
    if ($file['size'] > 5 * 1024 * 1024) {
        respond(['detail' => 'Image must be 5 MB or smaller'], 422);
    }
    $finfo = new finfo(FILEINFO_MIME_TYPE);
    $mime = (string) $finfo->file($file['tmp_name']);
    $allowedMimes = [
        'image/jpeg' => 'jpg',
        'image/png' => 'png',
        'image/webp' => 'webp',
    ];
    if (!isset($allowedMimes[$mime])) {
        respond(['detail' => 'Only JPG, PNG, and WebP images are allowed'], 422);
    }
    $uploadsDir = __DIR__ . '/uploads';
    if (!is_dir($uploadsDir) && !mkdir($uploadsDir, 0755, true) && !is_dir($uploadsDir)) {
        respond(['detail' => 'Could not create uploads folder'], 500);
    }
    $filename = 'item-' . date('Ymd-His') . '-' . bin2hex(random_bytes(4)) . '.' . $allowedMimes[$mime];
    $destination = $uploadsDir . '/' . $filename;
    if (!move_uploaded_file($file['tmp_name'], $destination)) {
        respond(['detail' => 'Failed to save uploaded image'], 500);
    }
    respond(['ok' => true, 'image_url' => './api/uploads/' . $filename]);
}

// ---------- ORDERS ----------
if ($action === 'orders' && $method === 'POST') {
    $body = jsonBody();
    $customerName = trim((string) ($body['customer_name'] ?? ''));
    $contact = trim((string) ($body['contact'] ?? ''));
    $paymentMethod = (string) ($body['payment_method'] ?? '');
    $deliveryLocation = trim((string) ($body['delivery_location'] ?? ''));
    $orderNotes = trim((string) ($body['order_notes'] ?? ''));
    $rawItems = $body['items'] ?? [];

    if (!$rawItems && !empty($body['product_id'])) {
        // Legacy single-item payload support
        $rawItems = [[
            'product_id' => (int) $body['product_id'],
            'quantity' => (int) ($body['quantity'] ?? 1),
            'color' => $body['color'] ?? '',
            'note' => $body['note'] ?? '',
        ]];
    }

    $digits = preg_replace('/\D/', '', $contact) ?? '';
    $validContact = filter_var($contact, FILTER_VALIDATE_EMAIL)
        || (preg_match('/^[+()\d\s.-]+$/', $contact) && strlen($digits) >= 7 && strlen($digits) <= 15);

    if ($customerName === '' || mb_strlen($customerName) > 100 || !$validContact || mb_strlen($contact) > 190) {
        respond(['detail' => 'Enter your name and a valid phone number or email address'], 422);
    }
    if (!in_array($paymentMethod, ['airtel', 'tnm'], true)) {
        respond(['detail' => 'Choose Airtel Money or TNM Mpamba'], 422);
    }
    if ($deliveryLocation === '' || mb_strlen($deliveryLocation) > 500) {
        respond(['detail' => 'Enter your delivery area or nearby landmark'], 422);
    }
    if (!is_array($rawItems) || count($rawItems) < 1 || count($rawItems) > 30) {
        respond(['detail' => 'Add at least one item to your order'], 422);
    }

    $productStmt = $pdo->prepare('SELECT id, name, price, available FROM products WHERE id = ?');
    $preparedItems = [];
    $estimatedTotal = 0.0;
    $hasUnpriced = false;

    foreach ($rawItems as $entry) {
        $productId = (int) ($entry['product_id'] ?? $entry['id'] ?? 0);
        $quantity = (int) ($entry['quantity'] ?? 0);
        $color = mb_substr(trim((string) ($entry['color'] ?? '')), 0, 120);
        $note = mb_substr(trim((string) ($entry['note'] ?? '')), 0, 250);

        if ($productId < 1 || $quantity < 1 || $quantity > 50) {
            respond(['detail' => 'Invalid item or quantity in bag'], 422);
        }
        $productStmt->execute([$productId]);
        $product = $productStmt->fetch();
        if (!$product) {
            respond(['detail' => 'One of the items in your bag is no longer available'], 404);
        }
        if (!(bool) $product['available']) {
            respond(['detail' => "{$product['name']} is currently sold out"], 409);
        }
        $unitPrice = ($product['price'] === null || $product['price'] === '') ? null : (float) $product['price'];
        if ($unitPrice === null) {
            $hasUnpriced = true;
        } else {
            $estimatedTotal += $unitPrice * $quantity;
        }

        $preparedItems[] = [
            'product_id' => (int) $product['id'],
            'product_name' => (string) $product['name'],
            'unit_price' => $unitPrice,
            'quantity' => $quantity,
            'color' => $color ?: null,
            'note' => $note ?: null,
        ];
    }

    $pdo->beginTransaction();
    try {
        $tempCode = 'TMP-' . bin2hex(random_bytes(5));
        $insertOrder = $pdo->prepare(
            "INSERT INTO orders (order_code, user_id, customer_name, contact, payment_method, delivery_location, order_notes, estimated_total, has_unpriced_items, status)
             VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, 'pending')"
        );
        $insertOrder->execute([
            $tempCode,
            $customerName,
            $contact,
            $paymentMethod,
            $deliveryLocation,
            $orderNotes !== '' ? mb_substr($orderNotes, 0, 500) : null,
            $estimatedTotal > 0 ? $estimatedTotal : null,
            $hasUnpriced ? 1 : 0,
        ]);
        $orderId = (int) $pdo->lastInsertId();
        $orderCode = 'MC-' . str_pad((string) $orderId, 4, '0', STR_PAD_LEFT);
        $pdo->prepare('UPDATE orders SET order_code = ? WHERE id = ?')->execute([$orderCode, $orderId]);

        $insertItem = $pdo->prepare(
            'INSERT INTO order_items (order_id, product_id, product_name, unit_price, quantity, color, note)
             VALUES (?, ?, ?, ?, ?, ?, ?)'
        );
        foreach ($preparedItems as $item) {
            $insertItem->execute([
                $orderId,
                $item['product_id'],
                $item['product_name'],
                $item['unit_price'],
                $item['quantity'],
                $item['color'],
                $item['note'],
            ]);
        }
        $pdo->commit();
    } catch (Throwable $e) {
        $pdo->rollBack();
        error_log('Order insert error: ' . $e->getMessage());
        respond(['detail' => 'Could not save order. Please try again.'], 500);
    }

    $settings = getSettings($pdo);
    $currency = $settings['currency'] ?: 'MK';
    $paymentLabel = $paymentMethod === 'airtel'
        ? "Airtel Money ({$settings['airtel_number']})"
        : "TNM Mpamba ({$settings['tnm_number']})";

    $lines = ["Hello {$settings['store_name']}! I just placed order *$orderCode* on the website:", ''];
    foreach ($preparedItems as $idx => $item) {
        $num = $idx + 1;
        $priceText = $item['unit_price'] !== null
            ? $currency . ' ' . number_format($item['unit_price'] * $item['quantity'], 0)
            : 'Ask for price';
        $details = [];
        if ($item['color']) {
            $details[] = 'Colour: ' . $item['color'];
        }
        if ($item['note']) {
            $details[] = 'Note: ' . $item['note'];
        }
        $suffix = $details ? ' (' . implode(' · ', $details) . ')' : '';
        $lines[] = "$num. {$item['quantity']} x {$item['product_name']}$suffix — $priceText";
    }
    $lines[] = '';
    if ($estimatedTotal > 0 && !$hasUnpriced) {
        $lines[] = "*Estimated Total:* $currency " . number_format($estimatedTotal, 0);
    } elseif ($estimatedTotal > 0 && $hasUnpriced) {
        $lines[] = "*Subtotal (priced items):* $currency " . number_format($estimatedTotal, 0) . ' + please confirm quote for custom item(s)';
    } else {
        $lines[] = '*Total:* Please confirm price quote';
    }
    $lines[] = '';
    $lines[] = "*Name:* $customerName";
    $lines[] = "*Contact:* $contact";
    $lines[] = "*Payment Method:* $paymentLabel";
    $lines[] = "*Delivery Location:* $deliveryLocation";
    if ($orderNotes !== '') {
        $lines[] = "*Extra Notes:* $orderNotes";
    }
    $lines[] = '';
    $lines[] = 'Thank you! Please confirm availability and payment details.';

    $message = implode("\n", $lines);
    $storeWa = normalizePhoneForWhatsApp($settings['whatsapp_number']);
    $whatsappUrl = "https://wa.me/$storeWa?text=" . rawurlencode($message);

    respond([
        'ok' => true,
        'order_id' => $orderId,
        'order_code' => $orderCode,
        'message' => $message,
        'whatsapp' => $whatsappUrl,
    ], 201);
}

if ($action === 'track' && $method === 'GET') {
    $code = strtoupper(trim((string) ($_GET['code'] ?? '')));
    $contact = trim((string) ($_GET['contact'] ?? ''));
    if ($code === '' || $contact === '') {
        respond(['detail' => 'Enter your order code and the phone/email used when ordering'], 422);
    }
    $stmt = $pdo->prepare('SELECT * FROM orders WHERE UPPER(order_code) = ? LIMIT 1');
    $stmt->execute([$code]);
    $order = $stmt->fetch();
    if (!$order) {
        respond(['detail' => 'Order not found. Double-check your order code (e.g. MC-0001).'], 404);
    }
    $savedDigits = preg_replace('/\D/', '', (string) $order['contact']) ?? '';
    $givenDigits = preg_replace('/\D/', '', $contact) ?? '';
    $contactMatch = strcasecmp(trim((string) $order['contact']), $contact) === 0
        || (strlen($givenDigits) >= 7 && strlen($savedDigits) >= 7 && substr($savedDigits, -7) === substr($givenDigits, -7));

    if (!$contactMatch) {
        respond(['detail' => 'Contact details do not match that order code.'], 403);
    }

    $fullOrder = loadOrderWithItems($pdo, $order);
    // Redact delivery details slightly? Keep what the owner of the order already entered
    respond(['order' => $fullOrder]);
}

if ($action === 'orders' && $method === 'GET') {
    requireAdmin($pdo);
    $statusFilter = trim((string) ($_GET['status'] ?? ''));
    if ($statusFilter !== '' && in_array($statusFilter, VALID_STATUSES, true)) {
        $stmt = $pdo->prepare('SELECT * FROM orders WHERE status = ? ORDER BY created_at DESC, id DESC');
        $stmt->execute([$statusFilter]);
    } else {
        $stmt = $pdo->query('SELECT * FROM orders ORDER BY created_at DESC, id DESC');
    }
    $orders = array_map(fn($row) => loadOrderWithItems($pdo, $row), $stmt->fetchAll());
    $settings = getSettings($pdo);
    foreach ($orders as &$order) {
        $order['whatsapp'] = buildCustomerStatusWhatsApp($order, $settings['store_name']);
    }
    unset($order);
    respond(['orders' => $orders]);
}

if (($action === 'order_status' || $action === 'decision') && $method === 'POST') {
    requireAdmin($pdo);
    $id = (int) ($_GET['id'] ?? 0);
    $body = jsonBody();
    $status = (string) ($body['status'] ?? '');
    if ($status === 'available') {
        $status = 'confirmed';
    }
    if ($id < 1 || !in_array($status, VALID_STATUSES, true)) {
        respond(['detail' => 'Invalid order or status'], 422);
    }
    $stmt = $pdo->prepare('SELECT * FROM orders WHERE id = ?');
    $stmt->execute([$id]);
    $order = $stmt->fetch();
    if (!$order) {
        respond(['detail' => 'Order not found'], 404);
    }
    $pdo->prepare('UPDATE orders SET status = ? WHERE id = ?')->execute([$status, $id]);
    $order['status'] = $status;
    $settings = getSettings($pdo);
    respond([
        'ok' => true,
        'order' => loadOrderWithItems($pdo, $order),
        'whatsapp' => buildCustomerStatusWhatsApp($order, $settings['store_name']),
    ]);
}

if ($action === 'orders' && $method === 'DELETE') {
    requireAdmin($pdo);
    $id = (int) ($_GET['id'] ?? 0);
    if ($id < 1) {
        respond(['detail' => 'Invalid order ID'], 422);
    }
    $pdo->prepare('DELETE FROM orders WHERE id = ?')->execute([$id]);
    respond(['ok' => true]);
}

// ---------- DASHBOARD STATS ----------
if ($action === 'stats' && $method === 'GET') {
    requireAdmin($pdo);
    $productCounts = $pdo->query(
        'SELECT COUNT(*) AS total, SUM(CASE WHEN available = 1 THEN 1 ELSE 0 END) AS in_stock, SUM(CASE WHEN available = 0 THEN 1 ELSE 0 END) AS sold_out FROM products'
    )->fetch();
    $orderCounts = $pdo->query(
        "SELECT COUNT(*) AS total,
                SUM(CASE WHEN status = 'pending' THEN 1 ELSE 0 END) AS pending,
                SUM(CASE WHEN status IN ('confirmed', 'making') THEN 1 ELSE 0 END) AS active,
                SUM(CASE WHEN status = 'completed' THEN 1 ELSE 0 END) AS completed,
                COALESCE(SUM(CASE WHEN status NOT IN ('cancelled', 'unavailable') THEN estimated_total ELSE 0 END), 0) AS revenue
         FROM orders"
    )->fetch();

    respond([
        'stats' => [
            'products_total' => (int) ($productCounts['total'] ?? 0),
            'products_in_stock' => (int) ($productCounts['in_stock'] ?? 0),
            'products_sold_out' => (int) ($productCounts['sold_out'] ?? 0),
            'orders_total' => (int) ($orderCounts['total'] ?? 0),
            'orders_pending' => (int) ($orderCounts['pending'] ?? 0),
            'orders_active' => (int) ($orderCounts['active'] ?? 0),
            'orders_completed' => (int) ($orderCounts['completed'] ?? 0),
            'estimated_revenue' => (float) ($orderCounts['revenue'] ?? 0),
        ],
    ]);
}

respond(['detail' => 'Endpoint not found'], 404);
