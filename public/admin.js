"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const $ = id => document.getElementById(id);

    let currentAdmin = null;
    let allUsers = [];
    let allGlobalStudents = [];
    let allMasterAttendance = [];
    let toastTimer = null;

    // =============================================
    // API HELPER
    // =============================================

    async function api(url, options = {}) {
        const res = await fetch(url, {
            credentials: "same-origin",
            headers: { "Content-Type": "application/json", ...options.headers },
            ...options
        });

        if (res.status === 401) {
            window.location.href = "/";
            return null;
        }

        if (res.status === 403) {
            alert("Administrator privileges required.");
            window.location.href = "/dashboard.html";
            return null;
        }

        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || "Request failed");
        }
        return data;
    }

    // =============================================
    // AUTH CHECK (Ensure Admin)
    // =============================================

    async function checkAdminAuth() {
        try {
            const data = await api("/api/auth/me");
            if (!data || !data.user) {
                window.location.href = "/";
                return;
            }

            if (data.user.role !== "admin") {
                window.location.href = "/dashboard.html";
                return;
            }

            currentAdmin = data.user;
            $("adminGreeting").textContent = `Welcome, Administrator ${currentAdmin.name}`;
            $("dropdownName").textContent = currentAdmin.name;
            $("dropdownEmail").textContent = currentAdmin.email;

            await loadAllAdminData();
        } catch (err) {
            console.error("Auth check failed:", err);
            window.location.href = "/";
        }
    }

    checkAdminAuth();

    // =============================================
    // TOAST NOTIFICATIONS
    // =============================================

    function showMessage(message, type = "success") {
        const toast = $("toast");
        const toastMessage = $("toastMessage");
        const toastIcon = $("toastIcon");

        toastMessage.textContent = message;

        if (type === "success") {
            toastIcon.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
            toast.className = "toast toast-success show";
        } else {
            toastIcon.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#e43d52" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
            toast.className = "toast toast-error show";
        }

        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove("show"), 3500);
    }

    // =============================================
    // CONFIRM MODAL
    // =============================================

    function showConfirm(title, message) {
        return new Promise(resolve => {
            $("confirmTitle").textContent = title;
            $("confirmMessage").textContent = message;
            $("confirmModal").classList.remove("hidden");

            const cleanup = () => {
                $("confirmModal").classList.add("hidden");
                $("confirmOk").removeEventListener("click", onOk);
                $("confirmCancel").removeEventListener("click", onCancel);
                document.removeEventListener("keydown", onKey);
            };

            const onOk = () => { cleanup(); resolve(true); };
            const onCancel = () => { cleanup(); resolve(false); };
            const onKey = e => {
                if (e.key === "Escape") onCancel();
                if (e.key === "Enter") onOk();
            };

            $("confirmOk").addEventListener("click", onOk);
            $("confirmCancel").addEventListener("click", onCancel);
            document.addEventListener("keydown", onKey);
            $("confirmCancel").focus();
        });
    }

    // =============================================
    // THEME & DROPDOWN
    // =============================================

    function initTheme() {
        const saved = localStorage.getItem("qrAttend_theme") || "light";
        document.documentElement.setAttribute("data-theme", saved);
    }

    $("themeToggle").addEventListener("click", () => {
        const current = document.documentElement.getAttribute("data-theme");
        const next = current === "light" ? "dark" : "light";
        document.documentElement.setAttribute("data-theme", next);
        localStorage.setItem("qrAttend_theme", next);
    });

    initTheme();

    $("userMenuBtn").addEventListener("click", e => {
        e.stopPropagation();
        $("userDropdown").classList.toggle("hidden");
    });

    document.addEventListener("click", () => {
        $("userDropdown").classList.add("hidden");
    });

    $("logoutBtn").addEventListener("click", async () => {
        try { await api("/api/auth/logout", { method: "POST" }); } catch (_) {}
        window.location.href = "/";
    });

    $("refreshStatsBtn").addEventListener("click", () => {
        loadAllAdminData();
        showMessage("Dashboard refreshed.");
    });

    // =============================================
    // LOAD ALL ADMIN DATA
    // =============================================

    async function loadAllAdminData() {
        try {
            const [stats, usersData, studentsData, attendanceData] = await Promise.all([
                api("/api/admin/stats"),
                api("/api/admin/users"),
                api("/api/admin/students"),
                api("/api/admin/attendance")
            ]);

            renderMetrics(stats);

            allUsers = usersData.users || [];
            renderUsersTable();

            allGlobalStudents = studentsData.students || [];
            renderGlobalStudents();

            allMasterAttendance = attendanceData.records || [];
            renderMasterAttendance();

        } catch (err) {
            console.error("Admin load error:", err);
            showMessage(err.message, "error");
        }
    }

    // =============================================
    // RENDER SYSTEM METRICS
    // =============================================

    function renderMetrics(stats) {
        updateStat("metricInstructors", stats.totalTeachers);
        updateStat("metricStudents", stats.totalStudents);
        updateStat("metricFaces", stats.totalFaces);
        updateStat("metricPresentToday", stats.presentToday);
    }

    function updateStat(id, val) {
        const el = $(id);
        const sVal = String(val);
        if (el && el.textContent !== sVal) {
            el.textContent = sVal;
            el.classList.remove("pulse");
            void el.offsetWidth;
            el.classList.add("pulse");
        }
    }

    // =============================================
    // RENDER USERS / INSTRUCTORS TABLE
    // =============================================

    function renderUsersTable() {
        const body = $("usersTableBody");
        body.replaceChildren();

        const query = $("userSearchInput").value.trim().toLowerCase();

        const filtered = allUsers.filter(u =>
            u.name.toLowerCase().includes(query) ||
            u.email.toLowerCase().includes(query) ||
            (u.institution && u.institution.toLowerCase().includes(query))
        );

        filtered.forEach(user => {
            const row = document.createElement("tr");

            const idCell = document.createElement("td");
            idCell.textContent = user.id;

            const nameCell = document.createElement("td");
            nameCell.innerHTML = `<strong>${escapeHtml(user.name)}</strong>`;

            const emailCell = document.createElement("td");
            emailCell.textContent = user.email;

            const instCell = document.createElement("td");
            instCell.textContent = user.institution || "—";

            const roleCell = document.createElement("td");
            const roleBadge = document.createElement("span");
            roleBadge.className = user.role === "admin" ? "role-badge role-badge--admin" : "role-badge role-badge--teacher";
            roleBadge.textContent = user.role === "admin" ? "Admin" : "Teacher";
            roleCell.appendChild(roleBadge);

            const studentsCell = document.createElement("td");
            studentsCell.textContent = user.student_count || 0;

            const attendanceCell = document.createElement("td");
            attendanceCell.textContent = user.attendance_count || 0;

            const createdCell = document.createElement("td");
            createdCell.textContent = (user.created_at || "").slice(0, 10);

            const actionsCell = document.createElement("td");
            actionsCell.className = "admin-actions-cell";

            // If not self, allow toggling role & deleting
            if (currentAdmin && user.id !== currentAdmin.id) {
                const toggleBtn = document.createElement("button");
                toggleBtn.className = "button button-outline button-compact";
                toggleBtn.type = "button";
                toggleBtn.textContent = user.role === "admin" ? "Make Teacher" : "Make Admin";
                toggleBtn.addEventListener("click", async () => {
                    const newRole = user.role === "admin" ? "teacher" : "admin";
                    const ok = await showConfirm(
                        "Change User Role",
                        `Change role of "${user.name}" to ${newRole.toUpperCase()}?`
                    );
                    if (!ok) return;

                    try {
                        const res = await api(`/api/admin/users/${user.id}/role`, {
                            method: "PUT",
                            body: JSON.stringify({ role: newRole })
                        });
                        showMessage(res.message);
                        await loadAllAdminData();
                    } catch (err) {
                        showMessage(err.message, "error");
                    }
                });

                const deleteBtn = document.createElement("button");
                deleteBtn.className = "btn-delete";
                deleteBtn.type = "button";
                deleteBtn.title = "Delete User";
                deleteBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
                deleteBtn.addEventListener("click", async () => {
                    const ok = await showConfirm(
                        "Delete User Account",
                        `Permanently delete "${user.name}" (${user.email})? All their students and attendance records will be removed.`
                    );
                    if (!ok) return;

                    try {
                        const res = await api(`/api/admin/users/${user.id}`, { method: "DELETE" });
                        showMessage(res.message);
                        await loadAllAdminData();
                    } catch (err) {
                        showMessage(err.message, "error");
                    }
                });

                actionsCell.append(toggleBtn, deleteBtn);
            } else {
                const selfBadge = document.createElement("span");
                selfBadge.className = "status-pill";
                selfBadge.textContent = "You (Active)";
                actionsCell.appendChild(selfBadge);
            }

            row.append(
                idCell, nameCell, emailCell, instCell, roleCell,
                studentsCell, attendanceCell, createdCell, actionsCell
            );
            body.appendChild(row);
        });

        $("usersEmpty").classList.toggle("hidden", filtered.length > 0);
    }

    $("userSearchInput").addEventListener("input", renderUsersTable);

    // =============================================
    // RENDER GLOBAL STUDENTS DIRECTORY
    // =============================================

    function renderGlobalStudents() {
        const body = $("globalStudentsBody");
        body.replaceChildren();

        const query = $("studentSearchInput").value.trim().toLowerCase();

        const filtered = allGlobalStudents.filter(s =>
            s.name.toLowerCase().includes(query) ||
            s.roll.toLowerCase().includes(query) ||
            (s.department && s.department.toLowerCase().includes(query)) ||
            (s.instructor_name && s.instructor_name.toLowerCase().includes(query))
        );

        filtered.forEach(s => {
            const row = document.createElement("tr");

            const photoCell = document.createElement("td");
            if (s.photo) {
                photoCell.innerHTML = `<img src="${s.photo}" class="student-thumb" alt="${escapeHtml(s.name)}">`;
            } else {
                photoCell.innerHTML = `<div class="student-thumb-placeholder">${escapeHtml(s.name.charAt(0))}</div>`;
            }

            const rollCell = document.createElement("td");
            rollCell.innerHTML = `<code>${escapeHtml(s.roll)}</code>`;

            const nameCell = document.createElement("td");
            nameCell.innerHTML = `<strong>${escapeHtml(s.name)}</strong>`;

            const deptCell = document.createElement("td");
            deptCell.textContent = s.department || "—";

            const instructorCell = document.createElement("td");
            instructorCell.innerHTML = `<div>${escapeHtml(s.instructor_name)}</div><small class="muted-text">${escapeHtml(s.instructor_email)}</small>`;

            const faceCell = document.createElement("td");
            const faceBadge = document.createElement("span");
            if (s.has_face) {
                faceBadge.className = "badge-face badge-face--active";
                faceBadge.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Enrolled';
            } else {
                faceBadge.className = "badge-face badge-face--none";
                faceBadge.textContent = "QR Only";
            }
            faceCell.appendChild(faceBadge);

            const dateCell = document.createElement("td");
            dateCell.textContent = (s.created_at || "").slice(0, 10);

            row.append(photoCell, rollCell, nameCell, deptCell, instructorCell, faceCell, dateCell);
            body.appendChild(row);
        });

        $("globalStudentsEmpty").classList.toggle("hidden", filtered.length > 0);
    }

    $("studentSearchInput").addEventListener("input", renderGlobalStudents);

    // =============================================
    // RENDER MASTER ATTENDANCE LOG
    // =============================================

    function renderMasterAttendance() {
        const body = $("masterAttendanceBody");
        body.replaceChildren();

        const query = $("attendanceSearchInput").value.trim().toLowerCase();

        const filtered = allMasterAttendance.filter(r =>
            r.student_name.toLowerCase().includes(query) ||
            r.roll.toLowerCase().includes(query) ||
            r.instructor_name.toLowerCase().includes(query)
        );

        filtered.forEach(record => {
            const row = document.createElement("tr");

            const rollCell = document.createElement("td");
            rollCell.innerHTML = `<code>${escapeHtml(record.roll)}</code>`;

            const nameCell = document.createElement("td");
            nameCell.innerHTML = `<strong>${escapeHtml(record.student_name)}</strong>`;

            const deptCell = document.createElement("td");
            deptCell.textContent = record.department || "—";

            const instCell = document.createElement("td");
            instCell.textContent = record.instructor_name;

            const dateCell = document.createElement("td");
            dateCell.textContent = record.date;

            const timeCell = document.createElement("td");
            timeCell.textContent = record.time;

            const methodCell = document.createElement("td");
            const methodBadge = document.createElement("span");
            if (record.method === "Face") {
                methodBadge.className = "badge-face badge-face--active";
                methodBadge.textContent = "👤 Face Recognition";
            } else {
                methodBadge.className = "badge-face";
                methodBadge.textContent = "▦ QR Code";
            }
            methodCell.appendChild(methodBadge);

            const statusCell = document.createElement("td");
            const statusBadge = document.createElement("span");
            statusBadge.className = "status-pill";
            statusBadge.textContent = record.status || "Present";
            statusCell.appendChild(statusBadge);

            row.append(
                rollCell, nameCell, deptCell, instCell,
                dateCell, timeCell, methodCell, statusCell
            );
            body.appendChild(row);
        });

        $("masterAttendanceEmpty").classList.toggle("hidden", filtered.length > 0);
    }

    $("attendanceSearchInput").addEventListener("input", renderMasterAttendance);

    // =============================================
    // EXPORT & CLEAR ACTIONS
    // =============================================

    $("exportMasterCsvBtn").addEventListener("click", () => {
        window.open("/api/admin/attendance/export", "_blank");
    });

    $("clearAllTodayBtn").addEventListener("click", async () => {
        const ok = await showConfirm(
            "Clear System-Wide Attendance Today",
            "This will delete ALL attendance records for today across ALL instructors and classes. Are you sure?"
        );
        if (!ok) return;

        try {
            const res = await api("/api/admin/attendance/today", { method: "DELETE" });
            showMessage(res.message);
            await loadAllAdminData();
        } catch (err) {
            showMessage(err.message, "error");
        }
    });

    // Year
    const yearEl = $("footerYear");
    if (yearEl) yearEl.textContent = new Date().getFullYear();

    function escapeHtml(str) {
        if (!str) return "";
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;")
            .replace(/'/g, "&#039;");
    }
});
