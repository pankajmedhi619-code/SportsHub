<?php
// Edits are separate because teams.php treats any non-delete POST as a registration.
header('Content-Type: application/json; charset=UTF-8');
require_once __DIR__ . '/db.php';

function teamEditResponse(int $code, string $message, ?array $data = null): void
{
    http_response_code($code);
    echo json_encode([
        'status' => $code === 200 ? 'success' : 'error',
        'message' => $message,
        'data' => $data
    ]);
    exit;
}

if ($_SERVER['REQUEST_METHOD'] !== 'POST') {
    header('Allow: POST');
    teamEditResponse(405, 'Method not allowed');
}

$input = json_decode(file_get_contents('php://input'), true);
$id = filter_var($input['id'] ?? null, FILTER_VALIDATE_INT);
$name = is_string($input['name'] ?? null) ? trim($input['name']) : '';
$sport = is_string($input['sport'] ?? null) ? trim($input['sport']) : '';
if (!$id || $id < 1 || $name === '' || $sport === '' ||
    mb_strlen($name, 'UTF-8') > 100 || mb_strlen($sport, 'UTF-8') > 50) {
    teamEditResponse(400, 'Enter a valid team name and sport.');
}

$pdo = getConnection();
try {
    $pdo->beginTransaction();
    $find = $pdo->prepare('SELECT id FROM teams WHERE id = ? FOR UPDATE');
    $find->execute([$id]);
    if (!$find->fetchColumn()) {
        $pdo->rollBack();
        teamEditResponse(404, 'Team not found.');
    }
    $statement = $pdo->prepare('UPDATE teams SET name = ?, sport = ? WHERE id = ?');
    $statement->execute([$name, $sport, $id]);
    $pdo->commit();
    teamEditResponse(200, 'Team updated', compact('id', 'name', 'sport'));
} catch (PDOException $error) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    if (($error->errorInfo[1] ?? null) === 1062) {
        teamEditResponse(409, 'A team with that name already exists.');
    }
    teamEditResponse(500, 'Could not update the team. Please try again.');
}
