(() => {
    "use strict";
    const { $, params, esc, icon, avatar, sportTile, formats, status, date, time, parse, empty, count, standingsTable } = Hub;
    const views = {results:"Results", matches:"Fixtures", groups:"Groups", teams:"Teams"};
    const requested = Number(params.get("tournament"));
    const tab = params.get("view");
    const defaultView = requested ? "results" : "home";
    const view = tab === "directory" || Object.hasOwn(views,tab) ? tab : defaultView;
    const home = view === "home";
    const combined = !requested && ["matches","results"].includes(view);
    const url = (id, section) => `?tournament=${Number(id)}&view=${section}`;
    const rank = {ongoing:0, upcoming:1, completed:2};
    const stages = {group:"Group stage", quarterfinal:"Quarterfinal", semifinal:"Semifinal", final:"Final"};
    let tournaments = [], eventNames = new Map(), selectedId = requested, busy = false;
    const current = document.querySelector(`[data-view="${home || combined ? view : "directory"}"]`);
    current.setAttribute("aria-current","page");

    function eventCard(t) {
        const title = home ? "h3" : "h2";
        return `<a class="event-card" href="${url(t.id,"results")}">
            ${sportTile(t.sport)}
            <div class="event-info"><${title}>${esc(t.name)}</${title}><small>${esc(t.sport)} · ${esc(formats[t.format])}</small></div>
            ${status(t.status)}${icon("chevron-right")}
        </a>`;
    }
    function eventList() {
        const term = home ? "" : $("lookup").value.trim().toLowerCase();
        const state = home ? "" : $("status").value;
        const filtered = home ? tournaments.slice(0,3) : tournaments.filter(t =>
            (!term || (t.name+" "+t.sport).toLowerCase().includes(term)) && (!state || t.status === state));
        const filteredOut = !filtered.length && tournaments.length;
        const list = home ? $("featured") : $("competitions");
        list.innerHTML = filtered.map(eventCard).join("") || empty("trophy",
            filteredOut ? "No matching tournaments" : "No tournaments yet",
            filteredOut ? "Try a different name, sport or status." : "New competitions will appear here.");
        if (!home) {
            $("directoryCount").textContent = count(filtered.length,"tournament");
            $("resetFilters").hidden = !state && !$("lookup").value;
        }
    }
    function filterDirectory() {
        const query = new URLSearchParams({view:"directory"});
        if ($("lookup").value.trim()) query.set("q",$("lookup").value.trim());
        if ($("status").value) query.set("status",$("status").value);
        history.replaceState(null,"","?"+query);
        eventList();
    }
    function matchCaption(m, linked) {
        const name = linked ? eventNames.get(m.tournament_id) : m.group_name || stages[m.stage];
        return `<div class="game-caption"><span>${esc(name || "Match")}</span><span>${date(m.match_date)}</span></div>`;
    }
    function score(m, linked = false) {
        const outcome = m.outcome === "draw" ? "Draw" : (m.outcome === "team1_win" ? m.team1_name : m.team2_name) + " won";
        const team = n => {
            const name = m[`team${n}_name`], id = m[`team${n}_id`];
            return `<div class="side">${avatar({id,name})}<strong>${esc(name)}</strong></div>`;
        };
        const content = `${matchCaption(m,linked)}
            <div class="score-line">${team(1)}
                <b>${m.team1_score} <span>–</span> ${m.team2_score}</b>
                ${team(2)}
            </div>
            ${linked ? `<span class="sr">${esc(outcome)}</span>` :
                `<div class="game-meta">${esc([time(m.match_date),m.venue,outcome].filter(Boolean).join(" · "))}</div>`}`;
        return linked ? `<a href="${url(m.tournament_id,"results")}#match-${m.id}" class="score-row">${content}</a>` :
            `<article id="match-${m.match_id}" class="score-row">${content}</article>`;
    }
    function fixture(m, linked = false) {
        const pairing = `<strong>${esc(m.team1_name)} <span class="vs">vs</span> ${esc(m.team2_name)}</strong>`;
        const details = [time(m.match_date),m.venue].filter(Boolean).join(" · ");
        const result = m.outcome ? `<b>${m.team1_score} – ${m.team2_score}</b>` : status(m.status);
        const content = `${matchCaption(m,linked)}<div class="pairing"><div>${pairing}
            ${details ? `<small>${esc(details)}</small>` : ""}</div>${result}</div>`;
        return linked ? `<a href="${url(m.tournament_id,"matches")}#match-${m.id}" class="fixture">${content}</a>` :
            `<article id="match-${m.id}" class="fixture">${content}</article>`;
    }
    function schedule(matches) {
        // Show what is on now and coming up first. Keep past fixtures accessible, newest first.
        const now = Date.now();
        const priority = m => {
            if (m.status === "ongoing") return 0;
            if (m.status === "completed") return 3;
            if (!m.match_date) return 2;
            return parse(m.match_date) >= now ? 1 : 3;
        };
        return matches.sort((a,b) => {
            const order = priority(a) - priority(b);
            if (order) return order;
            const byDate = (a.match_date || "").localeCompare(b.match_date || "");
            return (priority(a) === 3 ? -byDate : byDate) || a.id-b.id;
        });
    }
    const latestFirst = (a,b) => b.recorded_at.localeCompare(a.recorded_at) || b.result_id-a.result_id;

    let feedChosen = false;
    function showFeed(results) {
        feedChosen = true;
        $("latest").hidden = !results;
        $("schedule").hidden = results;
        $("resultsTab").setAttribute("aria-pressed",results);
        $("fixturesTab").setAttribute("aria-pressed",!results);
        $("allUpdates").href = results ? "?view=results" : "?view=matches";
        $("allUpdates").setAttribute("aria-label",results ? "View all results" : "View all fixtures");
    }
    function highlights(matches) {
        const results = matches.filter(m => m.outcome).sort(latestFirst);
        const open = schedule(matches.filter(m => m.status !== "completed"));
        if (!feedChosen) showFeed(results.length > 0 || !open.length);
        $("latest").innerHTML = results.slice(0,3).map(m => score(m,true)).join("") || empty("medal","No results posted yet");
        $("schedule").innerHTML = open.slice(0,3).map(m => fixture(m,true)).join("") || empty("calendar-days","No fixtures scheduled");
    }
    function tournamentPicker(id) {
        const choices = tournaments.map(t => new Option(t.name,t.id,false,t.id===id));
        if (["matches","results"].includes(view)) choices.unshift(new Option("All tournaments","",false,!id));
        $("tournament").replaceChildren(...choices);
    }
    function allTournaments(matches) {
        const results = view === "results";
        const rows = results ? matches.filter(m => m.outcome).sort(latestFirst) : schedule(matches);
        const render = results ? score : fixture;
        const noData = results ? empty("medal","No results posted yet") : empty("calendar-days","No fixtures scheduled");
        document.title = views[view] + " · SportsHub";
        $("eventTitle").textContent = views[view];
        $("eventMeta").hidden = true;
        $("sections").hidden = true;
        $("backToDirectory").hidden = true;
        tournamentPicker();
        $("details").innerHTML = `<section class="card public-feed">${rows.map(m => render(m,true)).join("") || noData}</section>`;
    }
    async function details() {
        const selected = tournaments.find(t => t.id === selectedId) || (!requested && tournaments[0]);
        if (!selected) {
            $("competition").hidden = true;
            throw Error("This tournament is unavailable.");
        }
        const id = selected.id;
        selectedId = id;
        let content;
        if (view === "groups") {
            const {groups} = await API.getGroups(id);
            content = groups.length ? `<div class="groups-grid">${groups.map(g => `<article class="card group-card">
                <div class="card-head"><h3>${esc(g.group_name)}</h3><span class="badge">${count(g.teams.length,"team")}</span></div>
                <ul>${g.teams.map(t=>`<li>${avatar(t)}<strong>${esc(t.name)}</strong></li>`).join("") || "<li>No teams assigned</li>"}</ul>
                </article>`).join("")}</div>` : empty("network","No groups announced yet");
        } else if (view === "teams") {
            const teams = await API.getTeams(id);
            content = teams.length ? `<div class="groups-grid">${teams.map(t => `<article class="card entity">
                ${avatar(t)}<span><strong>${esc(t.name)}</strong><small>${esc(t.sport)}</small></span></article>`).join("")}</div>` :
                empty("users-round","No teams enrolled yet");
        } else if (view === "matches") {
            const fixtures = schedule(await API.getMatches(id));
            content = `<section class="card public-fixtures">${fixtures.map(m=>fixture(m)).join("") ||
                empty("calendar-days","No fixtures scheduled")}</section>`;
        } else {
            const [results,teams] = await Promise.all([API.getResults(id),API.getTeams(id)]);
            results.sort(latestFirst);
            content = `<div class="results-layout">
                <section class="card"><div class="card-head"><h2>Match results</h2></div>
                ${results.map(m=>score(m)).join("") || empty("medal","No results posted yet","","?tournament="+id+"&view=matches","See fixtures")}</section>
                <section class="card standings"><div class="card-head"><h2>Standings</h2>${icon("list-ordered")}</div>
                ${results.length ? standingsTable(teams,results) : empty("medal","Waiting for the first result")}</section>
            </div>`;
        }
        $("eventTitle").textContent = selected.name;
        document.title = selected.name + " · " + views[view] + " · SportsHub";
        $("eventMeta").innerHTML = `${status(selected.status)} ${esc(selected.sport)} · ${esc(formats[selected.format])}`;
        tournamentPicker(id);
        $("sections").innerHTML = Object.entries(views).map(([key,label]) =>
            `<a href="${url(id,key)}" ${view===key?'aria-current="page"':''}>${label}</a>`).join("");
        $("details").innerHTML = content;
    }

    // Match rows arrive after the browser has tried to resolve the URL fragment.
    let highlighted = "";
    function highlightMatch() {
        if (highlighted) $(highlighted)?.removeAttribute("aria-current");
        const id = location.hash.slice(1);
        const match = /^match-\d+$/.test(id) && $(id);
        if (match) {
            match.setAttribute("aria-current","location");
            if (highlighted !== id) match.scrollIntoView({block:"center"});
        }
        highlighted = match ? id : "";
    }
    function showFailure(target, message, id) {
        target.innerHTML = empty("circle-alert",message) + `<button class="link" id="${id}">Try again</button>`;
        $(id).onclick = () => {
            $(id).disabled = true;
            $(id).textContent = "Loading…";
            refresh();
        };
    }
    async function refresh() {
        if (busy) return;
        busy = true;
        try {
            // Tournament navigation remains usable if the separate match feed is down.
            const [events,feed] = await Promise.allSettled([
                API.getTournaments(), home || combined ? API.getMatchFeed() : []
            ]);
            if (events.status === "rejected") throw events.reason;
            tournaments = events.value.sort((a,b) => rank[a.status] - rank[b.status] || b.id - a.id);
            eventNames = new Map(tournaments.map(t => [t.id,t.name]));
            if (home) {
                eventList();
                if (feed.status === "fulfilled") highlights(feed.value);
                else {
                    showFailure($("latest"),"Results are unavailable","retryResults");
                    showFailure($("schedule"),"Fixtures are unavailable","retryFixtures");
                }
            } else if (view === "directory") {
                eventList();
                $("directory").hidden = false;
            } else {
                if (feed.status === "rejected") throw feed.reason;
                if (combined) allTournaments(feed.value);
                else await details();
                $("competition").hidden = false;
            }
            $("publicError").hidden = true;
        } catch (error) {
            if (home) {
                showFailure($("featured"),"Tournaments are unavailable","retryFeatured");
                $("latest").innerHTML = $("schedule").innerHTML = empty("calendar-days","Match updates unavailable");
            } else {
                $("publicError").hidden = false;
                showFailure($("publicError"),error.message,"retryPublic");
            }
        } finally {
            $("loading").hidden = true;
            highlightMatch();
            busy = false;
        }
    }
    if (home) {
        document.body.classList.add("home");
        $("landing").hidden = false;
        $("loading").hidden = true;
        $("resultsTab").onclick = () => showFeed(true);
        $("fixturesTab").onclick = () => showFeed(false);
    } else if (view === "directory") {
        document.title = "Tournaments · SportsHub";
        $("lookup").value = params.get("q") || "";
        if (Object.hasOwn(rank,params.get("status"))) $("status").value = params.get("status");
        $("lookup").oninput = $("status").onchange = filterDirectory;
        $("resetFilters").onclick = () => {
            $("lookup").value = $("status").value = "";
            filterDirectory();
            $("lookup").focus();
        };
    } else {
        $("tournament").onchange = () => {
            const id = $("tournament").value;
            location.href = id ? url(id, view) : "?view=" + view;
        };
    }
    API.session().then(({user}) => {
        if (!user) return;
        $("account").querySelector("span").textContent = $("footerAccount").textContent = "Dashboard";
        $("account").href = $("footerAccount").href = $("requestAccess").href = "dashboard.html";
        $("organizerTitle").textContent = "Organizer workspace";
        $("accessNote").textContent = "Manage teams, update fixtures and record scores for your tournaments.";
        $("requestAccess").querySelector("span").textContent = "Open dashboard";
        $("organizeLink").href = "tournaments.html?new=1";
        $("organizeLink").textContent = "New tournament";
    }).catch(() => { /* Public scores do not depend on sign-in. */ });
    window.addEventListener("hashchange",highlightMatch);
    refresh();
    setInterval(() => {
        if (!document.hidden && !document.querySelector("select:focus, a:focus")) refresh();
    }, 30000);
    window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
})();
