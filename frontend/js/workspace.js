// Private pages load their controls after the session check. PHP independently
// checks every workspace request and every write, including direct API calls.
const Workspace = { user: null };
(async () => {
    const page = document.body.dataset.page;
    const scripts = {
        dashboard: ["tournaments", "dashboard"], teams: ["teams"], tournaments: ["tournaments"],
        groups: ["dsu", "groups", "group-page"], matches: ["matches"], results: ["results"], admin: ["admin"]
    };
    try {
        const {user} = await API.session();
        if (!user) {
            if (["matches","results","teams","groups"].includes(page)) {
                const id = Number(new URLSearchParams(location.search).get("tournament"));
                location.replace("index.html?view=" + page + (id ? "&tournament=" + id : ""));
            } else location.replace("login.html");
            return;
        }
        if (page === "admin" && user.role !== "admin") {
            location.replace("dashboard.html");
            return;
        }
        Workspace.user = user;
        for (const file of ["ui", ...scripts[page]]) {
            await new Promise((resolve, reject) => {
                const script = document.createElement("script");
                script.src = "js/" + file + ".js";
                script.onload = resolve;
                script.onerror = () => reject(Error("Could not load the workspace. Try refreshing."));
                document.head.append(script);
            });
        }
        document.body.hidden = false;
        window.addEventListener("pageshow", event => {
            if (event.persisted) location.reload();
        });
        window.addEventListener("storage", event => {
            if (event.key === "sh-auth-change") location.reload();
        });
    } catch (error) {
        document.body.replaceChildren();
        const message = document.createElement("p");
        message.className = "empty";
        message.textContent = error.message;
        const home = document.createElement("a");
        home.className = "link";
        home.href = "index.html";
        home.textContent = "Back to tournaments";
        message.append(home);
        document.body.append(message);
        document.body.hidden = false;
    }
})();
