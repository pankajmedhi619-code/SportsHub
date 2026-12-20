/* Shared shell and view helpers. All API text is escaped before insertion. */
const Hub = (() => {
    "use strict";
    const $ = id => document.getElementById(id);
    const page = document.body.dataset.page;
    const params = new URLSearchParams(location.search);
    const esc = value => String(value ?? "").replace(/[&<>"']/g, c => ({
        "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[c]);
    const icon = name => `<svg class="icon" aria-hidden="true"><use href="assets/icons.svg#${name}"/></svg>`;
    const pages = [
        ["dashboard", "Dashboard", "layout-dashboard"], ["tournaments", "Tournaments", "trophy"],
        ["teams", "Teams", "users-round"], ["groups", "Groups", "network"],
        ["matches", "Matches", "calendar-days"], ["results", "Results", "medal"]
    ];
    const sports = ["Football", "Cricket", "Basketball", "Volleyball", "Badminton"];
    const formats = { both: "Group + Knockout", round_robin: "Round robin", knockout: "Knockout" };
    const link = (page, id) => `${page}.html${id ? "?tournament=" + Number(id) : ""}`;
    const count = (n, noun) => `${n} ${noun}${n === 1 ? "" : "s"}`;
    const sportTile = sport => {
        const key = sport.toLowerCase();
        if (!sports.some(name => name.toLowerCase() === key)) return `<span class="court">${icon("trophy")}</span>`;
        return `<span class="court court-${key}" aria-hidden="true"><svg viewBox="0 0 92 64"><use href="assets/courts.svg#${key}"/></svg></span>`;
    };
    const avatar = team => {
        const letters = team.name.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0]).join("");
        return `<span aria-hidden="true" class="avatar">${esc(letters.toUpperCase())}</span>`;
    };
    const status = key => `<span class="status ${esc(key)}">${esc(key[0].toUpperCase() + key.slice(1))}</span>`;
    const action = (name, label, id, glyph = name) =>
        `<button type="button" class="icon-btn ${name}" data-${name}="${Number(id)}" aria-label="${esc(label)}" title="${esc(label)}">${icon(glyph)}</button>`;
    const empty = (glyph, title, message = "", url, label) =>
        `<div class="empty"><span class="tile">${icon(glyph)}</span><strong>${esc(title)}</strong>
            ${message ? `<p>${esc(message)}</p>` : ""}
            ${url ? `<a class="link" href="${esc(url)}">${esc(label)} ${icon("arrow-right")}</a>` : ""}</div>`;
    const noTournaments = () => empty("trophy", "No tournaments yet", "Create a tournament to get started.", "tournaments.html?new=1", "New tournament");
    const loading = '<div class="loading" role="status">Loading…</div>';
    function fill(target, html) {
        if (target.tagName === "TBODY") {
            const cols = target.closest("table").tHead.rows[0].cells.length;
            target.innerHTML = `<tr><td colspan="${cols}">${html}</td></tr>`;
        } else target.innerHTML = html;
    }
    function report(error, target) {
        if (target) fill(target, empty("circle-alert", "Unable to load data", error.message));
        const picker = $("tournamentSelect");
        if (picker?.disabled && picker.options[0]?.text === "Loading tournaments…") {
            picker.replaceChildren(new Option("Tournaments unavailable", ""));
        }
        if ($("standings") && !$("standings").children.length) {
            $("standings").innerHTML = empty("circle-alert", "Standings unavailable");
        }
        $("notice").hidden = false;
        $("notice").innerHTML = `${icon("circle-alert")}<span>${esc(error.message)}</span><button class="link" id="reload">Retry</button>`;
        $("reload").onclick = () => location.reload();
    }
    function init(fn, target) {
        Promise.resolve().then(fn).catch(error => report(error, target));
    }
    // A superseded filter request must never replace the latest selection.
    function loader(target, fetchData, render) {
        let version = 0;
        return async () => {
            const request = ++version;
            $("notice").hidden = true;
            if ($("pager")) $("pager").hidden = true;
            fill(target, loading);
            try {
                const data = await fetchData();
                if (request === version) render(data);
            } catch (error) {
                if (request === version) report(error, target);
            }
        };
    }
    function options(select, items, selected, placeholder) {
        select.replaceChildren();
        if (placeholder) select.add(new Option(placeholder, ""));
        for (const item of items) {
            select.add(typeof item === "string" ? new Option(item, item) : new Option(item.name, item.id));
        }
        if ([...select.options].some(o => o.value === String(selected))) select.value = selected;
        select.disabled = !select.options.length;
    }
    function sportOptions(select, current, placeholder = "Select sport") {
        options(select, [...new Set([...sports, current].filter(Boolean))], current, placeholder);
    }
    function tournamentOptions(select, list, id, placeholder) {
        options(select, list.map(t => ({id: t.id, name: `${t.name} (${t.sport})`})), id, placeholder);
        if (!list.length && !placeholder) select.add(new Option("No tournaments", ""));
    }
    function paginate(items, current, go, size = 10) {
        const pages = Math.ceil(items.length / size);
        const start = Math.max(0, Math.min(current, pages - 1)) * size;
        const pager = $("pager");
        pager.hidden = pages < 2;
        pager.innerHTML = `<span>Showing ${start + 1}–${Math.min(start + size, items.length)} of ${items.length}</span>
            <button class="icon-btn" aria-label="Previous page" ${!start ? "disabled" : ""}>${icon("chevron-left")}</button>
            <button class="icon-btn" aria-label="Next page" ${start + size >= items.length ? "disabled" : ""}>${icon("chevron-right")}</button>`;
        pager.querySelectorAll("button").forEach((button, i) => {
            button.onclick = () => { go(start / size + (i ? 1 : -1)); pager.closest("section").scrollIntoView({block:"nearest"}); };
        });
        return items.slice(start, start + size);
    }

    function preference(key, fallback = "") {
        try { return localStorage.getItem("sh-" + key) || fallback; }
        catch { return fallback; }
    }
    const parse = value => new Date(String(value).replace(" ", "T"));
    const date = (value, config = {day:"numeric", month:"short", year:"numeric"}) =>
        value && !isNaN(parse(value)) ? parse(value).toLocaleDateString("en-GB", config) : "Date TBD";
    const time = value => value ? parse(value).toLocaleTimeString("en-US", {
        hour:"numeric", minute:"2-digit", hour12:preference("time") !== "24"
    }) : "";
    function standingsTable(teams, results) {
        const stats = new Map(teams.map(t => [t.id,{...t,w:0,d:0,l:0}]));
        for (const r of results) {
            const first = stats.get(r.team1_id), second = stats.get(r.team2_id);
            if (!first || !second) continue;
            if (r.outcome === "draw") { first.d++; second.d++; }
            else if (r.outcome === "team1_win") { first.w++; second.l++; }
            else { second.w++; first.l++; }
        }
        const rows = [...stats.values()].sort((a,b) => b.w-a.w || b.d-a.d || a.name.localeCompare(b.name));
        return `<table><thead><tr><th>Team</th><th title="Played">P</th><th title="Won">W</th><th title="Drawn">D</th><th title="Lost">L</th></tr></thead>
            <tbody>${rows.map(t => `<tr><td><div class="entity">${avatar(t)}<strong>${esc(t.name)}</strong></div></td>
                <td>${t.w+t.d+t.l}</td><td>${t.w}</td><td>${t.d}</td><td>${t.l}</td></tr>`).join("")}</tbody></table>
            <p>Sorted by wins, then draws.</p>`;
    }

    const shared = { $, page, params, esc, icon, formats, link, count, sportTile, avatar, status,
        empty, loading, parse, date, time, standingsTable, paginate };
    if (!document.body.hasAttribute("data-workspace")) return shared;
    const user = Workspace.user;
    if (user.role === "admin") pages.push(["admin","Users & access","user-round-plus"]);
    const today = new Date();
    const name = preference("name", user.name);
    const initials = name === "SportsHub" ? "SH" : name.trim().split(/\s+/).map(s => s[0]).slice(0,2).join("").toUpperCase();
    document.body.insertAdjacentHTML("afterbegin", `
        <a class="skip" href="#main">Skip to content</a>
        <aside class="sidebar" id="sidebar" aria-label="Workspace">
            <div class="sidebar-panel">
                <div class="sidebar-header">
                    <a href="dashboard.html" class="brand"><img width="32" height="30" src="assets/brand.svg" alt="">SportsHub</a>
                    <button class="icon-btn" id="closeSidebar" aria-label="Close sidebar" title="Close sidebar" aria-controls="sidebar">${icon("panel-left")}${icon("x")}</button>
                </div>
                <span class="nav-label">${user.role === "admin" ? "Administrator" : "Organizer"}</span>
                <nav>${pages.map(([key, label, glyph]) => `<a href="${key}.html" ${key === page ? 'aria-current="page"' : ""}>${icon(glyph)}${label}</a>`).join("")}
                    <a class="portal-link" href="index.html">${icon("arrow-left")}Public site</a>
                    <button id="signOut">${icon("log-out")}Sign out</button>
                </nav>
            </div>
        </aside>
        <div id="shade" hidden></div>
        <header class="topbar">
            <button class="icon-btn" id="toggle" aria-label="Open sidebar" title="Open sidebar" aria-controls="sidebar">${icon("panel-left")}${icon("menu")}</button>
            <span class="rule"></span>
            <button class="find" id="find" aria-label="Search SportsHub">${icon("search")}<span>Search SportsHub…</span><kbd>${/Mac/.test(navigator.platform) ? "⌘ K" : "Ctrl K"}</kbd></button>
            <a class="mobile-brand" href="dashboard.html">SportsHub</a>
            <div class="today">${icon("calendar-days")}${today.toLocaleDateString("en-US",{weekday:"short",month:"short",day:"numeric",year:"numeric"})}</div>
            <span class="rule"></span>
            <button class="icon-btn" id="bell" aria-label="Recent activity" title="Recent activity">${icon("bell")}</button>
            <button class="profile" id="preferences" aria-label="Workspace preferences" title="Workspace preferences">${esc(initials)}</button>
        </header>
        <div class="toasts" id="toasts" role="status"></div>
    `);
    const narrow = matchMedia("(max-width: 900px)");
    let desktopOpen = preference("sidebar", "open") === "open";
    function setNav(open) {
        const mobile = narrow.matches;
        document.body.classList.toggle("collapsed", !mobile && !open);
        document.body.classList.toggle("drawer", mobile && open);
        $("sidebar").inert = !open;
        $("main").inert = mobile && open;
        document.querySelector(".topbar").inert = mobile && open;
        $("toggle").setAttribute("aria-expanded", String(open));
        $("shade").hidden = !(mobile && open);
    }
    function toggleNav(open) {
        if (!narrow.matches) {
            desktopOpen = open;
            try { localStorage.setItem("sh-sidebar", open ? "open" : "closed"); }
            catch { /* Storage can be disabled. Keep the current page usable. */ }
        }
        document.body.classList.add("nav-animated");
        setNav(open);
        $(open ? "closeSidebar" : "toggle").focus({preventScroll:true});
    }
    function syncNav() {
        document.body.classList.remove("nav-animated");
        setNav(!narrow.matches && desktopOpen);
    }
    syncNav();
    narrow.onchange = syncNav;
    $("toggle").onclick = () => toggleNav(true);
    $("closeSidebar").onclick = $("shade").onclick = () => toggleNav(false);
    document.addEventListener("keydown", event => {
        if (event.key === "Escape" && document.body.classList.contains("drawer")) $("shade").click();
        if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
            event.preventDefault();
            if (!document.querySelector("dialog[open]")) search();
        }
    });

    function toast(message, error = false) {
        const el = document.createElement("div");
        el.className = "toast" + (error ? " error" : "");
        el.innerHTML = `${icon(error ? "circle-alert" : "circle-check")}<span>${esc(message)}</span><button class="icon-btn" aria-label="Dismiss">${icon("x")}</button>`;
        $("toasts").replaceChildren(el);
        el.querySelector("button").onclick = () => el.remove();
        setTimeout(() => el.remove(), error ? 8000 : 4000);
    }
    function modal(title, content, className = "") {
        if (document.body.classList.contains("drawer")) $("shade").click();
        const dialog = document.createElement("dialog");
        dialog.className = className;
        dialog.setAttribute("aria-label", title);
        dialog.innerHTML = `<div class="modal-head"><h2>${esc(title)}</h2><button class="icon-btn" data-close aria-label="Close">${icon("x")}</button></div>${content}`;
        document.body.append(dialog);
        dialog.onclose = () => dialog.remove();
        dialog.onclick = e => {
            if (dialog.getAttribute("aria-busy") === "true") return;
            if (e.target.closest("[data-close]")) dialog.close();
            if (e.target === dialog) {
                const box = dialog.getBoundingClientRect();
                if (e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom) dialog.close();
            }
        };
        dialog.oncancel = e => { if (dialog.getAttribute("aria-busy") === "true") e.preventDefault(); };
        dialog.showModal();
        return dialog;
    }
    function form({title, id, fields, submit, save, danger = false, messageId = "message"}) {
        const dialog = modal(title, `<form id="${id}">
            <div class="fields">${fields}<p id="${messageId}" class="form-error" role="alert"></p></div>
            <div class="form-foot"><button type="button" class="btn" data-close>Cancel</button>
                <button type="submit" class="btn ${danger ? "danger" : "primary"}">${esc(submit)}</button></div>
            </form>`);
        const form = dialog.querySelector("form");
        const button = form.querySelector('[type="submit"]');
        form.onsubmit = async event => {
            event.preventDefault();
            if (button.disabled) return;
            dialog.setAttribute("aria-busy", "true");
            button.disabled = true;
            button.textContent = "Saving…";
            try {
                const message = await save(form);
                dialog.close();
                if (message) toast(message);
            } catch (error) {
                form.querySelector(".form-error").textContent = error.message;
            } finally {
                button.disabled = false;
                button.textContent = submit;
                dialog.setAttribute("aria-busy", "false");
            }
        };
        return dialog;
    }
    function confirm(title, message, submit, save, danger = true) {
        return form({title, id:"confirmForm", fields:`<p>${esc(message)}</p>`, submit, save, danger});
    }

    function recent(teams, tournaments, matches) {
        const results = matches.filter(m => m.outcome);
        return [
            ...results.map(r => ({stamp:r.recorded_at, icon:"medal", label:`${r.team1_name} ${r.team1_score}–${r.team2_score} ${r.team2_name}`, verb:"Result recorded", url:link("results", r.tournament_id)})),
            ...teams.slice().reverse().map(t => ({stamp:t.created_at, icon:"users-round", label:t.name, verb:"Team registered", url:`teams.html?q=${encodeURIComponent(t.name)}`})),
            ...tournaments.map(t => ({stamp:t.created_at, icon:"trophy", label:t.name, verb:"Tournament created", url:`tournaments.html?id=${Number(t.id)}`}))
        ].filter(e => e.stamp).sort((a,b) => b.stamp.localeCompare(a.stamp));
    }
    function timeline(events) {
        if (!events.length) return empty("history", "No activity yet", "New registrations and results will appear here.");
        return events.map(e => `<a class="event" href="${esc(e.url)}">
            <span class="tile ${e.icon}">${icon(e.icon)}</span>
            <span><strong>${esc(e.label)}</strong><small>${e.verb} · ${date(e.stamp) === today.toLocaleDateString("en-GB",{day:"numeric",month:"short",year:"numeric"}) ? time(e.stamp) : date(e.stamp)}</small></span>
        </a>`).join("");
    }
    async function activity() {
        const dialog = modal("Recent activity", `<div class="modal-content">${loading}</div>`);
        const target = dialog.lastElementChild;
        try {
            const events = recent(...await Promise.all([API.getTeams(), API.getTournaments(), API.getMatchFeed()]));
            target.innerHTML = timeline(events.slice(0, 50));
        } catch (error) { target.textContent = error.message; }
    }
    $("signOut").onclick = async () => {
        $("signOut").disabled = true;
        try {
            await API.auth("logout");
            try { localStorage.setItem("sh-auth-change", String(Date.now())); } catch {}
            location.replace("index.html");
        } catch (error) {
            if (document.body.classList.contains("drawer")) toggleNav(false);
            toast(error.message, true);
            $("signOut").disabled = false;
        }
    };
    $("bell").onclick = activity;
    $("find").onclick = search;
    $("preferences").onclick = () => {
        const prefs = form({title:"Workspace preferences", id:"settingsForm", fields:`
            <div><strong>${esc(user.name)}</strong><small>${esc(user.email)} · ${esc(user.role)}</small></div>
            <label>Workspace name<input id="workspace" maxlength="50" value="${esc(name)}" required autofocus></label>
            <label>Time format<select id="clock"><option value="12">12-hour</option><option value="24">24-hour</option></select></label>
            <p>These preferences apply to this browser.</p>`, submit:"Save preferences", save: () => {
                if (!$("workspace").value.trim()) throw Error("Enter a workspace name.");
                localStorage.setItem("sh-name", $("workspace").value.trim());
                localStorage.setItem("sh-time", $("clock").value);
                location.reload();
            }});
        prefs.querySelector("#clock").value = preference("time","12");
    };
    async function search() {
        const dialog = modal("Search SportsHub", `<div class="modal-content"><label class="search">${icon("search")}
            <input type="search" aria-label="Search pages, teams and tournaments" placeholder="Search pages, teams and tournaments…" autofocus></label>
            <div class="search-list"></div></div>`);
        const input = dialog.querySelector("input");
        const target = dialog.querySelector(".search-list");
        const items = pages.map(([key,label,i]) => [key+".html", label, i, "Page"]);
        const render = () => {
            const term = input.value.trim().toLowerCase();
            const hits = items.filter(([,label]) => label.toLowerCase().includes(term)).slice(0,20);
            target.innerHTML = hits.map(([url,label,i,type]) => `<a href="${esc(url)}">${icon(i)}<strong>${esc(label)}</strong><small>${type}</small></a>`).join("") || empty("search", "No matches found");
        };
        input.oninput = render;
        input.onkeydown = e => { if (e.key === "Enter") target.querySelector("a")?.click(); };
        render();
        try {
            const [teams,tournaments] = await Promise.all([API.getTeams(), API.getTournaments()]);
            for (const t of tournaments) items.push(["tournaments.html?id="+Number(t.id), t.name, "trophy", "Tournament"]);
            for (const t of teams) items.push(["teams.html?q="+encodeURIComponent(t.name), t.name, "users-round", "Team"]);
            render();
        } catch (error) { target.insertAdjacentHTML("afterend", `<p class="form-error">${esc(error.message)}</p>`); }
    }
    return { ...shared, action, noTournaments, fill, report, init, loader, options, sportOptions,
        tournamentOptions, toast, modal, form, confirm, recent, timeline, activity };
})();
