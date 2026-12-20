<?php
require_once __DIR__ . '/access.php';
require_once __DIR__ . '/accounts.php';

// Shared across sessions, so reloading the login page cannot reset the limit.
function checkAttempts(PDO $db, string $key, int $limit): void {
    $bucket = hash('sha256', $key);
    $db->exec('DELETE FROM auth_attempts WHERE started_at < NOW() - INTERVAL 15 MINUTE');
    $write = $db->prepare('INSERT INTO auth_attempts (bucket, started_at, attempts) VALUES (?, NOW(), 1)
        ON DUPLICATE KEY UPDATE attempts = attempts + 1');
    $write->execute([$bucket]);
    $check = $db->prepare('SELECT attempts FROM auth_attempts WHERE bucket = ?');
    $check->execute([$bucket]);
    if ((int)$check->fetchColumn() > $limit) {
        rejectRequest(429, 'Too many attempts. Please try again in 15 minutes.');
    }
}

$pdo = getConnection();
startSession();
if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    sendResponse('success', 'Session', ['user' => sessionUser($pdo), 'csrf' => $_SESSION['csrf']]);
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') rejectRequest(405, 'Method not allowed.');
requireCsrf();
$data = getJsonInput();
$action = $data['action'] ?? '';
if ($action === 'logout') {
    $_SESSION = [];
    $cookie = session_get_cookie_params();
    setcookie(session_name(), '', [
        'expires' => time() - 3600, 'path' => $cookie['path'], 'secure' => $cookie['secure'],
        'httponly' => true, 'samesite' => 'Lax'
    ]);
    session_destroy();
    sendResponse('success', 'Signed out.');
}
if (!in_array($action, ['login', 'register'], true)) rejectRequest(400, 'Unknown action.');
$email = is_string($data['email'] ?? null) ? strtolower(trim($data['email'])) : '';
$password = is_string($data['password'] ?? null) ? $data['password'] : '';
$ip = $_SERVER['REMOTE_ADDR'] ?? '';
checkAttempts($pdo, "$action:ip:$ip", $action === 'register' ? 10 : 60);
if (!validAccountEmail($email)) rejectRequest(400, 'Enter a valid email address.');

if ($action === 'register') {
    $name = is_string($data['name'] ?? null) ? trim($data['name']) : '';
    if (!validAccountName($name)) rejectRequest(400, 'Enter your full name.');
    if (!validPassword($password)) rejectRequest(400, 'Use at least 12 characters and at most 72 bytes.');
    // Public sign-ups can only create pending organizers, regardless of input.
    $stmt = $pdo->prepare("INSERT INTO users (name, email, password_hash, role, status)
                           VALUES (?, ?, ?, 'organizer', 'pending')");
    try {
        $stmt->execute([$name, $email, accountHash($password)]);
    } catch (PDOException $e) {
        if (($e->errorInfo[1] ?? null) !== 1062) throw $e;
    }
    sendResponse('success', 'Registration request received.');
}

checkAttempts($pdo, "login:email:$email", 10);
$stmt = $pdo->prepare('SELECT id, password_hash, status, session_version FROM users WHERE email = ?');
$stmt->execute([$email]);
$user = $stmt->fetch();
if (!validPassword($password)) rejectRequest(401, 'Incorrect email or password.');
if (!$user) {
    // Do comparable password work for unknown addresses.
    accountHash($password);
    rejectRequest(401, 'Incorrect email or password.');
}
if (!password_verify($password, $user['password_hash'])) {
    rejectRequest(401, 'Incorrect email or password.');
}
if ($user['status'] !== 'active') {
    rejectRequest(403, $user['status'] === 'pending'
        ? 'Your organizer request is waiting for administrator approval.'
        : 'This account has been suspended. Contact the administrator.');
}
$pdo->prepare('DELETE FROM auth_attempts WHERE bucket = ?')->execute([hash('sha256', "login:email:$email")]);
resetSession();
$_SESSION['user_id'] = $user['id'];
$_SESSION['version'] = $user['session_version'];
$_SESSION['login'] = $_SESSION['seen'] = time();
sendResponse('success', 'Signed in.', ['user' => sessionUser($pdo), 'csrf' => $_SESSION['csrf']]);
