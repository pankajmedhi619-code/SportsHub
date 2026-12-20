<p align="center">
  <img src="docs/assets/banner.svg" alt="SportsHub — Public fixtures, live standings and a role-based organizer workspace" width="100%">
</p>

<p align="center">
  <img src="docs/assets/badge-php.svg" alt="PHP 8.1+" height="24">
  <img src="docs/assets/badge-db.svg" alt="Database InnoDB" height="24">
  <img src="docs/assets/badge-js.svg" alt="Frontend Vanilla JS" height="24">
  <img src="docs/assets/badge-apache.svg" alt="Server Apache" height="24">
  <img src="docs/assets/badge-security.svg" alt="Access RBAC + CSRF" height="24">
</p>

<p align="center">
  A self-hosted, same-origin web application for publishing tournament coverage and running day-to-day competition operations with role-based access control, balanced DSU grouping, and transactional score auditing.
</p>

<p align="center">
  <a href="#overview">Overview</a> &middot;
  <a href="#interface-preview">Interface Preview</a> &middot;
  <a href="#architecture">Architecture</a> &middot;
  <a href="#quick-start">Quick Start</a> &middot;
  <a href="#security-and-access-control">Security</a> &middot;
  <a href="#api-reference">API Reference</a> &middot;
  <a href="#production-deployment">Deployment</a> &middot;
  <a href="#testing">Testing</a>
</p>

---

## Overview

SportsHub separates public viewing from authenticated tournament operations without requiring a build step, frontend framework, or external SaaS backend. Visitors browse tournaments, fixtures, scores, groups, and standings directly from `frontend/index.html`. Approved organizers and administrators sign in to a session-gated workspace to manage competitions, draw balanced groups, schedule fixtures, record or correct scores, and review an audit trail of every score change.

Key design choices:

- **Same-origin architecture**: HTML, CSS, vanilla JavaScript, and PHP JSON endpoints run behind one origin with HttpOnly, SameSite=Lax cookies and CSRF protection on every mutation.
- **No default credentials**: Bootstrap happens exclusively through a CLI-only script (`backend/php/setup.php`). Web requests to `setup.php` return HTTP `404`.
- **Transactional authorization**: Every write validates the active session, CSRF token, and row-level ownership inside the same MySQL/MariaDB InnoDB transaction using `FOR UPDATE` locks.
- **Zero-dependency frontend**: Uses native ES modules/scripts, CSS custom properties, self-hosted Inter typography, and a single Lucide SVG sprite — no npm build pipeline or external CDN runtime dependencies.

---

## Interface Preview

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="docs/assets/preview-public.svg" alt="SportsHub public landing page preview" width="100%">
      <p align="center"><strong>Public Portal</strong> (<code>frontend/index.html</code>)<br>Tournament search, featured competitions (ongoing first), latest results and fixtures switcher.</p>
    </td>
    <td width="50%" valign="top">
      <img src="docs/assets/preview-dashboard.svg" alt="SportsHub organizer dashboard preview" width="100%">
      <p align="center"><strong>Organizer &amp; Admin Workspace</strong> (<code>frontend/dashboard.html</code>)<br>Workspace totals, quick actions, upcoming fixtures, recent activity and admin access navigation.</p>
    </td>
  </tr>
</table>

<sub>Vector previews reflect the actual HTML/CSS layout and the sample records from <code>database/tournament.sql</code>. Live browser captures can be placed under <code>docs/screenshots/</code> (blocked from public web serving by <code>.htaccess</code>).</sub>

---

## Features

| Area | Capabilities |
| --- | --- |
| **Public Portal** | Search tournaments by name or sport; filter by status (`ongoing`, `upcoming`, `completed`) with shareable URLs (e.g. `frontend/index.html?view=directory&q=football&status=ongoing`); switch between latest results and fixtures; view tournament-specific Results, Fixtures, Groups, and Teams tabs; auto-computed standings sorted by wins then draws. |
| **Organizer Workspace** | Session-gated pages loaded dynamically by `frontend/js/workspace.js`; overview dashboard with live totals, past-fixture score reminders, and recent activity feed; keyboard-accessible search (`Ctrl+K` / `Cmd+K`); tournament creation and status updates; team registration, editing, and enrollment; balanced group generation; manual match scheduling and one-click round-robin fixture generation; score entry, corrections, and paginated score history modal. |
| **Administration** | Dedicated **Users &amp; access** view (`frontend/admin.html`) to review pending organizer requests, approve/suspend/restore accounts (with immediate session invalidation), assign or revoke tournament access, edit shared teams across all tournaments, and inspect preserved score history even after a match or tournament is deleted. |

