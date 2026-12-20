<?php
function validAccountName(string $name): bool {
    return $name !== '' && mb_strlen($name, 'UTF-8') <= 80;
}

function validAccountEmail(string $email): bool {
    return strlen($email) <= 254 && filter_var($email, FILTER_VALIDATE_EMAIL) !== false;
}

function validPassword(string $password): bool {
    return mb_strlen($password, 'UTF-8') >= 12 && strlen($password) <= 72 && !str_contains($password, "\0");
}

function accountHash(string $password): string {
    if (defined('PASSWORD_ARGON2ID')) {
        return password_hash($password, PASSWORD_ARGON2ID);
    }
    return password_hash($password, PASSWORD_BCRYPT, ['cost' => 12]);
}
