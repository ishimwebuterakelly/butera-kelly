"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const $ = id => document.getElementById(id);

    const KEYS = {
        students: "qrAttend_students",
        attendance: "qrAttend_attendance",
        theme: "qrAttend_theme"
    };

    let students = readData(KEYS.students);
    let attendance = readData(KEYS.attendance);

    let currentStudent = null;
    let scanner = null;
    let cameraRunning = false;
    let processingScan = false;
    let toastTimer = null;
    let scanLockTimer = null;

    const startButton = $("startCameraBtn");
    const stopButton = $("stopCameraBtn");
    const cameraStatus = $("cameraStatus");

    // =============================================
    // 1. STORAGE
    // =============================================

    function readData(key) {
        try {
            const value = JSON.parse(localStorage.getItem(key) || "[]");
            return Array.isArray(value) ? value : [];
        } catch (error) {
            console.error("Storage read error:", error);
            return [];
        }
    }

    function saveData() {
        try {
            localStorage.setItem(KEYS.students, JSON.stringify(students));
            localStorage.setItem(KEYS.attendance, JSON.stringify(attendance));
            return true;
        } catch (error) {
            console.error("Storage save error:", error);
            showMessage("Unable to save data. Check browser storage.", "error");
            return false;
        }
    }

    // =============================================
    // 2. HELPERS
    // =============================================

    function showMessage(message, type = "success") {
        const toast = $("toast");
        const toastMessage = $("toastMessage");
        const toastIcon = $("toastIcon");

        toastMessage.textContent = message;

        // Set icon based on type
        if (type === "success") {
            toastIcon.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
            toast.className = "toast toast-success show";
        } else {
            toastIcon.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#e43d52" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
            toast.className = "toast toast-error show";
        }

        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => {
            toast.classList.remove("show");
        }, 3500);
    }

    function today() {
        const date = new Date();
        return [
            date.getFullYear(),
            String(date.getMonth() + 1).padStart(2, "0"),
            String(date.getDate()).padStart(2, "0")
        ].join("-");
    }

    function timeNow() {
        return new Date().toLocaleTimeString([], {
            hour: "2-digit",
            minute: "2-digit",
            second: "2-digit"
        });
    }

    function normalizeRoll(value) {
        return String(value || "").trim().toUpperCase();
    }

    function findStudent(roll) {
        return students.find(
            student => normalizeRoll(student.roll) === normalizeRoll(roll)
        );
    }

    // =============================================
    // 3. CUSTOM CONFIRM MODAL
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

            // Focus the cancel button for safety
            $("confirmCancel").focus();
        });
    }

    // =============================================
    // 4. THEME TOGGLE
    // =============================================

    function initTheme() {
        const saved = localStorage.getItem(KEYS.theme);
        if (saved) {
            document.documentElement.setAttribute("data-theme", saved);
        }
    }

    $("themeToggle").addEventListener("click", () => {
        const current = document.documentElement.getAttribute("data-theme");
        const next = current === "light" ? "dark" : "light";
        document.documentElement.setAttribute("data-theme", next);
        localStorage.setItem(KEYS.theme, next);
    });

    initTheme();

    // =============================================
    // 5. REGISTER STUDENT
    // =============================================

    $("studentForm").addEventListener("submit", event => {
        event.preventDefault();

        if (typeof QRCode === "undefined") {
            showMessage("QR library unavailable. Check your internet.", "error");
            return;
        }

        const name = $("name").value.trim();
        const roll = normalizeRoll($("roll").value);

        if (!name || !roll) {
            showMessage("Enter student name and roll number.", "error");
            return;
        }

        const existing = findStudent(roll);

        if (existing) {
            if (existing.name.trim().toLowerCase() !== name.toLowerCase()) {
                showMessage("This roll number is already registered.", "error");
                return;
            }

            currentStudent = existing;
            generateQR(existing);
            showMessage("Student already registered. QR displayed.");
            return;
        }

        const student = { name, roll };
        students.push(student);

        if (!saveData()) {
            students.pop();
            return;
        }

        currentStudent = student;
        generateQR(student);
        $("studentForm").reset();

        renderAll();
        showMessage("Student registered successfully!");
    });

    // =============================================
    // 6. GENERATE QR CODE
    // =============================================

    function generateQR(student) {
        if (typeof QRCode === "undefined") {
            showMessage("QR library is unavailable.", "error");
            return;
        }

        const qrBox = $("qrcode");
        qrBox.replaceChildren();

        const qrData = JSON.stringify({
            type: "qr-attendance-student",
            roll: student.roll,
            name: student.name
        });

        try {
            new QRCode(qrBox, {
                text: qrData,
                width: 200,
                height: 200,
                correctLevel: QRCode.CorrectLevel.H
            });

            $("qrEmpty").classList.add("hidden");
            $("qrResult").classList.remove("hidden");

            const info = $("userInfo");
            info.replaceChildren();

            const nameLine = document.createElement("div");
            nameLine.textContent = "Name: " + student.name;

            const rollLine = document.createElement("div");
            rollLine.textContent = "Roll number: " + student.roll;

            info.append(nameLine, rollLine);
        } catch (error) {
            console.error("QR generation error:", error);
            showMessage("Could not generate QR code.", "error");
        }
    }

    // =============================================
    // 7. DOWNLOAD QR IMAGE
    // =============================================

    $("downloadQrBtn").addEventListener("click", () => {
        if (!currentStudent) {
            showMessage("Register a student or generate their QR first.", "error");
            return;
        }

        const canvas = $("qrcode").querySelector("canvas");
        const image = $("qrcode").querySelector("img");

        let url = "";

        try {
            if (canvas) {
                url = canvas.toDataURL("image/png");
            } else if (image && image.complete && image.naturalWidth > 0) {
                url = image.src;
            }
        } catch (error) {
            console.error("QR download error:", error);
        }

        if (!url) {
            showMessage("QR is not ready. Generate it again.", "error");
            return;
        }

        const link = document.createElement("a");
        link.href = url;
        link.download =
            "QR_" + currentStudent.roll.replace(/[^a-z0-9_-]/gi, "_") + ".png";

        document.body.appendChild(link);
        link.click();
        link.remove();

        showMessage("QR download started.");
    });

    // =============================================
    // 8. CAMERA SCANNING
    // =============================================

    startButton.addEventListener("click", startCamera);
    stopButton.addEventListener("click", stopCamera);

    async function startCamera() {
        if (cameraRunning || scanner) return;

        if (typeof Html5Qrcode === "undefined") {
            showMessage("Scanner library unavailable. Check your internet.", "error");
            return;
        }

        if (!window.isSecureContext) {
            showMessage("Camera requires localhost or HTTPS.", "error");
            return;
        }

        if (!navigator.mediaDevices?.getUserMedia) {
            showMessage("This browser does not support camera access.", "error");
            return;
        }

        startButton.disabled = true;
        cameraStatus.textContent = "Opening camera...";

        try {
            scanner = new Html5Qrcode("reader");

            const config = {
                fps: 10,
                qrbox: { width: 230, height: 230 },
                aspectRatio: 1
            };

            try {
                await scanner.start(
                    { facingMode: "environment" },
                    config,
                    onCameraScan,
                    () => { }
                );
            } catch (rearError) {
                console.warn("Rear camera unavailable:", rearError);

                try {
                    await scanner.clear();
                } catch (_) { }

                scanner = new Html5Qrcode("reader");

                await scanner.start(
                    { facingMode: "user" },
                    config,
                    onCameraScan,
                    () => { }
                );
            }

            cameraRunning = true;
            stopButton.disabled = false;

            cameraStatus.textContent =
                "Camera is running. Point it at a student's QR code.";

            showMessage("Camera started successfully.");

        } catch (error) {
            console.error("Camera start error:", error);

            if (scanner) {
                try {
                    if (scanner.isScanning) {
                        await scanner.stop();
                    }
                } catch (_) { }

                try {
                    await scanner.clear();
                } catch (_) { }
            }

            scanner = null;
            cameraRunning = false;
            stopButton.disabled = true;

            cameraStatus.textContent =
                "Camera failed. Check permissions and browser settings.";

            showMessage(
                "Unable to open camera. Allow camera permission and try again.",
                "error"
            );

        } finally {
            startButton.disabled = false;
        }
    }

    function onCameraScan(decodedText) {
        if (processingScan) return;

        processingScan = true;
        clearTimeout(scanLockTimer);

        try {
            markAttendance(decodedText);
        } finally {
            scanLockTimer = setTimeout(() => {
                processingScan = false;
            }, 1800);
        }
    }

    // =============================================
    // 9. STOP CAMERA
    // =============================================

    async function stopCamera() {
        startButton.disabled = true;
        stopButton.disabled = true;

        const activeScanner = scanner;

        try {
            if (activeScanner) {
                if (activeScanner.isScanning) {
                    await activeScanner.stop();
                }
                await activeScanner.clear();
            }
        } catch (error) {
            console.warn("Camera cleanup:", error);
        } finally {
            scanner = null;
            cameraRunning = false;
            processingScan = false;

            clearTimeout(scanLockTimer);

            startButton.disabled = false;
            stopButton.disabled = true;

            cameraStatus.textContent = "Camera is not running.";
        }
    }

    // =============================================
    // 10. VALIDATE QR AND MARK ATTENDANCE
    // =============================================

    function markAttendance(decodedText) {
        let roll = "";

        try {
            const data = JSON.parse(decodedText);
            if (data.type === "qr-attendance-student") {
                roll = normalizeRoll(data.roll);
            }
        } catch (_) {
            // Compatibility with older QR codes: ROLL|NAME
            const separator = decodedText.indexOf("|");
            if (separator > 0) {
                roll = normalizeRoll(decodedText.slice(0, separator));
            }
        }

        if (!roll) {
            showMessage("Invalid student QR code.", "error");
            return;
        }

        const student = findStudent(roll);

        if (!student) {
            showMessage("Student is not registered in this browser.", "error");
            return;
        }

        const date = today();

        const alreadyPresent = attendance.some(record =>
            normalizeRoll(record.roll) === roll &&
            record.date === date
        );

        if (alreadyPresent) {
            showMessage(student.name + " is already marked present today.", "error");
            return;
        }

        attendance.push({
            roll: student.roll,
            name: student.name,
            date: date,
            time: timeNow(),
            status: "Present"
        });

        if (!saveData()) {
            attendance.pop();
            return;
        }

        renderAll();
        showMessage("Attendance marked: " + student.name);
    }

    // =============================================
    // 11. UPLOAD AND SCAN QR IMAGE
    // =============================================

    $("upload-file-btn").addEventListener("click", () => {
        $("qr-input-file").click();
    });

    $("qr-input-file").addEventListener("change", async event => {
        const file = event.target.files?.[0];
        if (!file) return;
        await handleQrFile(file);
        event.target.value = "";
    });

    async function handleQrFile(file) {
        $("selectedFile").textContent = file.name;

        if (!file.type.startsWith("image/")) {
            showMessage("Choose a valid image file.", "error");
            return;
        }

        if (typeof Html5Qrcode === "undefined") {
            showMessage("Scanner library unavailable.", "error");
            return;
        }

        const imageScanner = new Html5Qrcode("fileReader");

        try {
            const decodedText = await imageScanner.scanFile(file, true);
            markAttendance(decodedText);
        } catch (error) {
            console.error("Image scanning error:", error);
            showMessage("QR not found. Choose a clearer QR image.", "error");
        } finally {
            try {
                await imageScanner.clear();
            } catch (_) { }
        }
    }

    // =============================================
    // 12. DRAG & DROP FOR QR UPLOAD
    // =============================================

    const dropZone = $("dropZone");

    if (dropZone) {
        ["dragenter", "dragover"].forEach(evt => {
            dropZone.addEventListener(evt, e => {
                e.preventDefault();
                e.stopPropagation();
                dropZone.classList.add("drag-over");
            });
        });

        ["dragleave", "drop"].forEach(evt => {
            dropZone.addEventListener(evt, e => {
                e.preventDefault();
                e.stopPropagation();
                dropZone.classList.remove("drag-over");
            });
        });

        dropZone.addEventListener("drop", async e => {
            const file = e.dataTransfer?.files?.[0];
            if (file) {
                await handleQrFile(file);
            }
        });
    }

    // =============================================
    // 13. REGISTERED STUDENTS TABLE
    // =============================================

    function renderRegisteredStudents() {
        const body = $("registeredStudentsBody");
        body.replaceChildren();

        const presentRolls = new Set(
            attendance
                .filter(record => record.date === today())
                .map(record => normalizeRoll(record.roll))
        );

        students.forEach(student => {
            const row = document.createElement("tr");

            const rollCell = document.createElement("td");
            const nameCell = document.createElement("td");
            const statusCell = document.createElement("td");
            const actionsCell = document.createElement("td");
            const badge = document.createElement("span");

            rollCell.textContent = student.roll;
            nameCell.textContent = student.name;

            const present = presentRolls.has(normalizeRoll(student.roll));

            badge.className = present
                ? "status-pill"
                : "status-pill status-absent";
            badge.textContent = present ? "Present" : "Absent";

            statusCell.appendChild(badge);

            // Delete button
            const deleteBtn = document.createElement("button");
            deleteBtn.className = "btn-delete";
            deleteBtn.type = "button";
            deleteBtn.title = "Remove student";
            deleteBtn.setAttribute("aria-label", "Remove " + student.name);
            deleteBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';

            deleteBtn.addEventListener("click", async () => {
                const confirmed = await showConfirm(
                    "Remove Student",
                    `Remove "${student.name}" (${student.roll})? Their attendance records will also be deleted.`
                );
                if (!confirmed) return;

                const prevStudents = students;
                const prevAttendance = attendance;

                students = students.filter(s => normalizeRoll(s.roll) !== normalizeRoll(student.roll));
                attendance = attendance.filter(a => normalizeRoll(a.roll) !== normalizeRoll(student.roll));

                if (!saveData()) {
                    students = prevStudents;
                    attendance = prevAttendance;
                    return;
                }

                renderAll();
                showMessage(`Removed ${student.name}.`);
            });

            actionsCell.appendChild(deleteBtn);

            row.append(rollCell, nameCell, statusCell, actionsCell);
            body.appendChild(row);
        });

        $("registeredEmpty").classList.toggle("hidden", students.length > 0);
    }

    // =============================================
    // 14. ATTENDANCE TABLE AND STATISTICS
    // =============================================

    function renderAttendance() {
        const body = $("attendanceBody");
        body.replaceChildren();

        const search = $("searchInput").value.trim().toLowerCase();

        const todaysRecords = attendance.filter(
            record => record.date === today()
        );

        const counts = {};
        attendance.forEach(record => {
            const roll = normalizeRoll(record.roll);
            counts[roll] = (counts[roll] || 0) + 1;
        });

        const filtered = todaysRecords.filter(record =>
            String(record.name || "").toLowerCase().includes(search) ||
            String(record.roll || "").toLowerCase().includes(search)
        );

        filtered.forEach(record => {
            const row = document.createElement("tr");

            [
                record.roll,
                record.name,
                record.date,
                record.time || "—"
            ].forEach(value => {
                const cell = document.createElement("td");
                cell.textContent = value;
                row.appendChild(cell);
            });

            const statusCell = document.createElement("td");
            const badge = document.createElement("span");
            badge.className = "status-pill";
            badge.textContent = record.status || "Present";
            statusCell.appendChild(badge);
            row.appendChild(statusCell);

            const countCell = document.createElement("td");
            countCell.textContent = counts[normalizeRoll(record.roll)] || 1;
            row.appendChild(countCell);

            body.appendChild(row);
        });

        $("tableEmpty").classList.toggle("hidden", filtered.length > 0);
        $("tableEmpty").textContent = search
            ? "No matching attendance records."
            : "No attendance records for today yet.";

        // Update stat counters with pulse animation
        updateStat("studentTotal", students.length);
        updateStat("presentTotal", new Set(
            todaysRecords.map(record => normalizeRoll(record.roll))
        ).size);
        updateStat("checkinTotal", attendance.length);

        // Calculate attendance rate
        const rate = students.length > 0
            ? Math.round((new Set(todaysRecords.map(r => normalizeRoll(r.roll))).size / students.length) * 100)
            : 0;
        updateStat("attendanceRate", rate + "%");
    }

    function updateStat(id, value) {
        const el = $(id);
        const newValue = String(value);
        if (el.textContent !== newValue) {
            el.textContent = newValue;
            el.classList.remove("pulse");
            // Force reflow to restart animation
            void el.offsetWidth;
            el.classList.add("pulse");
        }
    }

    // =============================================
    // 15. SEARCH
    // =============================================

    $("searchInput").addEventListener("input", renderAttendance);

    // =============================================
    // 16. CLEAR TODAY'S ATTENDANCE
    // =============================================

    $("clearBtn").addEventListener("click", async () => {
        const date = today();

        if (!attendance.some(record => record.date === date)) {
            showMessage("There is no attendance to clear today.", "error");
            return;
        }

        const confirmed = await showConfirm(
            "Clear Today's Attendance",
            "This will remove all attendance records for today. Registered students will remain."
        );

        if (!confirmed) return;

        const previousAttendance = attendance;
        attendance = attendance.filter(record => record.date !== date);

        if (!saveData()) {
            attendance = previousAttendance;
            return;
        }

        renderAll();
        showMessage("Today's attendance has been cleared.");
    });

    // =============================================
    // 17. EXPORT CSV
    // =============================================

    $("exportCsvBtn").addEventListener("click", () => {
        const todaysRecords = attendance.filter(
            record => record.date === today()
        );

        if (todaysRecords.length === 0) {
            showMessage("No attendance records to export today.", "error");
            return;
        }

        const headers = ["Roll Number", "Student Name", "Date", "Time", "Status"];
        const rows = todaysRecords.map(r => [
            r.roll,
            r.name,
            r.date,
            r.time || "",
            r.status || "Present"
        ]);

        const csvContent = [
            headers.join(","),
            ...rows.map(row => row.map(cell => `"${String(cell).replace(/"/g, '""')}"`).join(","))
        ].join("\n");

        const blob = new Blob(["\uFEFF" + csvContent], { type: "text/csv;charset=utf-8;" });
        const url = URL.createObjectURL(blob);
        const link = document.createElement("a");
        link.href = url;
        link.download = `attendance_${today()}.csv`;
        document.body.appendChild(link);
        link.click();
        link.remove();
        URL.revokeObjectURL(url);

        showMessage("CSV exported successfully.");
    });

    // =============================================
    // 18. PRINT ATTENDANCE
    // =============================================

    $("printBtn").addEventListener("click", () => {
        const todaysRecords = attendance.filter(
            record => record.date === today()
        );

        if (todaysRecords.length === 0) {
            showMessage("No attendance records to print today.", "error");
            return;
        }

        window.print();
    });

    // =============================================
    // 19. KEYBOARD SHORTCUTS
    // =============================================

    document.addEventListener("keydown", e => {
        // Alt+T = Toggle theme
        if (e.altKey && e.key.toLowerCase() === "t") {
            e.preventDefault();
            $("themeToggle").click();
        }

        // Alt+N = Focus name input (new student)
        if (e.altKey && e.key.toLowerCase() === "n") {
            e.preventDefault();
            $("name").focus();
        }

        // Alt+S = Focus search
        if (e.altKey && e.key.toLowerCase() === "s") {
            e.preventDefault();
            $("searchInput").focus();
        }
    });

    // =============================================
    // 20. FOOTER YEAR
    // =============================================

    const footerYear = $("footerYear");
    if (footerYear) {
        footerYear.textContent = new Date().getFullYear();
    }

    // =============================================
    // 21. INITIAL RENDER
    // =============================================

    function renderAll() {
        renderAttendance();
        renderRegisteredStudents();
    }

    renderAll();
});
