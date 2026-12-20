(() => {
    "use strict";
    const { $, esc, icon, status, empty, fill, loader, paginate, form, confirm, options, count } = Hub;
    const list = $("accounts");
    let users = [], assignments = [], tournaments = [], current = 0;
    function assigned(user) {
        return new Set(assignments.filter(a => a.user_id === user.id).map(a => a.tournament_id));
    }
    function render(index = 0) {
        current = index;
        const state = $("filterStatus").value, term = $("search").value.toLowerCase().trim();
        const hits = users.filter(u => (!state || state === u.status) && (u.name+" "+u.email).toLowerCase().includes(term));
        const rows = paginate(hits, index, render);
        if (!rows.length) {
            fill(list, empty("search","No matching accounts"));
            return;
        }
        list.innerHTML = rows.map(user => {
            const admin = user.role === "admin";
            const active = user.status === "active";
            const number = assigned(user).size;
            const access = number ? `<button class="link" data-action="revoke">Revoke</button>` : "";
            const add = active && number < tournaments.length ? `<button class="link" data-action="assign">Assign</button>` : "";
            const state = active ? "Suspend" : user.status === "pending" ? "Approve" : "Restore";
            return `<tr data-user="${user.id}">
                <td><strong>${esc(user.name)}</strong><small>${esc(user.email)}</small></td>
                <td>${status(user.status)}</td>
                <td>${admin ? "All tournaments" : count(number, "tournament")}</td>
                <td><div class="actions">${admin ? '<span class="badge">Administrator</span>' :
                    `${add}${access}<button class="btn ${active ? "plain" : "primary"}" data-action="${active ? "suspend" : "activate"}">${state}</button>`}
                </div></td>
            </tr>`;
        }).join("");
    }
    const reload = loader(list, () => Promise.all([API.getAccess(),API.getTournaments()]), ([data,events]) => {
        users = data.users;
        assignments = data.assignments;
        tournaments = events;
        render(current);
    });
    list.onclick = event => {
        const button = event.target.closest("[data-action]");
        if (!button) return;
        const user = users.find(u => u.id == button.closest("tr").dataset.user);
        const action = button.dataset.action;
        const grant = action === "assign";
        const change = async tournament => {
            await API.changeAccess(action,user.id,tournament);
            await reload();
            return "Access updated.";
        };
        if (grant || action === "revoke") {
            const ids = assigned(user);
            form({title:grant ? "Assign tournament" : "Revoke access", id:"assignmentForm",
                fields:`<div class="entity">${icon("users-round")}<span><strong>${esc(user.name)}</strong><small>${esc(user.email)}</small></span></div>
                    <label>Tournament<select id="assignment" required autofocus></select></label>
                    <p>${grant ? "This organizer will be able to manage the tournament, including results and deletion." : "The organizer will lose management access. Tournament records will stay in place."}</p>`,
                submit:grant ? "Assign tournament" : "Revoke access", danger:!grant,
                save:() => change(Number($("assignment").value))
            });
            options($("assignment"),tournaments.filter(t => ids.has(t.id) !== grant),"","Choose tournament");
        } else {
            const suspend = action === "suspend";
            confirm(button.textContent + " organizer?",
                suspend ? `${user.name} will lose access to the workspace and all active sessions.` :
                    `Allow ${user.name} (${user.email}) to sign in and manage tournaments? Confirm their identity before approving.`,
                button.textContent, () => change(), suspend);
        }
    };
    $("search").oninput = $("filterStatus").onchange = () => render();
    reload();
})();
