# SportsHub

SportsHub uses HTML, CSS, vanilla JavaScript, PHP 8.1+ with PDO MySQL and mbstring, and MySQL or MariaDB with InnoDB. Serve the frontend and PHP endpoints from the same origin.

The project root opens the public landing page at `frontend/index.html`. Visitors can search by tournament name or sport, check the latest results and switch to fixtures. The page lists up to three tournaments, with ongoing events first. Copy the directory URL to share an active search and status filter (for example, `frontend/index.html?view=directory&q=football&status=ongoing`), or share the link to a tournament's fixtures, teams, groups or results.

The landing page uses a locally hosted [football photograph by Warren Yip on Pexels](https://www.pexels.com/photo/dynamic-soccer-game-action-on-grass-field-32211199/).

## Enable accounts on an existing installation

1. Back up the database. Start MySQL in XAMPP and check that `backend/php/config.php` points to the existing database.
2. From the project root, run the following command on the server. On macOS with XAMPP, use the bundled PHP binary.

   ```sh
   /Applications/XAMPP/xamppfiles/bin/php backend/php/setup.php
   ```

   With PHP on your path, use `php backend/php/setup.php`. The CLI tool creates five access and history tables from [access-control.sql](database/access-control.sql). It prompts for the first administrator's name, email and password. Use at least 12 characters and at most 72 bytes. On macOS the password stays hidden as you type. There is no default password or web-based administrator registration.

3. Start Apache. Open the project root, choose **Organizer login**, and sign in with the administrator account. All existing tournaments start under administrator control.
4. Ask each organizer to choose **Request an organizer account** on the login page. In **Users & access**, confirm the person's identity independently before choosing **Approve**. Registration does not verify email ownership or send mail. Use **Assign** to give them an existing tournament.

Setup is safe to repeat and leaves an existing administrator unchanged. The `--migrate-only` flag creates the tables without prompting for an account. Run the full command before opening registration to visitors. On systems without hidden terminal input, supply the four lines through protected standard input. Keep credentials out of source control and shell history.

**Do not reimport [tournament.sql](database/tournament.sql) into an existing database.** It drops the sports tables and inserts demonstration records. For a fresh installation, create `backend/php/config.php` from [config.example.php](backend/php/config.example.php), initialize a new empty database using the sports schema in `database/tournament.sql`, then follow the setup steps above. The script targets `tournament_db`. Omit the sample `INSERT` statements for a fresh production site.

## Permissions

| Who | Access |
| --- | --- |
| Visitor | View every tournament, its enrolled teams, groups, fixtures, scores and standings from `frontend/index.html`. |
| Pending or suspended organizer | Public access only. |
| Active organizer | Create tournaments and manage those they create or are assigned. View the score history of those tournaments. |
| Administrator | Manage all tournaments and teams, review score history, approve or suspend accounts, and assign or revoke access. |

An assignment includes deleting the tournament. Revoking access preserves its records. Suspension invalidates existing sessions, including after restoration. Restoring an account keeps its assignments. Revoke assignments separately to remove them.

Unenrolled teams are private to their creator and the administrator. An organizer can change a shared team only if they manage every tournament it plays in. This prevents one competition's edits from changing another's scores or fixtures.

In **Results → Score history**, each score entry or correction shows the previous and new scores, participants, recorder and time. History starts with the first save after setup. Administrators can still review the saved entries after a match or tournament is deleted.

## Deployment

- Use HTTPS for all public traffic. If a reverse proxy terminates TLS, set `define('SESSION_HTTPS_ONLY', true);` in `config.php` and configure the server to supply the correct client IP. Login and registration limits use the server's client address.
- Configure PHP sessions with private, writable storage. The application uses HttpOnly, SameSite=Lax cookies and expires sessions after an hour of inactivity or 12 hours total. Configure PHP session garbage collection accordingly.
- Use a dedicated database account. Setup needs permission to create tables and references. Routine requests use SELECT, INSERT, UPDATE and DELETE. Keep the database and server logs private.
- Apache 2.4 can apply the included `.htaccess` with overrides, `mod_rewrite` and `mod_headers` enabled. For other web servers, allow the frontend, root redirect and public PHP endpoints only. Deny directory listings, dotfiles, setup tools, config files, tests, documentation and SQL files. Keep backups outside the web root.
- The sports GET endpoints serve public data by default. The dashboard sends `X-SportsHub-Workspace: 1` for a user-specific view. PHP checks the active account and resource permissions on every write, regardless of that header. The browser fetches a CSRF token from `auth.php` and sends `X-CSRF-Token` for mutations, including login and logout. Keep frontend and backend versions together when deploying.

## Tests

Run the algorithm checks from the repository root.

```sh
node tests/test-dsu.js
node tests/test-groups.js
node tests/test-group-integration.js
```

The optional [access integration test](tests/test-access.js) uses Node 22+ and **changes records**. Run it only against a disposable loopback copy with a freshly seeded database and a test administrator created with the email `admin@example.test`. Set `TEST_URL` to that copy's project root, including the trailing slash. Supply its temporary administrator password in `TEST_PASSWORD` via your test environment, then run `node tests/test-access.js`. The test checks public and private reads, mutations, CSRF, approval, ownership, shared teams, score history, revocation and logout. Discard that test database afterward.
