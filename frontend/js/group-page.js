(() => {
    "use strict";
    const { $, params, esc, icon, link, count, avatar, action, empty, noTournaments, init, loader,
        tournamentOptions, options, toast, form, confirm } = Hub;
    const tournament = $("tournamentSelect"), size = $("maxGroupSize"), container = $("groupsContainer");
    let teams = [], saved = [], draft = null;
    function distribution() {
        const total = teams.length;
        const n = Number(size.value);
        if (!tournament.value) return;
        if (!total) {
            $("distribution").innerHTML = `${icon("users-round")}No teams enrolled <a class="link" href="${link("teams",tournament.value)}&new=1">Add team ${icon("arrow-right")}</a>`;
            return;
        }
        $("decrease").disabled = n <= 2;
        const valid = Number.isInteger(n) && n >= 2;
        const groups = valid ? GroupManager.generateGroups(teams,n) : [];
        const sizes = [...new Set(groups.map(g => g.teamIds.length))].reverse();
        $("distribution").innerHTML = `${icon("users-round")}<strong>${total} enrolled</strong>
            <span>${valid ? `${count(groups.length,"group")} · ${sizes.join("–")} ${sizes.at(-1) === 1 ? "team" : "teams"} per group` : "Enter a whole number of at least 2."}</span>`;
    }
    function render() {
        const byId = new Map(teams.map(t => [t.id,t]));
        const groups = draft ? draft.map(g => ({group_name:g.name, teams:g.teamIds.map(id => byId.get(id))})) : saved;
        const members = groups.reduce((n,g) => n + g.teams.length,0);
        $("manageTeams").href = link("teams", tournament.value);
        $("groupTitle").textContent = draft ? "Group preview" : "Tournament groups";
        $("groupState").hidden = !groups.length;
        $("groupState").textContent = draft ? "Unsaved" : `${members} of ${teams.length} assigned`;
        $("groupState").classList.toggle("warning",!!draft);
        $("groupActions").hidden = !!draft || !teams.length && !saved.length;
        $("clearGroupsBtn").hidden = !saved.length;
        $("assignTeam").hidden = members === teams.length;
        $("draftActions").hidden = !draft;
        $("generateGroupsBtn").disabled = !teams.length;
        $("generateGroupsBtn").innerHTML = icon("shuffle") + (draft || saved.length ? "Regenerate groups" : "Generate groups");
        distribution();
        if (!groups.length) {
            container.innerHTML = `<div class="card">${empty("network","No groups yet",
                teams.length ? "Generate a balanced draw or assign teams manually." : "Enroll teams before generating groups.",
                teams.length ? "" : link("teams",tournament.value), "Manage teams")}</div>`;
            return;
        }
        container.innerHTML = groups.map(g => `<article class="card group-card">
            <div class="card-head"><span class="group-mark">${icon("layers-3")}</span>
                <h3>${esc(g.group_name)}</h3><span class="badge">${count(g.teams.length,"team")}</span>
            </div>
            <ul>${g.teams.map((t,i) => `<li><span class="rank">${String(i+1).padStart(2,"0")}</span>
                ${avatar(t)}<strong>${esc(t.name)}</strong>${draft ? "" : action("remove", "Remove " + t.name + " from " + g.group_name, t.id,"x")}</li>`).join("") ||
                '<li class="muted">No teams assigned</li>'}</ul></article>`).join("");
    }
    const reload = loader(container, () => {
        $("generateGroupsBtn").disabled = true;
        $("groupActions").hidden = $("draftActions").hidden = $("groupState").hidden = true;
        $("distribution").replaceChildren();
        teams = []; saved = []; draft = null;
        return Promise.all([API.getTeams(tournament.value), API.getGroups(tournament.value)]);
    }, ([members,data]) => {
        teams = members;
        saved = data.groups;
        render();
    });
    function generate(reshuffle) {
        const ordered = teams.slice();
        // DSU preserves input order. Only vary that order on a redraw.
        if (reshuffle) {
            for (let i = ordered.length-1; i > 0; i--) {
                const j = Math.floor(Math.random() * (i+1));
                [ordered[i], ordered[j]] = [ordered[j], ordered[i]];
            }
        }
        draft = GroupManager.generateGroups(ordered, Number(size.value));
        render();
    }
    $("generator").onsubmit = e => {
        e.preventDefault();
        if (teams.length) generate(!!draft || !!saved.length);
    };
    size.oninput = () => {
        if (draft) { draft = null; render(); }
        else distribution();
    };
    $("decrease").onclick = () => { size.stepDown(); size.oninput(); };
    $("increase").onclick = () => { size.stepUp(); size.oninput(); };
    $("discard").onclick = () => { draft = null; render(); };
    async function save() {
        const total = draft.length;
        const id = tournament.value;
        await API.saveGroups(id,draft,true);
        await reload();
        return `${count(total,"group")} saved.`;
    }
    $("saveGroupsBtn").onclick = async () => {
        if (saved.length) {
            confirm("Replace saved groups?", "This replaces all assignments. Existing matches and results will remain, but their previous group links will be cleared.", "Replace groups", save);
            return;
        }
        $("draftActions").inert = $("generator").inert = true;
        $("saveGroupsBtn").disabled = true;
        try { toast(await save()); }
        catch (e) { toast(e.message,true); }
        finally {
            $("saveGroupsBtn").disabled = false;
            $("draftActions").inert = $("generator").inert = false;
        }
    };
    $("clearGroupsBtn").onclick = () => confirm("Clear groups?",
        "All group assignments and fixture links will be removed from this tournament. Teams, matches and results will remain.",
        "Clear groups",async () => { await API.clearGroups(tournament.value); await reload(); return "Groups cleared."; });
    $("assignTeam").onclick = () => {
        const assigned = new Set(saved.flatMap(g => g.teams.map(t => t.id)));
        form({title:"Assign team", id:"groupForm", submit:"Assign team",
            fields: `<label>Enrolled team<select id="teamSelect" autofocus required></select></label>
                <label>Group name<input id="groupNameInput" list="names" placeholder="Choose or name a new group" maxlength="50" required></label>
                <datalist id="names">${saved.map(g => `<option value="${esc(g.group_name)}"></option>`).join("")}</datalist>`,
            save:async () => {
                const name = $("groupNameInput").value.trim(), id = tournament.value, team = Number($("teamSelect").value);
                if (!name) throw Error("Enter a group name.");
                const existing = saved.find(g => g.group_name.toLowerCase() === name.toLowerCase());
                if (existing) await API.addTeamToGroup(id,existing.id,team);
                else await API.createGroup(id,name,[team]);
                await reload();
                return `Team assigned to ${name}.`;
            }
        });
        options($("teamSelect"),teams.filter(t => !assigned.has(t.id)), "", "Choose a team");
    };
    container.onclick = e => {
        const button = e.target.closest("[data-remove]");
        if (!button) return;
        const team = teams.find(t => t.id == button.dataset.remove);
        const group = saved.find(g => g.teams.some(t => t.id === team.id));
        confirm("Remove team?", `Remove ${team.name} from ${group.group_name}? The team stays enrolled in this tournament.`,
            "Remove team",async () => { await API.removeTeamFromGroup(group.id,team.id); await reload(); return "Team removed from group."; });
    };
    init(async () => {
        const tournaments = await API.getTournaments();
        const groups = !params.has("tournament") && tournaments.length ? await API.getAllGroups() : [];
        tournamentOptions(tournament,tournaments,params.get("tournament") || groups[0]?.tournament_id);
        if (!tournaments.length) { container.innerHTML = noTournaments(); return; }
        tournament.onchange = reload;
        await reload();
    },container);
})();
