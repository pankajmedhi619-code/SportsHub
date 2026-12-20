<?php
require_once __DIR__ . '/access.php';
$pdo = getConnection();
$actor = sportsAccess($pdo, true);
if ($actor['role'] !== 'admin') rejectRequest(403, 'Administrator access required.');

if ($_SERVER['REQUEST_METHOD'] === 'GET') {
    $users = $pdo->query("SELECT id, name, email, role, status, created_at FROM users
                          ORDER BY status = 'pending' DESC, name")->fetchAll();
    $assignments = $pdo->query("SELECT user_id, tournament_id FROM tournament_organizers")->fetchAll();
    sendResponse('success', 'Access management', compact('users', 'assignments'));
}
if ($_SERVER['REQUEST_METHOD'] !== 'POST') rejectRequest(405, 'Method not allowed.');
$data = getJsonInput();
$id = positiveId($data['user_id'] ?? null);
$user = $pdo->prepare("SELECT status FROM users WHERE id = ? AND role = 'organizer' FOR UPDATE");
$user->execute([$id]);
$status = $user->fetchColumn();
if (!$status) rejectRequest(404, 'Organizer not found.');

switch ($data['action'] ?? '') {
    case 'activate':
    case 'suspend':
        $newStatus = $data['action'] === 'activate' ? 'active' : 'suspended';
        $change = $pdo->prepare('UPDATE users SET status = ?, session_version = session_version + 1 WHERE id = ?');
        $change->execute([$newStatus, $id]);
        sendResponse('success', 'Account updated.');
    case 'assign':
    case 'revoke':
        $tournament = positiveId($data['tournament_id'] ?? null);
        if ($data['action'] === 'assign') {
            if ($status !== 'active') rejectRequest(400, 'Activate this organizer first.');
            $stmt = $pdo->prepare('INSERT INTO tournament_organizers (user_id, tournament_id)
                SELECT ?, id FROM tournaments WHERE id = ? ON DUPLICATE KEY UPDATE user_id = VALUES(user_id)');
        } else {
            $stmt = $pdo->prepare('DELETE FROM tournament_organizers WHERE user_id = ? AND tournament_id = ?');
        }
        $stmt->execute([$id, $tournament]);
        if (!$stmt->rowCount()) rejectRequest(409, 'The tournament or assignment changed. Refresh the list.');
        sendResponse('success', 'Tournament access updated.');
    default:
        rejectRequest(400, 'Unknown action.');
}
