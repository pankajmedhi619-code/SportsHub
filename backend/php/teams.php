<?php
require_once __DIR__ . '/access.php';
$pdo = getConnection();
$actor = sportsAccess($pdo);
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    $id = isset($_GET['id']) ? positiveId($_GET['id']) : null;
    $tournament = !$id && isset($_GET['tournament_id']) ? positiveId($_GET['tournament_id']) : null;
    if ($tournament && $actor) requireTournament($actor, $tournament);
    $conditions = [];
    $args = [];
    if ($id) {
        $conditions[] = 't.id = ?';
        $args[] = $id;
    }
    if ($tournament) {
        $conditions[] = 'EXISTS (SELECT 1 FROM tournament_teams tt WHERE tt.team_id = t.id AND tt.tournament_id = ?)';
        $args[] = $tournament;
    } elseif (!$actor) {
        $conditions[] = 'EXISTS (SELECT 1 FROM tournament_teams tt WHERE tt.team_id = t.id)';
    }
    $where = $conditions ? 'WHERE ' . implode(' AND ', $conditions) : '';
    $stmt = $pdo->prepare("SELECT t.* FROM teams t $where ORDER BY t.id");
    $stmt->execute($args);
    $rows = $stmt->fetchAll();
    if ($actor && $actor['role'] !== 'admin') {
        $rights = teamRights($pdo, $actor);
        $rows = array_values(array_filter($rows, fn($t) => !empty($rights[$t['id']]['visible'])));
        foreach ($rows as &$row) $row['editable'] = $rights[$row['id']]['editable'];
        unset($row);
    }
    if ($id && !$rows) rejectRequest(404, 'Team not found.');
    sendResponse('success', $id ? 'Team found' : 'Teams list', $id ? $rows[0] : $rows);
}

if (!in_array($method, ['POST', 'DELETE'], true)) rejectRequest(405, 'Method not allowed.');
$data = getJsonInput();
if ($method === 'DELETE' || ($data['action'] ?? '') === 'delete') {
    $id = requireTeam($pdo, $actor, $_GET['id'] ?? $data['id'] ?? null);
    $pdo->prepare('DELETE FROM teams WHERE id = ?')->execute([$id]);
    sendResponse('success', 'Team deleted');
}

$name = is_string($data['name'] ?? null) ? trim($data['name']) : '';
$sport = is_string($data['sport'] ?? null) ? trim($data['sport']) : '';
if ($name === '' || $sport === '' || mb_strlen($name) > 100 || mb_strlen($sport) > 50) {
    rejectRequest(400, 'Enter a team name and sport.');
}
$tournament = $data['tournament_id'] ?? null;
if ($tournament !== null && $tournament !== '') {
    $tournament = requireTournament($actor, $tournament);
    $check = $pdo->prepare('SELECT id FROM tournaments WHERE id = ?');
    $check->execute([$tournament]);
    if (!$check->fetch()) rejectRequest(404, 'Tournament not found.');
}
try {
    $pdo->prepare('INSERT INTO teams (name, sport) VALUES (?, ?)')->execute([$name, $sport]);
} catch (PDOException $error) {
    if (($error->errorInfo[1] ?? null) === 1062) rejectRequest(409, 'Team name already exists.');
    throw $error;
}
$id = $pdo->lastInsertId();
$pdo->prepare('INSERT INTO team_owners (team_id, user_id) VALUES (?, ?)')->execute([$id, $actor['id']]);
if ($tournament) {
    $pdo->prepare('INSERT INTO tournament_teams (tournament_id, team_id) VALUES (?, ?)')->execute([$tournament, $id]);
}
sendResponse('success', 'Team added', compact('id', 'name', 'sport'), 201);
