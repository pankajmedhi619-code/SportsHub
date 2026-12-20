<?php
require_once __DIR__ . '/access.php';
$pdo = getConnection();
$actor = sportsAccess($pdo, true);
if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    rejectRequest(405, 'Method not allowed');
}

$input = getJsonInput();
$id = requireTeam($pdo, $actor, $input['id'] ?? null);
$name = is_string($input['name'] ?? null) ? trim($input['name']) : '';
$sport = is_string($input['sport'] ?? null) ? trim($input['sport']) : '';
if (!$id || $id < 1 || $name === '' || $sport === '' ||
    mb_strlen($name, 'UTF-8') > 100 || mb_strlen($sport, 'UTF-8') > 50) {
    rejectRequest(400, 'Enter a valid team name and sport.');
}

try {
    $find = $pdo->prepare('SELECT id FROM teams WHERE id = ? FOR UPDATE');
    $find->execute([$id]);
    if (!$find->fetchColumn()) {
        $pdo->rollBack();
        rejectRequest(404, 'Team not found.');
    }
    $statement = $pdo->prepare('UPDATE teams SET name = ?, sport = ? WHERE id = ?');
    $statement->execute([$name, $sport, $id]);
    sendResponse('success', 'Team updated', compact('id', 'name', 'sport'));
} catch (PDOException $error) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    if (($error->errorInfo[1] ?? null) === 1062) {
        rejectRequest(409, 'A team with that name already exists.');
    }
    rejectRequest(500, 'Could not update the team. Please try again.');
}
