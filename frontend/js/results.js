(() => {
    "use strict";
    const { $, esc, icon, link, params, avatar, empty, noTournaments, init, loader, tournamentOptions,
        paginate, date, time, form } = Hub;
    const tournament = $("tournamentSelect");
    let pending = [], completed = [], players = [], showCompleted = true, current = 0;

    function standings() {
        if (!completed.length) {
            $("standings").innerHTML = empty("medal","No scores yet","Record a result to see team records.");
            return;
        }
        $("standings").innerHTML = Hub.standingsTable(players,completed);
    }
    function render(index = 0) {
        current = index;
        $("showResults").setAttribute("aria-pressed", showCompleted);
        $("showScores").setAttribute("aria-pressed", !showCompleted);
        $("completedCount").textContent = completed.length;
        $("pendingCount").textContent = pending.length;
        $("scoreList").hidden = showCompleted;
        $("resultList").hidden = !showCompleted;
        const target = showCompleted ? $("resultList") : $("scoreList");
        const rows = paginate(showCompleted ? completed : pending, index, render, 6);
        target.innerHTML = rows.map(m => {
            const draw = m.outcome === "draw";
            const winner = m.outcome === "team1_win" ? m.team1_name : m.team2_name;
            const meta = [m.group_name, date(m.match_date), time(m.match_date), m.venue].filter(Boolean);
            return `<article class="score-row">
                <small>${esc(meta.join(" · "))}</small>
                <div class="versus">
                    <strong>${esc(m.team1_name)}</strong>
                    ${showCompleted ? `<b>${m.team1_score} <span>–</span> ${m.team2_score}</b>` : '<span class="vs">vs</span>'}
                    <strong>${esc(m.team2_name)}</strong>
                </div>
                <div class="score-foot">
                    ${showCompleted ? `<span class="outcome ${draw ? "draw" : ""}">${draw ? "Draw" : icon("trophy") + esc(winner) + " won"}</span>` : Hub.status(m.status)}
                    <button class="link" data-id="${m.id}">${icon("pencil")}${showCompleted ? "Edit score" : "Record score"}</button>
                </div></article>`;
        }).join("") || (showCompleted ? empty("medal","No completed matches","Select Awaiting scores to record a result.") :
            empty("calendar-days","No matches awaiting scores","Schedule a fixture to record a new result.", link("matches", tournament.value),"Manage matches"));
    }
    function edit(m) {
        form({title:m.outcome ? "Edit score" : "Record score", id:"resultForm",
            fields:`<p>${esc([date(m.match_date),time(m.match_date),m.venue].filter(Boolean).join(" · "))}</p>
                ${[1,2].map(i => `<label class="score-input">${esc(m["team"+i+"_name"])}
                    <input id="score${i}" type="number" aria-label="${esc(m["team"+i+"_name"])} score" min="0" max="2147483647" inputmode="numeric" value="${esc(m["team"+i+"_score"])}" ${i===1?"autofocus":""} required></label>`).join("")}
                <p>Saving the result marks this match as completed.</p>`,
            submit:m.outcome ? "Update score" : "Save score",
            save:async () => {
                await API.saveResult(m.id,Number($("score1").value),Number($("score2").value));
                showCompleted = true;
                current = 0;
                await reload();
                return "Score saved.";
            }
        });
    }
    const reload = loader($("resultList"), () => {
        $("scoreList").hidden = true;
        $("resultList").hidden = false;
        $("standings").innerHTML = Hub.loading;
        $("showResults").disabled = $("showScores").disabled = true;
        const id = tournament.value;
        return Promise.all([API.getMatches(id),API.getResults(id),API.getTeams(id)]).catch(error => {
            if (tournament.value === id) $("standings").innerHTML = empty("circle-alert","Standings unavailable");
            throw error;
        });
    }, ([matches,results,teams]) => {
        players = teams;
        const scores = new Map(results.map(r => [r.match_id,r]));
        pending = matches.filter(m => !scores.has(m.id));
        completed = matches.filter(m => scores.has(m.id)).map(m => ({...m,...scores.get(m.id)}))
            .sort((a,b) => b.recorded_at.localeCompare(a.recorded_at) || b.id-a.id);
        showCompleted = !!completed.length;
        $("showResults").disabled = $("showScores").disabled = false;
        render(current);
        standings();
    });
    init(async () => {
        const tournaments = await API.getTournaments();
        const all = !params.has("tournament") && tournaments.length ? await API.getAllMatches() : [];
        const record = params.has("record");
        const preferred = all.find(m => record ? !m.outcome : m.outcome);
        tournamentOptions(tournament,tournaments,params.get("tournament") || preferred?.tournament_id || all[0]?.tournament_id);
        if (!tournaments.length) {
            $("resultList").innerHTML = noTournaments();
            $("standings").innerHTML = empty("medal","No scores yet");
            $("showResults").disabled = $("showScores").disabled = true;
            return;
        }
        tournament.onchange = () => { current = 0; reload(); };
        $("showResults").onclick = () => { showCompleted = true; render(); };
        $("showScores").onclick = () => { showCompleted = false; render(); };
        $("scoreList").onclick = $("resultList").onclick = event => {
            const button = event.target.closest("button");
            if (button) edit([...completed,...pending].find(m => m.id == button.dataset.id));
        };
        await reload();
        if (record && !$("showScores").disabled) {
            showCompleted = false;
            render();
            history.replaceState(null,"",link("results",tournament.value));
        }
        const match = [...completed,...pending].find(m => m.id == params.get("match"));
        if (match) {
            history.replaceState(null,"",link("results",tournament.value));
            showCompleted = !!match.outcome;
            render();
            edit(match);
        }
    },$("resultList"));
})();

(() => {
    const { $, esc, date, time, modal, empty } = Hub;
    $("scoreHistory").onclick = () => {
        const dialog = modal("Score history", `<div class="modal-content">
            <p>Recent score changes across your tournaments</p>
            <div class="history-list"></div>
            <button class="link">Load earlier changes</button>
        </div>`);
        const list = dialog.querySelector(".history-list");
        const more = dialog.querySelector(".link");
        let before;
        more.onclick = async () => {
            more.disabled = true;
            more.textContent = "Loading…";
            try {
                const data = await API.scoreHistory(before);
                if (!data.items.length && !before) list.innerHTML = empty("history","No changes recorded yet");
                for (const row of data.items) {
                    const previous = row.previous_team1_score === null ? "First score" :
                        `${row.previous_team1_score}–${row.previous_team2_score}`;
                    list.insertAdjacentHTML("beforeend", `<article>
                        <small>${esc(row.tournament_name)} · Match #${row.match_id}</small>
                        <strong>${esc(row.team1_name)} vs ${esc(row.team2_name)}</strong>
                        <div>${previous} → <strong>${row.team1_score}–${row.team2_score}</strong></div>
                        <small>${esc(row.changed_by)} · ${date(row.changed_at)} · ${time(row.changed_at)}</small>
                    </article>`);
                    before = row.id;
                }
                more.hidden = !data.more;
                more.textContent = "Load earlier changes";
            } catch (error) {
                more.textContent = "Could not load history. Retry";
            } finally { more.disabled = false; }
        };
        more.click();
    };
})();
