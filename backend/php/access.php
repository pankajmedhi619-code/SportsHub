<?php
require_once __DIR__ . '/db.php';

header('Content-Type: application/json; charset=UTF-8');
header('Cache-Control: no-store');
header('X-Content-Type-Options: nosniff');

// Every sports write and its permission checks use the same transaction.
function sendResponse($status, $message, $data = null, $code = 200): never {
    global $pdo;
    if (isset($pdo) && $pdo->inTransaction()) {
        if ($status === 'success') $pdo->commit();
        else $pdo->rollBack();
    }
    http_response_code($code);
    $response = ['status' => $status, 'message' => $message];
    if ($data !== null) $response['data'] = $data;
    echo json_encode($response, JSON_INVALID_UTF8_SUBSTITUTE);
    exit;
}

function rejectRequest(int $code, string $message): never {
    sendResponse('error', $message, null, $code);
}

function requestFailure(Throwable $error): never {
    error_log('SportsHub API: ' . $error->getMessage());
    rejectRequest(500, 'The request could not be completed. Please try again.');
}

set_exception_handler('requestFailure');

function getJsonInput(): array {
    $body = file_get_contents('php://input');
    if ($body === '' && $_SERVER['REQUEST_METHOD'] === 'DELETE') return [];
    $data = json_decode($body, true);
    if (!is_array($data)) {
        rejectRequest(400, 'A JSON request body is required.');
    }
    return $data;
}

function positiveId($value): int {
    if ((!is_int($value) && !is_string($value)) ||
        !preg_match('/^[1-9][0-9]{0,9}$/D', (string)$value) || (int)$value > 2147483647) {
        rejectRequest(400, 'Invalid record ID.');
    }
    return (int)$value;
}

function startSession(): void {
    if (session_status() === PHP_SESSION_ACTIVE) return;
    // Apache may decode spaces in the script name. Cookie paths must match the URL.
    $path = rtrim(dirname(parse_url($_SERVER['REQUEST_URI'], PHP_URL_PATH)), '/') . '/';
    session_name('sportshub_' . substr(hash('sha256', $path), 0, 12));
    session_set_cookie_params([
        'path' => $path,
        'httponly' => true,
        'secure' => (!empty($_SERVER['HTTPS']) && $_SERVER['HTTPS'] !== 'off')
            || (defined('SESSION_HTTPS_ONLY') && SESSION_HTTPS_ONLY),
        'samesite' => 'Lax'
    ]);
    if (!session_start(['use_strict_mode' => 1, 'use_only_cookies' => 1, 'gc_maxlifetime' => 3600])) {
        rejectRequest(503, 'Sessions are unavailable.');
    }
    if (isset($_SESSION['user_id']) &&
        (time() - $_SESSION['seen'] > 3600 || time() - $_SESSION['login'] > 43200)) {
        resetSession();
    }
    $_SESSION['csrf'] ??= bin2hex(random_bytes(32));
}

function resetSession(): void {
    $_SESSION = [];
    if (!session_regenerate_id(true)) rejectRequest(503, 'Please sign in again.');
    $_SESSION['csrf'] = bin2hex(random_bytes(32));
}

function requireCsrf(): void {
    if (!hash_equals($_SESSION['csrf'], $_SERVER['HTTP_X_CSRF_TOKEN'] ?? '')) {
        rejectRequest(403, 'Your session changed. Refresh this page and try again.');
    }
}

function sessionUser(PDO $db, bool $lock = false): ?array {
    startSession();
    if (!isset($_SESSION['user_id'])) return null;
    $query = $db->prepare("SELECT id, name, email, role FROM users
        WHERE id = ? AND status = 'active' AND session_version = ?" . ($lock ? " FOR UPDATE" : ""));
    $query->execute([$_SESSION['user_id'], $_SESSION['version']]);
    $user = $query->fetch();
    if (!$user) {
        resetSession();
        return null;
    }
    $_SESSION['seen'] = time();
    return $user;
}

// Anonymous GETs expose the public tournament data. The workspace explicitly
// requests a scoped list. No request header can grant permission to write.
function sportsAccess(PDO $db, bool $private = false): ?array {
    $writing = $_SERVER['REQUEST_METHOD'] !== 'GET';
    if (!$writing && !$private && empty($_SERVER['HTTP_X_SPORTSHUB_WORKSPACE'])) return null;
    startSession();
    if ($writing) $db->beginTransaction();
    $user = sessionUser($db, $writing);
    if (!$user) rejectRequest(401, 'Please sign in as an organizer.');
    if ($writing) requireCsrf();
    session_write_close();
    if ($user['role'] === 'organizer') {
        $query = $db->prepare('SELECT tournament_id FROM tournament_organizers WHERE user_id = ?');
        $query->execute([$user['id']]);
        $user['tournaments'] = array_fill_keys($query->fetchAll(PDO::FETCH_COLUMN), true);
    }
    return $user;
}

function requireTournament(array $actor, $id): int {
    $id = positiveId($id);
    if ($actor['role'] !== 'admin' && !isset($actor['tournaments'][$id])) {
        rejectRequest(403, 'You do not manage this tournament.');
    }
    return $id;
}

function tournamentRows(?array $actor, array $rows, string $key = 'tournament_id'): array {
    if (!$actor || $actor['role'] === 'admin') return $rows;
    return array_values(array_filter($rows, fn($row) => isset($actor['tournaments'][$row[$key]])));
}

// Derive the tournament from the stored resource, never from a second client ID.
function requireResource(PDO $db, array $actor, string $type, $id): int {
    $id = positiveId($id);
    $sql = match ($type) {
        'group' => 'SELECT tournament_id FROM groups WHERE id = ?',
        'match' => 'SELECT tournament_id FROM matches WHERE id = ?'
    };
    $query = $db->prepare($sql . ' FOR UPDATE');
    $query->execute([$id]);
    $tournament = $query->fetchColumn();
    if (!$tournament) rejectRequest(404, 'Record not found.');
    requireTournament($actor, $tournament);
    return $id;
}

// Team changes cascade to every linked competition. A shared team is visible
// when at least one event is managed, editable only when all are managed.
function teamRights(PDO $db, array $actor, ?int $id = null): array {
    $query = $db->prepare('SELECT t.id, o.user_id, tt.tournament_id FROM teams t
        LEFT JOIN team_owners o ON t.id = o.team_id
        LEFT JOIN tournament_teams tt ON t.id = tt.team_id' .
        ($id === null ? '' : ' WHERE t.id = ? FOR UPDATE'));
    $query->execute($id === null ? [] : [$id]);
    $rights = [];
    foreach ($query as $row) {
        $team = $row['id'];
        $managed = $row['tournament_id'] === null
            ? (int)$row['user_id'] === (int)$actor['id']
            : isset($actor['tournaments'][$row['tournament_id']]);
        $rights[$team]['visible'] = ($rights[$team]['visible'] ?? false) || $managed;
        $rights[$team]['editable'] = ($rights[$team]['editable'] ?? true) && $managed;
    }
    return $rights;
}

function requireTeam(PDO $db, array $actor, $id): int {
    $id = positiveId($id);
    if ($actor['role'] !== 'admin' && empty(teamRights($db, $actor, $id)[$id]['editable'])) {
        rejectRequest(403, 'Only an administrator or a manager of all linked tournaments can change this team.');
    }
    return $id;
}
