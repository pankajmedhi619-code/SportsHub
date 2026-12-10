(function () {
    "use strict";

    const form = document.getElementById("teamForm");
    const tournamentSelect = document.getElementById("tournamentSelect");
    const filterTournament = document.getElementById("filterTournament");
    const sportSelect = document.getElementById("sport");
    const list = document.getElementById("teamList");
    const message = document.getElementById("message");

    let tournaments = [];
    let teams = [];

    function showMessage(text, isError = false) {
        message.textContent = text;
        message.style.color = isError ? "#b42318" : "#167544";
    }

    async function loadTournaments() {
        try {
            tournaments = (await API.getTournaments()) || [];

            tournamentSelect.replaceChildren(
                new Option("None (Register Team Only)", "")
            );
            filterTournament.replaceChildren(
                new Option("All Registered Teams", "")
            );

            tournaments.forEach((tournament) => {
                const label = `${tournament.name} (${tournament.sport})`;
                tournamentSelect.add(new Option(label, tournament.id));
                filterTournament.add(new Option(label, tournament.id));
            });

            // Default to enrolling into the first tournament so teams can be grouped immediately
            if (tournaments.length > 0) {
                tournamentSelect.value = String(tournaments[0].id);
                if (!sportSelect.value && tournaments[0].sport) {
                    sportSelect.value = tournaments[0].sport;
                }
            }
        } catch (error) {
            showMessage(error.message, true);
        }
    }

    async function loadTeams() {
        try {
            const filterId = filterTournament.value || null;
            teams = (await API.getTeams(filterId)) || [];
            renderTeams();
        } catch (error) {
            list.replaceChildren();
            const row = list.insertRow();
            const cell = row.insertCell();
            cell.colSpan = 4;
            cell.textContent = error.message;
        }
    }

    function renderTeams() {
        list.replaceChildren();

        if (teams.length === 0) {
            const row = list.insertRow();
            const cell = row.insertCell();
            cell.colSpan = 4;
            cell.textContent = "No teams registered yet.";
            return;
        }

        teams.forEach((team, index) => {
            const row = list.insertRow();

            [index + 1, team.name, team.sport].forEach((value) => {
                row.insertCell().textContent = value;
            });

            const actionCell = row.insertCell();
            const deleteButton = document.createElement("button");
            deleteButton.type = "button";
            deleteButton.textContent = "Delete";

            deleteButton.addEventListener("click", async () => {
                if (!confirm(`Delete team "${team.name}"?`)) {
                    return;
                }

                try {
                    await API.deleteTeam(team.id);
                    showMessage("Team deleted.");
                    await loadTeams();
                } catch (error) {
                    showMessage(error.message, true);
                }
            });

            actionCell.appendChild(deleteButton);
        });
    }

    tournamentSelect.addEventListener("change", () => {
        const selected = tournaments.find(
            (t) => String(t.id) === tournamentSelect.value
        );
        if (selected && selected.sport) {
            sportSelect.value = selected.sport;
        }
    });

    filterTournament.addEventListener("change", loadTeams);

    form.addEventListener("submit", async (event) => {
        event.preventDefault();

        const name = document.getElementById("teamName").value.trim();
        const sport = sportSelect.value;
        const tournamentId = tournamentSelect.value;

        if (!name || !sport) {
            showMessage("Please complete team name and sport.", true);
            return;
        }

        try {
            await API.createTeam({
                name,
                sport,
                ...(tournamentId ? { tournament_id: Number(tournamentId) } : {})
            });

            document.getElementById("teamName").value = "";
            showMessage("Team registered successfully!");
            await loadTeams();
        } catch (error) {
            showMessage(error.message, true);
        }
    });

    async function init() {
        await loadTournaments();
        await loadTeams();
    }

    init();
})();
