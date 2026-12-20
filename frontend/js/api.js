(function (root) {
    // All HTML pages are inside the frontend folder.
    const API_BASE = "../backend/php";
    let csrf;
    const workspace = root.document?.body?.hasAttribute("data-workspace");

    async function request(endpoint, options = {}) {
        const headers = {
            Accept: "application/json",
            ...options.headers
        };

        if (workspace && endpoint !== "auth.php") headers["X-SportsHub-Workspace"] = "1";
        if (options.body !== undefined) {
            headers["Content-Type"] = "application/json";
            headers["X-CSRF-Token"] = csrf || "";
        }

        let response;

        try {
            response = await fetch(`${API_BASE}/${endpoint}`, {
                credentials: "same-origin",
                ...options,
                headers
            });
        } catch (error) {
            throw new Error(
                "Cannot connect to the backend. Check that your server is running."
            );
        }

        const responseText = await response.text();
        let payload;

        try {
            payload = JSON.parse(responseText);
        } catch {
            if (responseText.includes("aes.js") || responseText.includes("__test")) {
                throw new Error(
                    "Security cookie expired on the server. Please reload the page and try again."
                );
            }

            throw new Error(
                `The backend returned invalid JSON (HTTP ${response.status}). Check the PHP endpoint and database config.`
            );
        }

        if (workspace && response.status === 401) {
            location.replace("login.html?expired=1");
        }
        if (!response.ok || payload.status !== "success") {
            throw new Error(
                payload.message || `Request failed: HTTP ${response.status}`
            );
        }

        if (endpoint === "auth.php") csrf = payload.data?.csrf;
        // PHP returns application data inside payload.data.
        return payload.data ?? null;
    }

    const API = {
        session() { return request("auth.php"); },
        auth(action, fields = {}) {
            return request("auth.php", {method:"POST", body:JSON.stringify({...fields, action})});
        },
        getAccess() { return request("admin.php"); },
        changeAccess(action, user_id, tournament_id) {
            return request("admin.php", {method:"POST", body:JSON.stringify({action, user_id, tournament_id})});
        },
        scoreHistory(before) {
            return request("history.php" + (before ? "?before=" + encodeURIComponent(before) : ""));
        },
        updateTeam(team) {
            return request("update-team.php", {method:"POST", body:JSON.stringify(team)});
        },
        // ------------------------------
        // TEAMS
        // ------------------------------

        getTeams(tournamentId = null) {
            const query = tournamentId !== null && tournamentId !== ""
                ? `?tournament_id=${encodeURIComponent(tournamentId)}`
                : "";

            return request(`teams.php${query}`);
        },

        getTeam(teamId) {
            return request(
                `teams.php?id=${encodeURIComponent(teamId)}`
            );
        },

        createTeam(team) {
            return request("teams.php", {
                method: "POST",
                body: JSON.stringify({
                    name: team.name,
                    sport: team.sport,
                    ...(team.tournament_id != null && team.tournament_id !== ""
                        ? { tournament_id: Number(team.tournament_id) }
                        : {})
                })
            });
        },

        deleteTeam(teamId) {
            return request("teams.php", {
                method: "POST",
                body: JSON.stringify({
                    action: "delete",
                    id: Number(teamId)
                })
            });
        },

        // ------------------------------
        // GROUPS
        // ------------------------------

        getAllGroups() {
            return request("groups.php");
        },

        getGroups(tournamentId) {
            if (tournamentId === null ||
                tournamentId === undefined ||
                tournamentId === "") {
                throw new Error("Tournament ID is required");
            }

            return request(
                `groups.php?tournament_id=${encodeURIComponent(tournamentId)}`
            );
        },

        saveGroups(tournamentId, groups, replace = true) {
            if (tournamentId === null ||
                tournamentId === undefined ||
                tournamentId === "") {
                throw new Error("Tournament ID is required");
            }

            if (!Array.isArray(groups)) {
                throw new TypeError("Groups must be an array");
            }

            // Match the request format expected by groups.php
            const normalizedGroups = groups.map((group, index) => {
                const teamIds = group.teamIds ?? group.team_ids ?? [];

                if (!Array.isArray(teamIds)) {
                    throw new TypeError(
                        `Group ${index + 1} must contain an array of team IDs`
                    );
                }

                return {
                    name: group.name ?? group.group_name ?? `Group ${index + 1}`,
                    team_ids: teamIds
                };
            });

            return request("groups.php", {
                method: "POST",
                body: JSON.stringify({
                    tournament_id: Number(tournamentId),
                    replace: replace,
                    groups: normalizedGroups
                })
            });
        },

        createGroup(tournamentId, groupName, teamIds = []) {
            return request("groups.php", {
                method: "POST",
                body: JSON.stringify({
                    tournament_id: Number(tournamentId),
                    group_name: groupName,
                    team_ids: teamIds
                })
            });
        },

        addTeamToGroup(tournamentId, groupId, teamId) {
            return request("groups.php", {
                method: "POST",
                body: JSON.stringify({
                    action: "add_member",
                    tournament_id: Number(tournamentId),
                    group_id: Number(groupId),
                    team_id: Number(teamId)
                })
            });
        },

        removeTeamFromGroup(groupId, teamId) {
            return request("groups.php", {
                method: "POST",
                body: JSON.stringify({
                    action: "remove_member",
                    group_id: Number(groupId),
                    team_id: Number(teamId)
                })
            });
        },

        clearGroups(tournamentId) {
            return request("groups.php", {
                method: "POST",
                body: JSON.stringify({
                    action: "clear",
                    tournament_id: Number(tournamentId)
                })
            });
        },

        // ------------------------------
        // TOURNAMENTS
        // ------------------------------

        getTournaments(status = null) {
            const query = status
                ? `?status=${encodeURIComponent(status)}`
                : "";

            return request(`tournaments.php${query}`);
        },

        getTournament(tournamentId) {
            return request(
                `tournaments.php?id=${encodeURIComponent(tournamentId)}`
            );
        },

        createTournament(tournament) {
            return request("tournaments.php", {
                method: "POST",
                body: JSON.stringify(tournament)
            });
        },

        updateTournament(tournamentId, updates) {
            return request("tournaments.php", {
                method: "POST",
                body: JSON.stringify({
                    action: "update",
                    id: Number(tournamentId),
                    ...updates
                })
            });
        },

        deleteTournament(tournamentId) {
            return request("tournaments.php", {
                method: "POST",
                body: JSON.stringify({
                    action: "delete",
                    id: Number(tournamentId)
                })
            });
        },

        addTeamToTournament(tournamentId, teamId) {
            return request("tournaments.php", {
                method: "POST",
                body: JSON.stringify({
                    action: "add_team",
                    tournament_id: Number(tournamentId),
                    team_id: Number(teamId)
                })
            });
        },

        // ------------------------------
        // MATCHES
        // ------------------------------

        getAllMatches() {
            return request("matches.php");
        },

        getMatchFeed() {
            return request("matches.php?timeline=1");
        },

        getMatches(tournamentId) {
            return request(
                `matches.php?tournament_id=${encodeURIComponent(tournamentId)}`
            );
        },

        generateRoundRobin(tournamentId) {
            return request("matches.php", {
                method: "POST",
                body: JSON.stringify({
                    action: "generate_round_robin",
                    tournament_id: Number(tournamentId)
                })
            });
        },

        scheduleMatch(match) {
            return request("matches.php", {
                method: "POST",
                body: JSON.stringify({
                    action: "schedule",
                    ...match
                })
            });
        },

        updateMatchStatus(matchId, status) {
            return request("matches.php", {
                method: "POST",
                body: JSON.stringify({
                    action: "update_status",
                    id: Number(matchId),
                    status
                })
            });
        },

        deleteMatch(matchId) {
            return request("matches.php", {
                method: "POST",
                body: JSON.stringify({
                    action: "delete",
                    id: Number(matchId)
                })
            });
        },

        // ------------------------------
        // RESULTS
        // ------------------------------

        getResults(tournamentId) {
            return request(
                `results.php?tournament_id=${encodeURIComponent(tournamentId)}`
            );
        },

        saveResult(matchId, team1Score, team2Score) {
            return request("results.php", {
                method: "POST",
                body: JSON.stringify({
                    match_id: Number(matchId),
                    team1_score: Number(team1Score),
                    team2_score: Number(team2Score)
                })
            });
        }
    };

    // Make API available to other browser scripts and Node.js tests.
    if (typeof module !== "undefined" && module.exports) {
        module.exports = API;
    }

    root.API = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
