<?php
require_once __DIR__ . '/access.php';
$pdo = getConnection();
$actor = sportsAccess($pdo);
$method = $_SERVER['REQUEST_METHOD'];

// GET: Fetch tournament results
if ($method === "GET") {
    $tournamentId = positiveId($_GET["tournament_id"] ?? null);
    if ($actor) requireTournament($actor, $tournamentId);

    if (!$tournamentId || !is_numeric($tournamentId)) {
        sendResponse("error", "Tournament ID is required", null, 400);
    }

    $sql = "
        SELECT
            r.id AS result_id,
            r.match_id,
            m.tournament_id,
            m.group_id,
            m.stage,
            m.match_date,
            m.venue,
            m.status,
            m.team1_id,
            t1.name AS team1_name,
            r.team1_score,
            m.team2_id,
            t2.name AS team2_name,
            r.team2_score,
            r.winner_team_id,
            r.outcome,
            r.recorded_at
        FROM results r
        JOIN matches m ON r.match_id = m.id
        JOIN teams t1 ON m.team1_id = t1.id
        JOIN teams t2 ON m.team2_id = t2.id
        WHERE m.tournament_id = ?
        ORDER BY m.match_date, m.id
    ";

    $stmt = $pdo->prepare($sql);
    $stmt->execute([(int)$tournamentId]);

    sendResponse("success", "Results fetched successfully", $stmt->fetchAll());
}

// POST: Save or update match result
if ($method === "POST") {
    $data = getJsonInput();

    $matchId = positiveId($data['match_id'] ?? null);
    $scores = [];
    foreach (['team1_score', 'team2_score'] as $key) {
        $value = $data[$key] ?? null;
        if ((!is_int($value) && !is_string($value)) ||
            !preg_match('/^[0-9]{1,10}$/D', (string)$value) || (int)$value > 2147483647) {
            rejectRequest(400, 'Both scores must be non-negative whole numbers.');
        }
        $scores[] = (int)$value;
    }
    [$team1Score, $team2Score] = $scores;

    // Determine winner and outcome
    if ($team1Score > $team2Score) {
        $outcome = "team1_win";
    } elseif ($team2Score > $team1Score) {
        $outcome = "team2_win";
    } else {
        $outcome = "draw";
    }

    // Fetch the match teams
    $matchStmt = $pdo->prepare("
        SELECT m.id, m.tournament_id, m.team1_id, m.team2_id, t.name AS tournament_name,
               a.name AS team1_name, b.name AS team2_name, r.team1_score, r.team2_score
        FROM matches m
        JOIN tournaments t ON t.id = m.tournament_id
        JOIN teams a ON a.id = m.team1_id
        JOIN teams b ON b.id = m.team2_id
        LEFT JOIN results r ON r.match_id = m.id
        WHERE m.id = ?
        FOR UPDATE
    ");

    $matchStmt->execute([$matchId]);
    $match = $matchStmt->fetch();

    if (!$match) {
        sendResponse("error", "Match not found", null, 404);
    }

    requireTournament($actor, $match['tournament_id']);
    $history = $pdo->prepare('INSERT INTO score_history
        (tournament_id, tournament_name, match_id, team1_name, team2_name,
         previous_team1_score, previous_team2_score, team1_score, team2_score, user_id)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)');
    $history->execute([$match['tournament_id'], $match['tournament_name'], $matchId,
        $match['team1_name'], $match['team2_name'], $match['team1_score'], $match['team2_score'],
        $team1Score, $team2Score, $actor['id']]);

    $winnerTeamId = null;

    if ($outcome === "team1_win") {
        $winnerTeamId = (int)$match["team1_id"];
    } elseif ($outcome === "team2_win") {
        $winnerTeamId = (int)$match["team2_id"];
    }

    // Insert result or update the existing result
    $resultStmt = $pdo->prepare("
        INSERT INTO results
            (match_id, team1_score, team2_score, winner_team_id, outcome)
        VALUES (?, ?, ?, ?, ?)
        ON DUPLICATE KEY UPDATE
            team1_score = VALUES(team1_score),
            team2_score = VALUES(team2_score),
            winner_team_id = VALUES(winner_team_id),
            outcome = VALUES(outcome),
            recorded_at = CURRENT_TIMESTAMP
    ");

    $resultStmt->execute([
        $matchId,
        $team1Score,
        $team2Score,
        $winnerTeamId,
        $outcome
    ]);

    // Mark match as completed
    $updateMatch = $pdo->prepare("
        UPDATE matches
        SET status = 'completed'
        WHERE id = ?
    ");

    $updateMatch->execute([$matchId]);

    sendResponse("success", "Result saved successfully", [
        "match_id" => $matchId,
        "team1_score" => $team1Score,
        "team2_score" => $team2Score,
        "winner_team_id" => $winnerTeamId,
        "outcome" => $outcome
    ]);
}

sendResponse("error", "Method not allowed", null, 405);
