"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const $ = id => document.getElementById(id);

    // Check if already logged in and redirect according to role
    fetch("/api/auth/me", { credentials: "same-origin" })
        .then(r => r.ok ? r.json() : null)
        .then(data => {
            if (data && data.user) {
                if (data.user.role === "admin") {
                    window.location.href = "/admin.html";
                } else {
                    window.location.href = "/dashboard.html";
                }
            }
        })
        .catch(() => {});

    // ─── Toggle login / register views ─────────────

    $("showRegister").addEventListener("click", e => {
        e.preventDefault();
        $("loginView").classList.add("hidden");
        $("registerView").classList.remove("hidden");
        $("authError").classList.add("hidden");
        $("regName").focus();
    });

    $("showLogin").addEventListener("click", e => {
        e.preventDefault();
        $("registerView").classList.add("hidden");
        $("loginView").classList.remove("hidden");
        $("authError").classList.add("hidden");
        $("loginEmail").focus();
    });

    // ─── Password visibility toggle ────────────────

    document.querySelectorAll(".password-toggle").forEach(btn => {
        btn.addEventListener("click", () => {
            const input = $(btn.dataset.target);
            const isPassword = input.type === "password";
            input.type = isPassword ? "text" : "password";

            const eyeOpen = btn.querySelector(".eye-open");
            const eyeClosed = btn.querySelector(".eye-closed");
            if (eyeOpen && eyeClosed) {
                eyeOpen.style.display = isPassword ? "none" : "block";
                eyeClosed.style.display = isPassword ? "block" : "none";
            }
        });
    });

    // ─── Show error message ────────────────────────

    function showError(message) {
        const el = $("authError");
        el.textContent = message;
        el.classList.remove("hidden");
        setTimeout(() => el.classList.add("hidden"), 6000);
    }

    function setLoading(btn, loading) {
        const text = btn.querySelector(".btn-text");
        const loader = btn.querySelector(".btn-loading");
        if (loading) {
            text.classList.add("hidden");
            loader.classList.remove("hidden");
            btn.disabled = true;
        } else {
            text.classList.remove("hidden");
            loader.classList.add("hidden");
            btn.disabled = false;
        }
    }

    // ─── Login form ────────────────────────────────

    $("loginForm").addEventListener("submit", async e => {
        e.preventDefault();

        const email = $("loginEmail").value.trim();
        const password = $("loginPassword").value;

        if (!email || !password) {
            showError("Please enter email and password.");
            return;
        }

        const btn = $("loginBtn");
        setLoading(btn, true);

        try {
            const res = await fetch("/api/auth/login", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ email, password })
            });

            const data = await res.json();

            if (!res.ok) {
                showError(data.error || "Login failed.");
                return;
            }

            // Route to appropriate dashboard based on user role
            if (data.user && data.user.role === "admin") {
                window.location.href = "/admin.html";
            } else {
                window.location.href = "/dashboard.html";
            }

        } catch (err) {
            showError("Network error. Check your connection.");
        } finally {
            setLoading(btn, false);
        }
    });

    // ─── Register form ─────────────────────────────

    $("registerForm").addEventListener("submit", async e => {
        e.preventDefault();

        const role = $("regRole").value;
        const name = $("regName").value.trim();
        const email = $("regEmail").value.trim();
        const institution = $("regInstitution").value.trim();
        const password = $("regPassword").value;
        const confirm = $("regConfirm").value;

        if (!name || !email || !password) {
            showError("Please fill in all required fields.");
            return;
        }

        if (password.length < 6) {
            showError("Password must be at least 6 characters.");
            return;
        }

        if (password !== confirm) {
            showError("Passwords do not match.");
            return;
        }

        const btn = $("registerBtn");
        setLoading(btn, true);

        try {
            const res = await fetch("/api/auth/register", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                credentials: "same-origin",
                body: JSON.stringify({ name, email, password, institution, role })
            });

            const data = await res.json();

            if (!res.ok) {
                showError(data.error || "Registration failed.");
                return;
            }

            if (data.user && data.user.role === "admin") {
                window.location.href = "/admin.html";
            } else {
                window.location.href = "/dashboard.html";
            }

        } catch (err) {
            showError("Network error. Check your connection.");
        } finally {
            setLoading(btn, false);
        }
    });
});
