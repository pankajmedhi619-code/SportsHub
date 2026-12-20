const Tournaments = (() => {
    "use strict";
    const { $, page, params, esc, icon, formats, link, sportTile, status, action, empty, noTournaments,
        fill, loader, sportOptions, options, paginate, date, modal, form, confirm } = Hub;
    const dashboard = page === "dashboard";
    const list = $("tournamentList");
    let tournaments = [];
    let reload;
    let current = 0;

    function render(items, index = 0) {
        current = index;
        const rows = dashboard ? items.slice(0, 3) : paginate(items, index, filter);
        if (!rows.length) {
            fill(list, tournaments.length ? empty("search", "No matching tournaments", "Try another name or filter.") : noTournaments());
            return;
        }
        list.innerHTML = rows.map(t => `<tr>
            <td><button class="entity" data-details="${t.id}">${sportTile(t.sport)}
                <span><strong>${esc(t.name)}</strong><small>${esc(t.sport)}</small></span></button></td>
            <td data-label="Format">${esc(formats[t.format])}</td>
            <td>${status(t.status)}</td>
            ${dashboard ? `<td>${action("details", "View " + t.name, t.id, "chevron-right")}</td>` : `
            <td data-label="Created">${date(t.created_at)}</td>
            <td><div class="actions">${action("pencil", "Edit " + t.name, t.id)}${action("trash-2", "Delete " + t.name, t.id)}</div></td>`}
        </tr>`).join("");
    }
    function filter(index = 0) {
        const q = $("search").value.trim().toLowerCase();
        render(tournaments.filter(t => t.name.toLowerCase().includes(q) &&
            (!$("filterStatus").value || t.status === $("filterStatus").value) &&
            (!$("filterSport").value || t.sport === $("filterSport").value)), index);
    }
    function edit(t) {
        form({
            title: t ? "Edit tournament" : "New tournament", id: "tournamentForm", messageId:"tournamentMessage",
            fields: `<label>Tournament name<input id="tournamentName" value="${esc(t?.name)}" maxlength="100" placeholder="Enter tournament name" autofocus required></label>
                <label>Sport<select id="tournamentSport" required></select></label>
                <label>Format<select id="tournamentFormat"></select></label>
                <label>Status<select id="tournamentStatus">
                    <option value="upcoming">Upcoming</option><option value="ongoing">Ongoing</option><option value="completed">Completed</option>
                </select></label>`,
            submit: t ? "Save changes" : "Create tournament",
            save: async () => {
                const data = {name:$("tournamentName").value.trim(), sport:$("tournamentSport").value,
                    format:$("tournamentFormat").value, status:$("tournamentStatus").value};
                if (!data.name) throw Error("Enter a tournament name.");
                if (tournaments.some(other => other.id !== t?.id && other.name.toLowerCase() === data.name.toLowerCase())) {
                    throw Error("A tournament with this name already exists.");
                }
                if (t) await API.updateTournament(t.id, data);
                else await API.createTournament(data);
                if (!dashboard && !t) {
                    $("filterSport").value = $("filterStatus").value = $("search").value = "";
                    current = 0;
                }
                await reload();
                return t ? "Tournament updated." : "Tournament created.";
            }
        });
        sportOptions($("tournamentSport"), t?.sport);
        options($("tournamentFormat"), Object.entries(formats).map(([id,name]) => ({id,name})), t?.format);
        $("tournamentStatus").value = t?.status || "upcoming";
    }
    function details(t) {
        const dialog = modal(t.name, `<div class="modal-content">
            <div class="summary">${sportTile(t.sport)}<div><strong>${esc(t.sport)}</strong><small>${esc(formats[t.format])}</small></div>${status(t.status)}</div>
            <div class="detail-links">${[["teams","Teams","users-round"],["groups","Groups","network"],["matches","Matches","calendar-days"],["results","Results","medal"]].map(([key,label,glyph]) =>
                `<a href="${link(key,t.id)}">${icon(glyph)}${label}${icon("chevron-right")}</a>`).join("")}</div>
            </div><div class="form-foot"><button class="btn" id="editTournament">${icon("pencil")}Edit tournament</button></div>`);
        $("editTournament").onclick = () => { dialog.close(); edit(t); };
    }
    list.onclick = event => {
        const button = event.target.closest("button");
        if (!button) return;
        const t = tournaments.find(item => Number(item.id) === Number(Object.values(button.dataset)[0]));
        if (button.hasAttribute("data-details")) details(t);
        if (button.hasAttribute("data-pencil")) edit(t);
        if (button.hasAttribute("data-trash-2")) confirm("Delete tournament?",
            `Deleting “${t.name}” permanently removes its groups, fixtures and results. Registered teams will be kept.`,
            "Delete tournament", async () => { await API.deleteTournament(t.id); await reload(); return "Tournament deleted."; });
    };
    $("newTournament").onclick = () => edit();
    if (!dashboard) {
        reload = loader(list, () => API.getTournaments(), data => {
            tournaments = data;
            options($("filterSport"), [...new Set(data.map(t => t.sport))], $("filterSport").value, "All sports");
            filter(current);
        });
        $("filterSport").onchange = $("filterStatus").onchange = $("search").oninput = () => filter();
        reload().then(() => {
            const selected = tournaments.find(t => t.id == params.get("id"));
            if (selected) details(selected);
            else if (params.has("new")) edit();
            if (params.has("id") || params.has("new")) history.replaceState(null,"",location.pathname);
        });
    }
    return { overview(data, refresh) { tournaments = data; reload = refresh; render(data); } };
})();
