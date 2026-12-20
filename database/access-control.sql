-- Run against the existing SportsHub database. No seeded administrator.
CREATE TABLE IF NOT EXISTS users (
    id INT AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    email VARCHAR(254) CHARACTER SET ascii COLLATE ascii_general_ci NOT NULL UNIQUE,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('organizer','admin') NOT NULL DEFAULT 'organizer',
    status ENUM('pending','active','suspended') NOT NULL DEFAULT 'pending',
    session_version INT NOT NULL DEFAULT 1,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS tournament_organizers (
    tournament_id INT NOT NULL,
    user_id INT NOT NULL,
    PRIMARY KEY (tournament_id, user_id),
    FOREIGN KEY (tournament_id) REFERENCES tournaments(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS team_owners (
    team_id INT PRIMARY KEY,
    user_id INT NOT NULL,
    FOREIGN KEY (team_id) REFERENCES teams(id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- Snapshot names and scores so corrections remain traceable after a deletion.
CREATE TABLE IF NOT EXISTS score_history (
    id BIGINT AUTO_INCREMENT PRIMARY KEY,
    tournament_id INT NOT NULL,
    tournament_name VARCHAR(100) NOT NULL,
    match_id INT NOT NULL,
    team1_name VARCHAR(100) NOT NULL,
    team2_name VARCHAR(100) NOT NULL,
    previous_team1_score INT,
    previous_team2_score INT,
    team1_score INT NOT NULL,
    team2_score INT NOT NULL,
    user_id INT NOT NULL,
    changed_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    FOREIGN KEY (user_id) REFERENCES users(id),
    INDEX history_by_tournament (tournament_id, id),
    INDEX history_by_match (match_id, id)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS auth_attempts (
    bucket CHAR(64) CHARACTER SET ascii PRIMARY KEY,
    started_at DATETIME NOT NULL,
    attempts INT NOT NULL,
    INDEX expired_attempts (started_at)
) ENGINE=InnoDB;
