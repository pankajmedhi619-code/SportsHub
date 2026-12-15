(() => {
    "use strict";
    const { $, esc, icon, date, time, parse, link, empty, init, recent, timeline } = Hub;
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
                API.getTournaments(), API.getTeams(), API.getAllGroups(), API.getAllMatches()
            ]);
            if (version !== request) return;
            $("totalTeams").textContent = teams.length;
            $("totalGroups").textContent = groups.length;
            $("totalMatches").textContent = matches.length;
            $("totalTournaments").textContent = tournaments.length;
            Tournaments.overview(tournaments,load);
            $("newTournament").disabled = false;
            fixtures(matches,tournaments);
            init(async () => {
                const events = await recent(teams,tournaments,matches);
                if (request === version) $("activity").innerHTML = timeline(events.slice(0,4));
            }, $("activity"));
        } catch (error) {
            for (const id of ["activity","fixtures","tournamentList"]) Hub.fill($(id), empty("circle-alert","Data unavailable"));
            Hub.report(error);
        }
    }
    $("allActivity").onclick = Hub.activity;
    $("newTournament").disabled = true;
    load();
})();
