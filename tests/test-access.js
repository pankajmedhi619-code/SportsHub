// Run only against a disposable local installation of database/tournament.sql.
// See README.md. This creates staff accounts and changes sample scores.
const assert = require("node:assert/strict");
const { TEST_URL, TEST_PASSWORD } = process.env;
if (!TEST_URL && !TEST_PASSWORD) {
    console.log("Skipping access integration tests. See README.md for local setup.");
    process.exit(0);
}
const base = new URL("backend/php/", TEST_URL);
assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname) && TEST_PASSWORD);
const credentials = { email: "organizer@example.test", password: TEST_PASSWORD };
const adminCredentials = { email: "admin@example.test", password: TEST_PASSWORD };

function client() {
    let cookie, csrf;
    return async (route, data, expected = 200, options = {}) => {
        const method = options.method || (data ? "POST" : "GET");
        const headers = {};
        if (cookie) headers.Cookie = cookie;
        if (options.private) headers["X-SportsHub-Workspace"] = "1";
        if (data) headers["Content-Type"] = "application/json";
        if (csrf && options.csrf !== false) headers["X-CSRF-Token"] = options.csrf || csrf;
        const response = await fetch(new URL(route, base), {
            method, headers, body: JSON.stringify(data), redirect: "error"
        });
        const session = response.headers.get("set-cookie");
        if (session) {
            assert.match(session, /httponly/i);
            assert.match(session, /samesite=lax/i);
            cookie = session.split(";")[0];
        }
        const payload = await response.json();
        assert.equal(response.status, expected, `${method} ${route} returned ${response.status}: ${payload.message}`);
        assert.equal(payload.status, expected < 400 ? "success" : "error");
        if (payload.data?.csrf) csrf = payload.data.csrf;
        return payload.data;
    };
}

async function test() {
    const guest = client(), admin = client(), manager = client();
    const scope = {private: true};
    const score = {match_id: 1, team1_score: 7, team2_score: 3};
    assert.equal((await guest("auth.php")).user, null);
    assert.equal((await guest("tournaments.php")).length, 3);
    assert.equal((await guest("teams.php")).length, 10);
    assert.equal((await guest("matches.php")).length, 6);
    assert.equal((await guest("groups.php")).length, 2);
    assert.equal((await guest("results.php?tournament_id=1")).length, 2);
    for (const file of ["tournaments", "teams", "update-team", "matches", "results", "groups", "admin", "history"]) {
        for (const method of ["POST", "PUT", "DELETE"]) {
            await guest(file + ".php", score, 401, {method});
        }
        await guest(file + ".php", undefined, 401, scope);
    }
    await guest("history.php", undefined, 401);
    await guest("admin.php", undefined, 401);
    assert.equal((await fetch(new URL("setup.php", base))).status, 404);
    console.log("Public reads, signed-out write rejection and private routes passed.");

    await manager("auth.php");
    const registration = {...credentials, action:"register", name:"Organizer", role:"admin", status:"active"};
    await manager("auth.php", registration, 403, {csrf:false});
    await manager("auth.php", {...registration, password:"short"}, 400);
    await manager("auth.php", registration);
    const login = {action:"login", ...credentials};
    await manager("auth.php", login, 403);
    const old = await admin("auth.php");
    const active = await admin("auth.php", {action:"login", ...adminCredentials});
    assert.notEqual(old.csrf, active.csrf);
    assert.equal(active.user.role, "admin");
    await admin("results.php", score, 403, {csrf:old.csrf});
    await admin("results.php", score, 403, {csrf:false});
    const {users} = await admin("admin.php");
    assert.ok(!users.some(u => "password_hash" in u));
    const account = users.find(u => u.email === credentials.email);
    assert.equal(account.role, "organizer");
    assert.equal(account.status, "pending");
    const change = (action, tournament_id) => admin("admin.php", {action,user_id:account.id,tournament_id});
    await change("activate");
    await manager("auth.php", {...login,password:TEST_PASSWORD + "wrong"}, 401);
    await manager("auth.php", login);
    await manager("admin.php", undefined, 403);
    await manager("admin.php", {action:"assign", user_id:account.id, tournament_id:1}, 403);
    assert.deepEqual(await manager("tournaments.php", undefined, 200, scope), []);
    console.log("CSRF, registration, role enforcement, approval and login passed.");

    await change("assign", 2);
    const owned = await manager("tournaments.php", {name:"Access test",sport:"Cricket"}, 201);
    const visible = () => manager("tournaments.php", undefined, 200, scope);
    assert.deepEqual((await visible()).map(t=>t.id), [Number(owned.id),2]);
    await manager("tournaments.php", {action:"update",id:owned.id,status:"ongoing"});
    await manager("tournaments.php", {action:"add_team", tournament_id:owned.id, team_id:1}, 403);
    await manager("tournaments.php", {name:"Rollback",sport:"Football",team_ids:[1]}, 403);
    assert.equal((await visible()).length, 2);
    await manager("teams.php",{name:"Other team",sport:"Cricket",tournament_id:1},403);
    await manager("results.php", {...score,tournament_id:2},403);
    await manager("matches.php",{action:"update_status",id:1,tournament_id:2,status:"ongoing"},403);
    await manager("groups.php",{action:"remove_member",group_id:1,team_id:1},403);
    await manager("groups.php?tournament_id=1",undefined,403,{method:"DELETE"});
    for (const route of ["tournaments","groups","matches","teams"]) {
        await manager(route+".php?id=1", {name:"Spoofed",id:2}, 403, {method:"DELETE"});
    }
    await manager("update-team.php",{id:1,name:"Other team",sport:"Cricket"},403);
    await manager("matches.php?id=1", {venue:"Other"}, 403, {method:"PUT"});
    await manager("groups.php?id=1", {group_name:"Other"}, 403, {method:"PUT"});
    await manager("tournaments.php?id=1", {status:"completed"}, 403, {method:"PUT"});
    await manager("tournaments.php",{action:"delete",id:owned.id});
    assert.equal((await guest("results.php?tournament_id=1"))[0].team1_score, 5);
    console.log("Ownership, rollback and cross-tournament restrictions passed.");

    await change("assign",1);
    await manager("results.php", {...score,team2_score:-1},400);
    await manager("results.php", score);
    await manager("results.php", {...score,team1_score:5});
    const history = () => manager("history.php?match_id=1");
    const {items} = await history();
    assert.deepEqual(items.map(row=>[row.previous_team1_score,row.team1_score,row.user_id]),[[7,5,account.id],[5,7,account.id]]);
    const shared = await admin("teams.php",{name:"Shared",sport:"Cricket",tournament_id:1},201);
    await admin("tournaments.php",{action:"add_team",tournament_id:3,team_id:shared.id},201);
    assert.equal((await manager("teams.php?id="+shared.id,undefined,200,scope)).editable,false);
    await manager("teams.php",{action:"delete",id:shared.id},403);
    await manager("update-team.php",{id:shared.id,name:"Shared edit",sport:"Cricket"},403);
    await admin("teams.php",{action:"delete",id:shared.id});
    await change("revoke",1);
    await manager("results.php",score,403);
    assert.equal((await history()).items.length,0);
    await change("suspend");
    await change("activate");
    await manager("tournaments.php",undefined,401,scope);
    await manager("auth.php");
    await manager("auth.php",login);
    await manager("auth.php",{action:"logout"});
    await manager("tournaments.php",undefined,401,scope);
    await admin("auth.php",{action:"logout"});
    console.log("Score corrections, scoped history, shared teams, revocation, session invalidation and logout passed.");
}

test().catch(error => { console.error(error); process.exitCode = 1; });
