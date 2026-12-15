(() => {
    "use strict";
    const { $, params, esc, icon, link, count, status, action, empty, noTournaments, fill, init, loader,
        tournamentOptions, options, paginate, date, time, form, confirm } = Hub;
    const list = $("matchList"), tournament = $("tournamentSelect"), filter = $("filterStatus");
    const generate = $("generateButton"), create = $("newMatch");
    let tournaments = [], teams = [], matches = [], groups = [], current = 0;
    const selected = () => tournaments.find(t => t.id == tournament.value);
    function render(index = 0) {
        current = index;
        const rows = paginate(matches.filter(m => !filter.value || m.status === filter.value), index, render);
        if (!rows.length) {
            fill(list, filter.value ? empty("list-filter","No matches with this status","Try another status.") :
                teams.length < 2 ? empty("users-round","More teams needed","Enroll at least two teams to schedule a match.", link("teams",tournament.value),"Manage teams") :
                empty("calendar-days","No matches yet","Schedule a match or generate fixtures from saved groups."));
            return;
        }
        list.innerHTML = rows.map(m => {
            const ongoing = m.status === "ongoing";
            const stage = m.group_name || (m.stage === "group" ? "Group stage" : m.stage[0].toUpperCase()+m.stage.slice(1));
            return `<tr>
                <td><strong>${esc(m.team1_name)} <span class="vs">vs</span> ${esc(m.team2_name)}</strong>
                    <small>${esc(stage)}${m.outcome ? " · " + m.team1_score + " – " + m.team2_score : ""}</small></td>
                <td data-label="Date &amp; time">${date(m.match_date)}<small>${time(m.match_date)}</small></td>
                <td data-label="Venue">${esc(m.venue || "Venue TBD")}</td>
                <td>${status(m.status)}</td>
                <td><div class="actions">
                    ${m.status === "completed" ? "" : `<button class="link" data-status="${m.id}">${ongoing ? "Mark scheduled" : "Mark ongoing"}</button>`}
                    <a class="icon-btn" aria-label="${m.outcome ? "Update" : "Record"} score" title="${m.outcome ? "Update" : "Record"} score" href="${link("results",m.tournament_id)}&match=${m.id}">${icon("medal")}</a>
                    ${action("pencil","Edit fixture",m.id)}${action("trash-2","Delete fixture",m.id)}
                </div></td>
            </tr>`;
        }).join("");
    }
    const reload = loader(list, () => {
        generate.disabled = create.disabled = filter.disabled = true;
        return Promise.all([API.getTeams(tournament.value),API.getMatches(tournament.value),API.getGroups(tournament.value)]);
    }, ([registered,fixtures,data]) => {
        teams = registered;
        matches = fixtures;
        groups = data.groups;
        generate.hidden = selected().format === "knockout";
        generate.disabled = create.disabled = filter.disabled = false;
        render(current);
    });
    function edit(m) {
        const id = Number(tournament.value);
        const [day,clock] = (m?.match_date || "").split(" ");
        form({title:m ? "Edit fixture" : "Schedule match", id:"matchForm",
            fields: `${m ? `<strong>${esc(m.team1_name)} vs ${esc(m.team2_name)}</strong>` : `
                <label>Tournament<select id="scheduleTournament" required></select></label>
                <label>First team<select id="team1" required></select></label>
                <label>Second team<select id="team2" required></select></label>
                <p id="enrollment" hidden>Enroll at least two teams to schedule a match. <a class="link">Manage teams</a></p>`}
                <div class="pair">
                    <label>Date<input type="date" id="matchDate" value="${esc(day)}" required></label>
                    <label>Time<input type="time" id="matchTime" value="${esc(clock?.slice(0,5))}" required></label>
                </div>
                <label>Venue (optional)<input id="venue" value="${esc(m?.venue)}" maxlength="100" placeholder="Enter venue"></label>`,
            submit:m ? "Save changes" : "Schedule match",
            save: async () => {
                const when = `${$("matchDate").value} ${$("matchTime").value}:00`;
                const fields = {match_date:when, venue:$("venue").value.trim()};
                if (m) {
                    // scheduleMatch forwards the explicit update action to matches.php.
                    await API.scheduleMatch({action:"update", id:m.id, ...fields});
                } else {
                    const team1_id = Number($("team1").value), team2_id = Number($("team2").value);
                    if (team1_id === team2_id) throw Error("Choose two different teams.");
                    const tournament_id = Number($("scheduleTournament").value);
                    await API.scheduleMatch({tournament_id,team1_id,team2_id,...fields});
                    tournament.value = tournament_id;
                    filter.value = "";
                    current = 0;
                }
                await reload();
                return m ? "Fixture updated." : "Match scheduled.";
            }
        });
        if (m) return;
        const picker = $("scheduleTournament"), one = $("team1"), two = $("team2");
        const submit = $("matchForm").querySelector('[type="submit"]');
        tournamentOptions(picker,tournaments,id);
        function show(registered) {
            options(one,registered,"","Select first team");
            options(two,registered,"","Select second team");
            $("enrollment").hidden = registered.length >= 2;
            $("enrollment").querySelector("a").href = link("teams",picker.value);
            submit.disabled = registered.length < 2;
        }
        picker.onchange = async () => {
            const requested = picker.value;
            submit.disabled = true;
            one.disabled = two.disabled = true;
            $("message").textContent = "";
            try {
                const data = await API.getTeams(requested);
                if (picker.isConnected && picker.value === requested) show(data);
            } catch (error) { if (picker.isConnected) $("message").textContent = error.message; }
        };
        show(teams);
    }
    list.onclick = async e => {
        const button = e.target.closest("button");
        if (!button) return;
        const m = matches.find(m => m.id == Object.values(button.dataset)[0]);
        if (button.hasAttribute("data-pencil")) edit(m);
        if (button.hasAttribute("data-trash-2")) confirm("Delete match?",
            `Delete ${m.team1_name} vs ${m.team2_name} and any recorded result? This cannot be undone.`,
            "Delete match", async () => { await API.deleteMatch(m.id); await reload(); return "Match deleted."; });
        if (button.hasAttribute("data-status")) {
            button.disabled = true;
            try {
                await API.updateMatchStatus(m.id,m.status === "ongoing" ? "scheduled" : "ongoing");
                await reload();
                Hub.toast("Match status updated.");
            } catch (error) { button.disabled = false; Hub.toast(error.message,true); }
        }
    };
    generate.onclick = () => {
        const pairs = groups.reduce((n,g) => n + g.teams.length * (g.teams.length - 1) / 2,0);
        if (!pairs) {
            Hub.modal("Generate fixtures",empty("network","Groups needed","Assign at least two teams to a group first.",link("groups",tournament.value),"Manage groups"));
            return;
        }
        confirm("Generate round-robin fixtures?",
            `${selected().name} has ${count(pairs,"pairing")} within its saved groups. Existing fixtures for the same group and teams will be skipped.`,
            "Generate fixtures", async () => {
                const data = await API.generateRoundRobin(tournament.value);
                filter.value = "";
                current = 0;
                await reload();
                return data.created ? `Created ${count(data.created,"fixture")}.` : "All fixtures already exist.";
            },false);
    };
    create.disabled = generate.disabled = true;
    init(async () => {
        tournaments = await API.getTournaments();
        const all = !params.has("tournament") && tournaments.length ? await API.getAllMatches() : [];
        tournamentOptions(tournament,tournaments,params.get("tournament") || all[0]?.tournament_id);
        if (!tournaments.length) { fill(list,noTournaments()); generate.hidden = true; return; }
        tournament.onchange = () => { current = 0; filter.value = ""; reload(); };
        filter.onchange = () => render();
        create.onclick = () => edit();
        await reload();
        if (params.has("new") && !create.disabled) {
            history.replaceState(null,"",location.pathname);
            edit();
        }
    },list);
})();
