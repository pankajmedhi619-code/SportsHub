(() => {
    "use strict";
    const { $, esc, icon, date, time, parse, link, empty, count, recent, timeline } = Hub;
    function totals(tournaments, teams, groups, matches) {
        $("totalTeams").textContent = teams.length;
        $("totalGroups").textContent = groups.length;
        $("totalMatches").textContent = matches.length;
        $("totalTournaments").textContent = tournaments.length;
        const sports = new Set(teams.map(t => t.sport));
        const assigned = new Set(groups.flatMap(g => g.teams.map(t => t.id)));
        const results = matches.filter(m => m.outcome);
        $("tournamentsSummary").textContent = tournaments.filter(t => t.status === "ongoing").length + " ongoing";
        $("teamsSummary").textContent = count(sports.size, "sport");
        $("groupsSummary").textContent = count(assigned.size, "team") + " assigned";
        $("matchesSummary").textContent = count(results.length, "result") + " posted";
    }
    function scoreReminder(matches) {
        // A scheduled start time does not tell us when a match has finished.
        const today = new Date().setHours(0,0,0,0);
        const past = matches.filter(m => !m.outcome && m.status !== "ongoing" &&
            m.match_date && parse(m.match_date) < today).sort((a,b) => b.match_date.localeCompare(a.match_date));
        const target = $("scoreReminder");
        target.hidden = !past.length;
        if (!past.length) return;
        const match = past[0];
        target.href = link("results", match.tournament_id) + "&match=" + match.id;
        target.innerHTML = `${icon("calendar-days")}<span><strong>${past.length} past ${past.length === 1 ? "fixture" : "fixtures"} without scores</strong>
            <span class="reminder-match">${esc(match.team1_name)} vs ${esc(match.team2_name)} · ${date(match.match_date)}</span></span>
            <span class="link">Record score ${icon("arrow-right")}</span>`;
    }
    function fixtures(matches, tournaments) {
        const now = new Date();
        const scheduled = matches.filter(m => m.status === "scheduled");
        const next = scheduled.filter(m => !m.match_date || parse(m.match_date) >= now)
            .sort((a,b) => (a.match_date || "Z").localeCompare(b.match_date || "Z"));
        const previous = matches.filter(m => m.match_date && parse(m.match_date) < now)
            .sort((a,b) => b.match_date.localeCompare(a.match_date));
        const live = matches.filter(m => m.status === "ongoing");
        const shown = live.length || next.length ? [...live, ...next] : previous;
        $("fixturesTitle").textContent = live.length ? "Live & upcoming matches" :
            next.length || !shown.length ? "Upcoming matches" : "Past fixtures";
        const names = new Map(tournaments.map(t => [t.id,t.name]));
        function caption(match) {
            const name = names.get(match.tournament_id) || "";
            if (!match.match_date) return name;
            const year = parse(match.match_date).getFullYear();
            return year === now.getFullYear() || name.includes(year) ? name : `${name} · ${year}`;
        }
        $("fixtures").innerHTML = shown.slice(0,4).map(m => `<a class="fixture" href="${link("matches",m.tournament_id)}">
            <div class="date-box" title="${date(m.match_date)}">${m.match_date ? `<small>${date(m.match_date,{month:"short"})}</small>
                <strong>${date(m.match_date,{day:"2-digit"})}</strong>` : icon("calendar-days")}</div>
            <div><strong>${esc(m.team1_name)} <span class="vs">vs</span> ${esc(m.team2_name)}</strong>
                <small>${esc(caption(m))}</small></div>
            <div class="fixture-time"><strong>${m.status === "ongoing" ? "Ongoing" : time(m.match_date) || "Time TBD"}</strong>
                <small>${m.venue ? icon("map-pin") + esc(m.venue) : "Venue TBD"}</small></div></a>`).join("") ||
            empty("calendar-days","No upcoming matches","Schedule a match to see it here.","matches.html?new=1","Schedule match");
    }
    let version = 0;
    async function load() {
        const request = ++version;
        try {
            const [tournaments,teams,groups,matches] = await Promise.all([
                API.getTournaments(), API.getTeams(), API.getAllGroups(), API.getMatchFeed()
            ]);
            if (version !== request) return;
            totals(tournaments, teams, groups, matches);
            scoreReminder(matches);
            Tournaments.overview(tournaments,load);
            $("newTournament").disabled = false;
            fixtures(matches,tournaments);
            $("activity").innerHTML = timeline(recent(teams,tournaments,matches).slice(0,4));
        } catch (error) {
            if (request !== version) return;
            $("scoreReminder").hidden = true;
            for (const id of ["activity","fixtures","tournamentList"]) Hub.fill($(id), empty("circle-alert","Data unavailable"));
            Hub.report(error);
        }
    }
    $("allActivity").onclick = Hub.activity;
    $("newTournament").disabled = true;
    load();
})();
