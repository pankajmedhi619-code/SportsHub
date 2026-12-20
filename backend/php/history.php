<?php
require_once __DIR__ . '/access.php';
$pdo = getConnection();
$actor = sportsAccess($pdo, true);
if ($_SERVER['REQUEST_METHOD'] !== 'GET') rejectRequest(405, 'Method not allowed.');
$conditions = [];
$values = [];
if (isset($_GET['match_id'])) {
    $id = positiveId($_GET['match_id']);
    $conditions[] = 'h.match_id = ?';
    $values[] = $id;
}
if ($actor['role'] !== 'admin') {
    $conditions[] = 'EXISTS (SELECT 1 FROM tournament_organizers a WHERE a.tournament_id = h.tournament_id AND a.user_id = ?)';
    $values[] = $actor['id'];
}
if (isset($_GET['before'])) {
    $conditions[] = 'h.id < ?';
    $values[] = positiveId($_GET['before']);
}
$where = $conditions ? 'WHERE ' . implode(' AND ', $conditions) : '';
$stmt = $pdo->prepare("SELECT h.*, u.name AS changed_by FROM score_history h
                       JOIN users u ON u.id = h.user_id $where ORDER BY h.id DESC LIMIT 51");
$stmt->execute($values);
$rows = $stmt->fetchAll();
sendResponse('success', 'Score history', ['items' => array_slice($rows, 0, 50), 'more' => count($rows) > 50]);
