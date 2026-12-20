(() => {
    "use strict";
    const $ = id => document.getElementById(id);
    const params = new URLSearchParams(location.search);
    const register = params.has("register");
    const form = $("credentials");
    const submit = form.querySelector("button");
    const feedback = $("feedback");
    if (register) {
        $("formTitle").textContent = document.title = "Request organizer access";
        $("intro").textContent = "An administrator will review your request before you can sign in.";
        $("nameField").hidden = $("hint").hidden = false;
        form.elements.name.required = true;
        form.elements.password.autocomplete = "new-password";
        form.elements.password.minLength = 12;
        submit.textContent = "Request access";
        $("switch").textContent = "Already registered? Sign in";
        $("switch").href = "login.html";
    } else if (params.has("expired")) {
        feedback.textContent = "Your session expired. Please sign in again.";
    } else if (params.has("requested")) {
        feedback.textContent = "New requests require administrator approval. Sign in once you have been approved.";
    }
    async function start() {
        try {
            const session = await API.session();
            if (session.user) location.replace("dashboard.html");
            else submit.disabled = false;
        } catch (error) {
            feedback.textContent = error.message;
        }
    }
    form.onsubmit = async event => {
        event.preventDefault();
        if (submit.disabled) return;
        const label = submit.textContent;
        submit.disabled = true;
        submit.textContent = register ? "Requesting access…" : "Signing in…";
        feedback.textContent = "";
        try {
            const fields = Object.fromEntries(new FormData(form));
            await API.auth(register ? "register" : "login", fields);
            form.reset();
            if (!register) {
                try { localStorage.setItem("sh-auth-change", String(Date.now())); } catch {}
            }
            location.replace(register ? "login.html?requested=1" : "dashboard.html");
        } catch (error) {
            feedback.className = "form-error";
            feedback.textContent = error.message;
            submit.textContent = label;
            submit.disabled = false;
        }
    };
    start();
})();
