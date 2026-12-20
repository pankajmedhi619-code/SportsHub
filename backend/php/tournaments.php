<?php
require_once __DIR__ . '/access.php';
$pdo = getConnection();
$actor = sportsAccess($pdo);
$method = $_SERVER['REQUEST_METHOD'];

if ($method === 'GET') {
    if (isset($_GET['id'])) {
        $id = positiveId($_GET['id']);
        if ($actor) requireTournament($actor, $id);
        $stmt = $pdo->prepare('SELECT * FROM tournaments WHERE id = ?');
        $stmt->execute([$id]);
        $tournament = $stmt->fetch();
        if (!$tournament) rejectRequest(404, 'Tournament not found.');
        $teams = $pdo->prepare('SELECT t.id, t.name, t.sport FROM teams t
            JOIN tournament_teams tt ON t.id = tt.team_id WHERE tt.tournament_id = ?');
        $teams->execute([$id]);
        $tournament['teams'] = $teams->fetchAll();
        sendResponse('success', 'Tournament found', $tournament);
    }
    $where = isset($_GET['status']) ? 'WHERE status = ?' : '';
    $stmt = $pdo->prepare("SELECT * FROM tournaments $where ORDER BY id DESC");
    $stmt->execute($where ? [$_GET['status']] : []);
    sendResponse('success', 'Tournaments list', tournamentRows($actor, $stmt->fetchAll(), 'id'));
}

if (!in_array($method, ['POST', 'PUT', 'DELETE'], true)) rejectRequest(405, 'Method not allowed.');
$data = getJsonInput();
$action = match ($method) {
    'DELETE' => 'delete', 'PUT' => 'update', default => $data['action'] ?? 'create'
};
if ($action === 'add_team') {
    $id = requireTournament($actor, $data['tournament_id'] ?? null);
    $teamId = requireTeam($pdo, $actor, $data['team_id'] ?? null);
    $stmt = $pdo->prepare('INSERT INTO tournament_teams (tournament_id, team_id) VALUES (?, ?)');
    try {
        $stmt->execute([$id, $teamId]);
    } catch (PDOException $e) {
        if (($e->errorInfo[1] ?? null) === 1062) rejectRequest(409, 'Team already in tournament.');
        if (($e->errorInfo[1] ?? null) === 1452) rejectRequest(404, 'Team or tournament not found.');
        throw $e;
    }
    sendResponse('success', 'Team added to tournament', ['tournament_id' => $id, 'team_id' => $teamId], 201);
}
if ($action === 'delete') {
    $id = requireTournament($actor, $_GET['id'] ?? $data['id'] ?? null);
    $pdo->prepare('DELETE FROM tournaments WHERE id = ?')->execute([$id]);
    sendResponse('success', 'Tournament deleted');
}
if (!in_array($action, ['update', 'create'], true)) rejectRequest(400, 'Unknown action.');
$creating = $action === 'create';
if (!$creating) {
    $id = requireTournament($actor, $_GET['id'] ?? $data['id'] ?? null);
    $stmt = $pdo->prepare('SELECT * FROM tournaments WHERE id = ? FOR UPDATE');
    $stmt->execute([$id]);
    $tournament = $stmt->fetch();
    if (!$tournament) rejectRequest(404, 'Tournament not found.');
    $data += $tournament;
}
$name = is_string($data['name'] ?? null) ? trim($data['name']) : '';
$sport = is_string($data['sport'] ?? null) ? trim($data['sport']) : '';
$format = $data['format'] ?? 'both';
$status = $data['status'] ?? 'upcoming';
if ($name === '' || $sport === '' || mb_strlen($name) > 100 || mb_strlen($sport) > 50) {
    rejectRequest(400, 'Enter a valid tournament name and sport.');
}
if (!in_array($format, ['both', 'round_robin', 'knockout'], true) ||
    !in_array($status, ['upcoming', 'ongoing', 'completed'], true)) {
    rejectRequest(400, 'Invalid format or status.');
}
try {
    if ($creating) {
        $pdo->prepare('INSERT INTO tournaments (name, sport, format, status) VALUES (?, ?, ?, ?)')
            ->execute([$name, $sport, $format, $status]);
        $id = $pdo->lastInsertId();
    } else {
        $pdo->prepare('UPDATE tournaments SET name = ?, sport = ?, format = ?, status = ? WHERE id = ?')
            ->execute([$name, $sport, $format, $status, $id]);
    }
} catch (PDOException $error) {
    if (($error->errorInfo[1] ?? null) === 1062) rejectRequest(409, 'Tournament name already exists.');
    throw $error;
}
if ($creating) {
    if ($actor['role'] === 'organizer') {
        $pdo->prepare('INSERT INTO tournament_organizers (tournament_id, user_id) VALUES (?, ?)')->execute([$id, $actor['id']]);
    }
    $teamIds = $data['team_ids'] ?? [];
    if (!is_array($teamIds)) rejectRequest(400, 'Invalid team list.');
    $link = $pdo->prepare('INSERT INTO tournament_teams (tournament_id, team_id) VALUES (?, ?)');
    foreach (array_unique(array_map('positiveId', $teamIds)) as $teamId) {
        $link->execute([$id, requireTeam($pdo, $actor, $teamId)]);
    }
}
sendResponse('success', $creating ? 'Tournament created' : 'Tournament updated',
    compact('id', 'name', 'sport', 'format', 'status'), $creating ? 201 : 200);
