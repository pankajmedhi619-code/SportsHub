(() => {
    "use strict";
    const { $, params, esc, icon, avatar, action, empty, fill, init, loader, sportOptions, options,
        tournamentOptions, paginate, date, form, confirm } = Hub;
    const list = $("teamList");
    const tournament = $("filterTournament");
    let tournaments = [], teams = [], current = 0;

    // The original API client exposes registration and deletion only.
    async function updateTeam(team) {
        const response = await fetch("../backend/php/update-team.php", {
            method:"POST", headers:{"Content-Type":"application/json", Accept:"application/json"},
            body:JSON.stringify(team)
        });
        const result = await response.json();
        if (!response.ok || result.status !== "success") throw Error(result.message || "Unable to update team.");
    }
    function render(index = 0) {
        current = index;
        const q = $("search").value.trim().toLowerCase();
        const sport = $("filterSport").value;
        const filtered = teams.filter(t => t.name.toLowerCase().includes(q) && (!sport || t.sport === sport));
        const rows = paginate(filtered, index, render);
        if (!rows.length) {
            fill(list, q || sport ? empty("search", "No matching teams", "Try another name or filter.") :
                empty("users-round", tournament.value ? "No teams enrolled" : "No teams registered", "Use Add team to register your first team."));
            return;
        }
        list.innerHTML = rows.map(t => `<tr>
            <td><div class="entity">${avatar(t)}<strong>${esc(t.name)}</strong></div></td>
            <td data-label="Sport">${esc(t.sport)}</td>
            <td data-label="Registered">${date(t.created_at)}</td>
            <td><div class="actions">
                ${tournaments.length ? action("enroll","Enroll " + t.name,t.id,"user-round-plus") : ""}
                ${action("pencil","Edit " + t.name,t.id)}${action("trash-2","Delete " + t.name,t.id)}
            </div></td></tr>`).join("");
    }
    const reload = loader(list, () => API.getTeams(tournament.value), data => {
        teams = data;
        options($("filterSport"), [...new Set(teams.map(t => t.sport))], $("filterSport").value, "All sports");
        render(current);
    });
    function edit(team) {
        form({ title:team ? "Edit team" : "Add team", id:"teamForm",
            fields: `<label>Team name<input id="teamName" maxlength="100" value="${esc(team?.name)}" placeholder="Enter team name" required autofocus></label>
                ${team ? "" : '<label>Enroll in tournament<select id="tournamentSelect"></select></label>'}
                <label>Sport<select id="sport" required></select></label>`,
            submit:team ? "Save changes" : "Add team",
            save: async () => {
                const name = $("teamName").value.trim(), sport = $("sport").value;
                if (!name) throw Error("Enter a team name.");
                if (teams.some(t => t.id !== team?.id && t.name.toLowerCase() === name.toLowerCase())) {
                    throw Error("A team with that name already exists.");
                }
                if (team) {
                    await updateTeam({id:team.id,name,sport});
                    if ($("search").value) $("search").value = "";
                } else {
                    const id = $("tournamentSelect").value;
                    await API.createTeam({name,sport,tournament_id:id});
                    if (tournament.value) tournament.value = id;
                    $("search").value = "";
                    current = Math.floor(teams.length / 10);
                }
                $("filterSport").value = "";
                await reload();
                return team ? "Team updated." : "Team registered.";
            }
        });
        sportOptions($("sport"),team?.sport);
        if (!team) {
            const select = $("tournamentSelect");
            tournamentOptions(select, tournaments, tournament.value || tournaments[0]?.id, "None · Register only");
            select.onchange = () => {
                const t = tournaments.find(t => t.id == select.value);
                if (t) sportOptions($("sport"), t.sport);
            };
            select.onchange();
        }
    }
    function enroll(team) {
        form({title:"Enroll team", id:"enrollForm",
            fields: `<div class="entity">${avatar(team)}<strong>${esc(team.name)}</strong></div>
                <label>Tournament<select id="enrollTournament" required autofocus></select></label>`,
            submit:"Enroll team",
            save: async () => {
                const id = $("enrollTournament").value;
                await API.addTeamToTournament(id, team.id);
                tournament.value = id;
                $("search").value = $("filterSport").value = "";
                await reload();
                return "Team enrolled.";
            }
        });
        tournamentOptions($("enrollTournament"), tournaments, "", "Choose tournament");
    }
    list.onclick = event => {
        const button = event.target.closest("button");
        if (!button) return;
        const t = teams.find(t => t.id == Object.values(button.dataset)[0]);
        if (button.hasAttribute("data-enroll")) enroll(t);
        if (button.hasAttribute("data-pencil")) edit(t);
        if (button.hasAttribute("data-trash-2")) confirm("Delete team?",
            `Deleting “${t.name}” permanently removes its enrollments, group assignments, matches and results.`,
            "Delete team", async () => { await API.deleteTeam(t.id); await reload(); return "Team deleted."; });
    };
    $("newTeam").disabled = true;
    init(async () => {
        tournaments = await API.getTournaments();
        tournamentOptions(tournament,tournaments,params.get("tournament"),"All tournaments");
        $("search").value = params.get("q") || "";
        tournament.onchange = () => { current = 0; $("filterSport").value = ""; reload(); };
        $("filterSport").onchange = $("search").oninput = () => render();
        $("newTeam").onclick = () => edit();
        $("newTeam").disabled = false;
        await reload();
        if (params.has("new")) {
            history.replaceState(null,"",location.pathname);
            edit();
        }
    },list);
})();