---

## Architecture

<p align="center">
  <img src="docs/assets/architecture.svg" alt="SportsHub production request and data architecture diagram" width="100%">
</p>

### Tournament Workflow

<p align="center">
  <img src="docs/assets/workflow.svg" alt="Five-step workflow from tournament creation to audited score history" width="100%">
</p>

### Balanced Group Generation (DSU)

`frontend/js/dsu.js` implements a Disjoint Set Union (`DisjointSet`) using **path compression** in `find()` and **union by size** in `union()`. Given a tournament's registered teams and a maximum group size (`>= 2`), `frontend/js/groups.js` (`GroupManager.generateGroups`) partitions teams into `ceil(teams / maxGroupSize)` evenly balanced groups, merges each partition in the DSU, preserves deterministic ordering, and posts the resulting sets to `backend/php/groups.php`.

Round-robin match generation in `backend/php/matches.php` then reads saved `group_members` rows and creates every unordered pair `n * (n - 1) / 2` per group while skipping fixtures that already exist.

See [docs/database-design.md](docs/database-design.md) for the complete ER diagram and table definitions (7 core sports tables and 5 access/audit tables).

---

## Requirements

| Component | Requirement |
| --- | --- |
| **PHP** | `8.1+` with `pdo_mysql` and `mbstring` extensions enabled (uses `match`, `never`, `str_contains`, and Argon2id hashing with bcrypt cost-12 fallback) |
| **Database** | MySQL `8.0+` or MariaDB `10.6+` using the **InnoDB** storage engine (`CHECK` constraints and `utf8mb4` / `ascii` collations) |
| **Web Server** | Apache `2.4` with `mod_rewrite`, `mod_headers`, and `AllowOverride` enabled (or equivalent Nginx rules; see [Production Deployment](#production-deployment)) |
| **Browser** | Modern browser supporting ES2020+, `fetch`, `<dialog>`, and CSS `color-mix()` |
| **Node.js** | `22+` (only required to run the test suite) |

---

## Quick Start

### 1. Configure database credentials

Copy the example configuration file (which stays ignored by Git via `.gitignore`):

```sh
cp backend/php/config.example.php backend/php/config.php
```

Update the constants in `backend/php/config.php`:

| Constant | Default | Purpose |
| --- | --- | --- |
| `DB_HOST` | `'localhost'` | MySQL / MariaDB host |
| `DB_NAME` | `'tournament_db'` | Target database name |
| `DB_USER` | `'root'` | Database username (use a dedicated account in production) |
| `DB_PASS` | `''` | Database password |
| `DB_CHARSET` | `'utf8mb4'` | Connection character set |
| `SESSION_HTTPS_ONLY` | `false` | Set to `true` when terminating TLS at a reverse proxy |

### 2. Initialize the database

**Fresh installation** (empty database):

Import `database/tournament.sql` into a new database. It creates `tournament_db`, defines the 7 core sports tables, and inserts demonstration records. For a clean production database, omit the `INSERT` statements at the bottom of the file.

> **Warning:** Never re-import `database/tournament.sql` into an existing database. It executes `DROP TABLE IF EXISTS` on all seven sports tables and replaces them with sample data.

**Upgrading an existing installation:**

Back up your existing database first, confirm `backend/php/config.php` points to it, and skip straight to step 3. Do not run `database/tournament.sql`.

### 3. Run the CLI setup tool

From the repository root, run:

```sh
# Standard PHP on PATH
php backend/php/setup.php

# macOS with XAMPP bundled PHP
/Applications/XAMPP/xamppfiles/bin/php backend/php/setup.php
```

What `setup.php` does:

1. Applies `database/access-control.sql` to create `users`, `tournament_organizers`, `team_owners`, `score_history`, and `auth_attempts` if they do not already exist.
2. Checks whether an administrator account already exists. If none is found, it prompts for name, email, and password (minimum 12 characters, maximum 72 bytes, hidden input via `stty -echo` on POSIX terminals).

Useful flags and behavior:

- `php backend/php/setup.php --migrate-only` creates the access/audit tables without prompting for an administrator account.
- Safe to re-run: existing administrators and tables are left untouched.
- On environments without hidden terminal input (such as Windows), pipe the four lines (name, email, password, repeat password) over protected standard input and keep credentials out of shell history and source control.

### 4. Start the server and approve organizers

1. Start Apache and MySQL (e.g., via XAMPP) and ensure `AllowOverride`, `mod_rewrite`, and `mod_headers` are active.
2. Open the project root URL — `index.php` redirects to `frontend/index.html`.
3. Select **Organizer login** and sign in with the administrator account created in step 3. All pre-existing tournaments start under administrator control.
4. Organizers register via **Request organizer access** (`frontend/login.html?register`). Because registration does not send verification email, confirm each person's identity out of band before clicking **Approve** in **Users &amp; access**, then use **Assign** to grant access to specific tournaments.

---

## Security and Access Control

### Permission Matrix

| Role | Public Data | Create Tournaments | Manage Tournaments | Shared / Unenrolled Teams | Score History | User &amp; Access Admin |
| --- | --- | --- | --- | --- | --- | --- |
| **Visitor** | Read all | No | No | Enrolled teams read-only | No | No |
| **Pending / Suspended** | Read all | No | No | Enrolled teams read-only | No | No |
| **Active Organizer** | Read all | Yes | Own or assigned only (includes delete) | Unenrolled: creator only; shared: editable only if managing *every* linked tournament | Assigned tournaments only | No |
| **Administrator** | Read all | Yes | All tournaments | Full control over all teams | All tournaments (including deleted records) | Approve, suspend, restore, assign, revoke |

Notable behaviors:

- **Session revocation on suspension**: Suspending an organizer increments `users.session_version`, immediately invalidating every active session (even after the account is later restored).
- **Assignment persistence**: Restoring a suspended account retains its previous tournament assignments. Revoke assignments separately when removing access.
- **Audit preservation**: `score_history` stores snapshots of tournament name, team names, previous scores, new scores, recorder ID, and timestamp so administrators can trace changes after a match or tournament is deleted.

### Security Controls Implemented

| Layer | Control |
| --- | --- |
| **Passwords** | `PASSWORD_ARGON2ID` when available (otherwise bcrypt with cost `12`); 12-char minimum, 72-byte max, NUL bytes rejected; unknown-email logins perform equivalent hashing work to reduce timing side channels. |
| **Sessions** | `HttpOnly`, `SameSite=Lax`, `use_strict_mode=1`, `use_only_cookies=1`; path-scoped cookie name (`sportshub_<hash>`); `Secure` enabled automatically over HTTPS or when `SESSION_HTTPS_ONLY` is `true`; regenerated on login and logout; expires after 1 hour idle or 12 hours total. |
| **CSRF Protection** | Per-session 256-bit token issued by `auth.php`, sent via `X-CSRF-Token`, and verified using `hash_equals()` on every mutating request, including login and registration. |
| **Rate Limiting** | Shared across sessions in `auth_attempts` (SHA-256 hashed buckets, 15-minute sliding cleanup): 10 registration attempts per IP, 60 login attempts per IP, and 10 login attempts per email address. |
| **Database &amp; Locking** | PDO with `ATTR_EMULATE_PREPARES => false` and `ATTR_ERRMODE => ERRMODE_EXCEPTION`. Mutating endpoints open a transaction, lock target records with `FOR UPDATE`, derive `tournament_id` from the database rather than trusting client IDs, and roll back automatically on any rejected response. |
| **HTTP Hardening** | `.htaccess` disables directory listings (`Options -Indexes`); blocks dotfiles, `config.php`, `config.example.php`, `.sql`, `.log`, `.bak`, `.ini`, `.env`, and the `database/`, `docs/`, and `tests/` directories; sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: same-origin`, and `Content-Security-Policy: default-src 'self'; base-uri 'none'; frame-ancestors 'none'; object-src 'none'; form-action 'self'`. |
| **XSS &amp; Error Hygiene** | `display_errors` is disabled in `backend/php/db.php`; exceptions are logged via `error_log()` while clients receive generic error messages. All dynamic API values pass through `esc()` before DOM insertion. |
| **Workspace Scoping** | The dashboard sends `X-SportsHub-Workspace: 1` to request user-scoped `GET` lists. That header never grants write permission; PHP verifies the session, CSRF token, and ownership on every non-`GET` request. |

---

## API Reference

All endpoints live under `backend/php/` and return a consistent JSON envelope with `Cache-Control: no-store`:

```json
{
  "status": "success",
  "message": "Human-readable status message",
  "data": {}
}
```

Errors return the appropriate HTTP status (`400`, `401`, `403`, `404`, `405`, `409`, `429`, `500`, `503`) with `"status": "error"`. All write operations (`POST`, `PUT`, `DELETE`) require an active session cookie and a matching `X-CSRF-Token` header (except `auth.php` login/register/logout, which still require the session CSRF token fetched via `GET auth.php`).

| Endpoint | Methods | Query / Action | Auth | Description |
| --- | --- | --- | --- | --- |
| `auth.php` | `GET` | — | Public | Returns current session `user` (or `null`) and CSRF token. |
| `auth.php` | `POST` | `action`: `login`, `register`, `logout` | CSRF | Signs in, creates a pending organizer request, or destroys the session. |
| `admin.php` | `GET` | — | Admin | Lists all accounts (excluding `password_hash`) and tournament assignments. |
| `admin.php` | `POST` | `action`: `activate`, `suspend`, `assign`, `revoke` | Admin + CSRF | Updates account status (invalidating sessions) or manages tournament access. |
| `history.php` | `GET` | `?match_id=ID&before=ID` | Organizer / Admin | Cursor-paginated score change log (50 items per page), scoped by role. |
| `tournaments.php` | `GET` | `?id=ID` or `?status=STATUS` | Public / Scoped | Lists tournaments or fetches a single tournament with enrolled teams. |
| `tournaments.php` | `POST`, `PUT`, `DELETE` | `create`, `update`, `delete`, `add_team` | Organizer / Admin + CSRF | Creates/updates/deletes tournaments or enrolls teams (atomic link rollback on denied teams). |
| `teams.php` | `GET` | `?id=ID` or `?tournament_id=ID` | Public / Scoped | Publicly returns enrolled teams; workspace requests include creator/shared editability flags. |
| `teams.php` | `POST`, `DELETE` | create or `action: delete` | Organizer / Admin + CSRF | Creates a team (recorded in `team_owners`) or deletes an editable team. |
| `update-team.php` | `POST` | `{ id, name, sport }` | Organizer / Admin + CSRF | Updates a team name/sport (requires full ownership or admin role). |
| `groups.php` | `GET` | `?id=ID` or `?tournament_id=ID` | Public / Scoped | Fetches groups with member lists. |
| `groups.php` | `POST`, `PUT`, `DELETE` | batch `groups[]`, single create, `update`, `add_member`, `remove_member`, `clear`, `delete` | Organizer / Admin + CSRF | Saves DSU-generated groups or edits individual groups/memberships. |
| `matches.php` | `GET` | `?tournament_id=ID` or `?timeline=1` | Public / Scoped | Returns fixtures (with optional `recorded_at`/`result_id` timeline fields for the public feed). |
| `matches.php` | `POST`, `PUT`, `DELETE` | `schedule`, `generate_round_robin`, `update`, `update_status`, `delete` | Organizer / Admin + CSRF | Generates group round-robin fixtures, schedules matches, or updates/deletes records. |
| `results.php` | `GET` | `?tournament_id=ID` | Public / Scoped | Returns recorded match results for a tournament. |
| `results.php` | `POST` | `{ match_id, team1_score, team2_score }` | Organizer / Admin + CSRF | Upserts result, marks match `completed`, and appends a `score_history` row in one transaction. |
| `setup.php` | CLI only | `--migrate-only` (optional) | Shell | Creates access tables and initial admin; returns `404` over HTTP. |

---

## Production Deployment

Use this checklist before exposing SportsHub to public traffic:

1. **Enforce HTTPS everywhere**: Terminate TLS in front of the app and redirect plain HTTP to HTTPS. When TLS terminates at a reverse proxy (e.g. Nginx, Caddy, Cloudflare, or a load balancer), set `define('SESSION_HTTPS_ONLY', true);` in `backend/php/config.php` and configure the web server so `$_SERVER['REMOTE_ADDR']` reflects the real client IP (rate limiting keys off `REMOTE_ADDR`).
2. **Use a dedicated database user**: Grant `CREATE` and `REFERENCES` only during `setup.php` migrations. For runtime traffic, restrict the application user to `SELECT`, `INSERT`, `UPDATE`, and `DELETE` on `tournament_db`.
3. **Restrict exposed paths**:
   - On **Apache 2.4**, keep the included `.htaccess` active with `AllowOverride All` (or `Options FileInfo AuthConfig`), `mod_rewrite`, and `mod_headers` enabled.
   - On **Nginx** or other servers that ignore `.htaccess`, deny directory listing and explicitly block dotfiles, `config.php`, `config.example.php`, `setup.php`, `.sql`/`.log`/`.bak`/`.ini`/`.env` files, and the `database/`, `docs/`, and `tests/` directories. Replicate the three security headers from `.htaccess` (`X-Content-Type-Options`, `Referrer-Policy`, `Content-Security-Policy`).
4. **Configure PHP sessions and logging**: Store PHP session files in a private, writable directory outside the web root with `session.gc_maxlifetime` aligned with the 1-hour idle / 12-hour total limits (e.g. `43200`). Ensure PHP error logs are collected privately and not served over HTTP.
5. **Deploy frontend and backend together**: Keep `frontend/` and `backend/php/` synchronized during releases so CSRF token handling and the `X-SportsHub-Workspace` header match across client and server.
6. **Backups and migrations**: Run automated MySQL dumps to private storage outside the web root. Test restores periodically, and run `php backend/php/setup.php --migrate-only` when deploying schema updates.

### Common Troubleshooting

| Symptom | Likely Cause and Fix |
| --- | --- |
| `503 The database is unavailable` | MySQL/MariaDB is stopped or credentials in `backend/php/config.php` are invalid. Check PHP's server error log for the underlying PDO error. |
| `403 Your session changed` | Missing or stale `X-CSRF-Token`, or the browser blocked cookies. Refresh the page; check cookie `Secure` flag vs HTTP/HTTPS mismatch (`SESSION_HTTPS_ONLY`). |
| `401 Please sign in as an organizer` | Session expired (1h idle / 12h max) or account was suspended (`session_version` bumped). Sign back in at `frontend/login.html`. |
| `429 Too many attempts` | `auth_attempts` window triggered (10/15m register per IP, 60/15m login per IP, 10/15m login per email). Wait 15 minutes for the window to expire. |
| `setup.php` fails on macOS shell | Call XAMPP's bundled PHP binary directly: `/Applications/XAMPP/xamppfiles/bin/php backend/php/setup.php`. |

---

## Testing

### Unit & Algorithm Checks (Safe, Offline)

Run from the repository root:

```sh
node tests/test-dsu.js
node tests/test-groups.js
node tests/test-group-integration.js
```

These verify DSU set creation, union by size, duplicate/invalid ID handling, balanced group partitioning, and group-manager integration.

### Access Control Integration Test (Mutates Data)

`tests/test-access.js` requires **Node 22+** and **creates accounts and modifies sample scores**. Run it only against a disposable loopback instance loaded with a fresh copy of `database/tournament.sql` and a test administrator registered with email `admin@example.test`.

```sh
TEST_URL="http://localhost/Sports-tournament-Organizer-project-/" \
TEST_PASSWORD="your-temporary-test-password" \
node tests/test-access.js
```

It exercises public reads, signed-out write rejection, CSRF validation, registration role enforcement, admin approval, ownership/rollback checks, cross-tournament isolation, shared-team protection, score history snapshots, revocation, session invalidation, and logout. Discard the disposable database afterward.

---

## Project Structure

```text
.
├── .htaccess                     # Apache directory locks, deny rules & CSP/security headers
├── index.php                     # Root redirect to frontend/index.html
├── README.md
├── backend/
│   └── php/
│       ├── access.php            # Session management, CSRF guard, transactional RBAC helpers
│       ├── accounts.php          # Name/email/password validation & Argon2id/bcrypt hashing
│       ├── admin.php             # Admin user approval, suspension & assignment endpoint
│       ├── auth.php              # Login, pending registration, logout & rate limiting
│       ├── config.example.php    # Configuration template (copy to config.php, gitignored)
│       ├── db.php                # PDO MySQL connection factory (emulated prepares disabled)
│       ├── groups.php            # Group CRUD & DSU batch persistence API
│       ├── history.php           # Cursor-paginated score audit trail API
│       ├── matches.php           # Match scheduling, round-robin generator & timeline feed
│       ├── results.php           # Result upsert & score_history snapshot transaction
│       ├── setup.php             # CLI-only schema migrator & first-admin bootstrap
│       ├── teams.php             # Public/scoped team listing, creation & deletion
│       ├── tournaments.php       # Tournament CRUD & team enrollment API
│       └── update-team.php       # Ownership-checked team rename/sport update endpoint
├── database/
│   ├── access-control.sql        # 5 access, ownership, rate-limit & audit tables
│   └── tournament.sql            # 7 core sports tables + sample seed data (fresh install only)
├── docs/
│   ├── assets/                   # SVG banner, badges, architecture/workflow diagrams & previews
│   ├── database-design.md        # ER diagram and detailed schema documentation
│   └── project-plan.md           # Match/results logic notes and current limitations
├── frontend/
│   ├── index.html                # Public landing page, directory, fixtures & results portal
│   ├── login.html                # Organizer sign-in & account request page
│   ├── dashboard.html            # Authenticated overview dashboard
│   ├── tournaments.html          # Tournament management
│   ├── teams.html                # Team management & enrollment
│   ├── groups.html               # DSU group generator & editor
│   ├── matches.html              # Fixture scheduler & round-robin controls
│   ├── results.html              # Score recording, standings & score history modal
│   ├── admin.html                # Administrator user & access management
│   ├── assets/                   # Brand mark, sport court SVGs, Lucide sprite, Inter font, photo
│   ├── css/                      # style.css (tokens & workspace), public.css, home.css
│   └── js/                       # api.js, workspace.js, ui.js, dsu.js, groups.js & page scripts
└── tests/
    ├── test-dsu.js               # DSU unit tests
    ├── test-groups.js            # Balanced grouping unit tests
    ├── test-group-integration.js # DSU + API integration check
    └── test-access.js            # End-to-end auth/RBAC/audit test (loopback only)
```

---

## Known Limitations

- **Knockout progression**: The `knockout` and `both` formats exist in the database, but automatic bracket advancement and qualification rules are not yet implemented.
- **Email delivery**: Organizer registration queues requests for manual admin review without sending confirmation or password-reset emails.
- **Match statuses**: Supported statuses are `scheduled`, `ongoing`, and `completed` (a `postponed` status is not yet part of the schema).

---

## Credits and License

- **Hero photograph**: [Dynamic soccer game action on grass field](https://www.pexels.com/photo/dynamic-soccer-game-action-on-grass-field-32211199/) by Warren Yip on Pexels (hosted locally at `frontend/assets/football.jpg`).
- **Typography**: [Inter](https://github.com/rsms/inter) variable font — SIL Open Font License 1.1 ([frontend/assets/Inter-LICENSE.txt](frontend/assets/Inter-LICENSE.txt)).
- **Icons**: [Lucide](https://lucide.dev/) — ISC License ([frontend/assets/Lucide-LICENSE.txt](frontend/assets/Lucide-LICENSE.txt)).
- **Contributors**: Divyanshu, PankajMedhi, Shemphang Lyngdoh, and therahimulislam.

Third-party bundled assets remain under their respective licenses linked above. No repository-wide software license file is currently included; add a `LICENSE` file before distributing externally.
