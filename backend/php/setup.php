<?php
// Bootstrap is only available to an operator with shell access to this installation.
if (PHP_SAPI !== 'cli') {
    http_response_code(404);
    exit;
}

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/accounts.php';

function prompt(string $label, bool $secret = false): string {
    static $interactive;
    $interactive ??= stream_isatty(STDIN);
    fwrite(STDERR, $label);
    $hide = $secret && $interactive;
    if ($hide && (PHP_OS_FAMILY === 'Windows' || !function_exists('exec'))) {
        throw new RuntimeException("Use redirected standard input for private password entry.");
    }
    if ($hide) {
        exec('stty -echo', $output, $status);
        if ($status !== 0) throw new RuntimeException('Cannot hide password input.');
    }
    try {
        return rtrim((string)fgets(STDIN), "\r\n");
    } finally {
        if ($hide) {
            exec('stty echo');
            fwrite(STDERR, PHP_EOL);
        }
    }
}

try {
    $db = getConnection();
    $schema = file_get_contents(__DIR__ . '/../../database/access-control.sql');
    if (!$schema) throw new RuntimeException('Missing access-control.sql.');
    foreach (explode(';', $schema) as $sql) {
        if (trim($sql) !== '') $db->exec($sql);
    }
    echo "SportsHub access tables are ready.\n";
    if (in_array('--migrate-only', $argv, true)) exit;
    if ($db->query("SELECT 1 FROM users WHERE role='admin' LIMIT 1")->fetchColumn()) {
        echo "An administrator already exists. No accounts changed.\n";
        exit;
    }
    $name = trim(prompt("Administrator name: "));
    $email = strtolower(trim(prompt("Administrator email: ")));
    if (!validAccountName($name) || !validAccountEmail($email)) {
        throw new RuntimeException('Enter a name and valid email address.');
    }
    $password = prompt("Password (12 or more characters, up to 72 bytes): ", true);
    if (!validPassword($password) || !hash_equals($password, prompt("Repeat password: ", true))) {
        throw new RuntimeException('Password invalid or confirmation did not match.');
    }
    $create = $db->prepare("INSERT INTO users (name, email, password_hash, role, status)
                            VALUES (?, ?, ?, 'admin', 'active')");
    $create->execute([$name, $email, accountHash($password)]);
    echo "Administrator created. Sign in through Organizer login.\n";
} catch (Throwable $error) {
    fwrite(STDERR, "Setup failed. " . $error->getMessage() . PHP_EOL);
    exit(1);
}
