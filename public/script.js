"use strict";

document.addEventListener("DOMContentLoaded", () => {
    const $ = id => document.getElementById(id);

    let currentUser = null;
    let currentStudent = null;

    // Dual mode state: 'qr' | 'face'
    let currentMode = "qr";

    // QR scanner state
    let qrScanner = null;
    let qrRunning = false;
    let processingQrScan = false;

    // Face recognition state
    let faceVideoTrack = null;
    let faceRunning = false;
    let faceModelsLoaded = false;
    let faceMatcher = null;
    let faceDetectTimer = null;
    let enrolledStudentsWithFace = [];
    const recentFaceScans = new Map(); // roll -> timestamp debounce

    // Enrollment state (new student or existing student)
    let enrolledFaceDescriptor = null;
    let enrolledFacePhoto = null;
    let enrollVideoTrack = null;
    let targetExistingStudentForFace = null; // { id, name, roll } if updating existing

    let toastTimer = null;
    let scanLockTimer = null;

    const startButton = $("startCameraBtn");
    const stopButton = $("stopCameraBtn");
    const cameraStatus = $("cameraStatus");

    // =============================================
    // API CLIENT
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

        const data = await res.json();
        if (!res.ok) {
            throw new Error(data.error || "Request failed");
        }
        return data;
    }

    // =============================================
    // AUTH CHECK
    // =============================================

    async function checkAuth() {
        try {
            const data = await api("/api/auth/me");
            if (!data || !data.user) {
                window.location.href = "/";
                return;
            }
            currentUser = data.user;
            $("userGreeting").textContent = `${currentUser.name}'s Classroom`;
            $("dropdownName").textContent = currentUser.name;
            $("dropdownEmail").textContent = currentUser.email;

            // If user has admin privileges, show Admin Console link
            if (currentUser.role === "admin") {
                const adminLink = $("adminConsoleLink");
                if (adminLink) adminLink.classList.remove("hidden");
            }

            await loadAll();
        } catch {
            window.location.href = "/";
        }
    }

    checkAuth();

    // =============================================
    // TOAST NOTIFICATIONS & AUDIO CUE
    // =============================================

    function showMessage(message, type = "success") {
        const toast = $("toast");
        const toastMessage = $("toastMessage");
        const toastIcon = $("toastIcon");

        toastMessage.textContent = message;

        if (type === "success") {
            toastIcon.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#22c55e" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg>';
            toast.className = "toast toast-success show";
            playSuccessBeep();
        } else {
            toastIcon.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#e43d52" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><line x1="15" y1="9" x2="9" y2="15"/><line x1="9" y1="9" x2="15" y2="15"/></svg>';
            toast.className = "toast toast-error show";
        }

        clearTimeout(toastTimer);
        toastTimer = setTimeout(() => toast.classList.remove("show"), 3500);
    }

    function playSuccessBeep() {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            const osc = ctx.createOscillator();
            const gain = ctx.createGain();
            osc.type = "sine";
            osc.frequency.setValueAtTime(587.33, ctx.currentTime); // D5
            osc.frequency.setValueAtTime(880, ctx.currentTime + 0.08); // A5
            gain.gain.setValueAtTime(0.12, ctx.currentTime);
            gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.25);
            osc.connect(gain);
            gain.connect(ctx.destination);
            osc.start();
            osc.stop(ctx.currentTime + 0.25);
        } catch (_) {}
    }

    // =============================================
    // HELPERS & DATES
    // =============================================

    function todayDate() {
        const d = new Date();
        return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
    }

    function normalizeRoll(v) { return String(v || "").trim().toUpperCase(); }

    function escapeHtml(str) {
        if (!str) return "";
        return String(str).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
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

    // =============================================
    // DUAL MODE SWITCH (QR vs Face Recognition)
    // =============================================

    $("modeQrBtn").addEventListener("click", () => setAttendanceMode("qr"));
    $("modeFaceBtn").addEventListener("click", () => setAttendanceMode("face"));

    async function setAttendanceMode(mode) {
        if (currentMode === mode) return;

        // If camera is currently active, stop it before switching mode
        if (qrRunning || faceRunning) {
            await stopCamera();
        }

        currentMode = mode;

        if (mode === "qr") {
            $("modeQrBtn").classList.add("mode-btn--active");
            $("modeFaceBtn").classList.remove("mode-btn--active");
            $("reader").classList.remove("hidden");
            $("faceVideo").classList.add("hidden");
            $("faceOverlay").classList.add("hidden");
            cameraStatus.textContent = "QR Mode selected. Click Start Camera to begin.";
        } else {
            $("modeFaceBtn").classList.add("mode-btn--active");
            $("modeQrBtn").classList.remove("mode-btn--active");
            $("reader").classList.add("hidden");
            $("faceVideo").classList.remove("hidden");
            $("faceOverlay").classList.remove("hidden");
            cameraStatus.textContent = "Face Recognition Mode selected. Preparing biometrics...";

            // Pre-load face models in background
            ensureFaceModelsLoaded().catch(console.error);
        }
    }

    // =============================================
    // FACE API MODEL LOADER (Local First, CDN Fallback)
    // =============================================

    async function ensureFaceModelsLoaded() {
        if (faceModelsLoaded) return true;
        if (typeof faceapi === "undefined") {
            throw new Error("Face API library is not loaded.");
        }

        cameraStatus.textContent = "Loading AI Face Detection models...";

        try {
            // Attempt 1: Fast local models
            await Promise.all([
                faceapi.nets.tinyFaceDetector.loadFromUri("/models/"),
                faceapi.nets.faceLandmark68Net.loadFromUri("/models/"),
                faceapi.nets.faceRecognitionNet.loadFromUri("/models/")
            ]);
        } catch (localErr) {
            console.warn("Local models load failed, trying CDN fallback:", localErr);
            // Attempt 2: CDN fallback
            const CDN_URL = "https://cdn.jsdelivr.net/npm/@vladmandic/face-api/model/";
            await Promise.all([
                faceapi.nets.tinyFaceDetector.loadFromUri(CDN_URL),
                faceapi.nets.faceLandmark68Net.loadFromUri(CDN_URL),
                faceapi.nets.faceRecognitionNet.loadFromUri(CDN_URL)
            ]);
        }

        faceModelsLoaded = true;
        cameraStatus.textContent = "AI Face models ready! Click Start Camera.";
        return true;
    }

    // =============================================
    // CAMERA CONTROLS (Starts either QR or Face)
    // =============================================

    startButton.addEventListener("click", startCamera);
    stopButton.addEventListener("click", stopCamera);

    async function startCamera() {
        if (currentMode === "qr") {
            await startQrCamera();
        } else {
            await startFaceCamera();
        }
    }

    async function stopCamera() {
        if (currentMode === "qr") {
            await stopQrCamera();
        } else {
            await stopFaceCamera();
        }
    }

    // ─── 1. QR Camera Scanner ─────────────────────

    async function startQrCamera() {
        if (qrRunning || qrScanner) return;
        if (typeof Html5Qrcode === "undefined") { showMessage("Scanner unavailable.", "error"); return; }
        if (!window.isSecureContext) { showMessage("Camera requires HTTPS or localhost.", "error"); return; }

        startButton.disabled = true;
        cameraStatus.textContent = "Opening QR camera...";

        try {
            qrScanner = new Html5Qrcode("reader");
            const config = { fps: 10, qrbox: { width: 230, height: 230 }, aspectRatio: 1 };

            try {
                await qrScanner.start({ facingMode: "environment" }, config, onQrScan, () => {});
            } catch {
                try { await qrScanner.clear(); } catch (_) {}
                qrScanner = new Html5Qrcode("reader");
                await qrScanner.start({ facingMode: "user" }, config, onQrScan, () => {});
            }

            qrRunning = true;
            stopButton.disabled = false;
            cameraStatus.textContent = "QR Camera running. Point at student QR badge.";
            showMessage("QR Camera started.");
        } catch (err) {
            console.error("QR Camera start error:", err);
            qrScanner = null;
            qrRunning = false;
            stopButton.disabled = true;
            cameraStatus.textContent = "Camera failed. Check browser permissions.";
            showMessage("Could not open camera.", "error");
        } finally {
            startButton.disabled = false;
        }
    }

    function onQrScan(decodedText) {
        if (processingQrScan) return;
        processingQrScan = true;
        clearTimeout(scanLockTimer);
        try { markAttendanceQr(decodedText); } finally {
            scanLockTimer = setTimeout(() => { processingQrScan = false; }, 1800);
        }
    }

    async function stopQrCamera() {
        startButton.disabled = true;
        stopButton.disabled = true;
        try {
            if (qrScanner) {
                if (qrScanner.isScanning) await qrScanner.stop();
                await qrScanner.clear();
            }
        } catch (_) {}
        qrScanner = null;
        qrRunning = false;
        processingQrScan = false;
        clearTimeout(scanLockTimer);
        startButton.disabled = false;
        stopButton.disabled = true;
        cameraStatus.textContent = "Camera is not running.";
    }

    async function markAttendanceQr(decodedText) {
        let roll = "";
        try {
            const data = JSON.parse(decodedText);
            if (data.type === "qr-attendance-student") roll = normalizeRoll(data.roll);
        } catch {
            const sep = decodedText.indexOf("|");
            if (sep > 0) roll = normalizeRoll(decodedText.slice(0, sep));
        }

        if (!roll) { showMessage("Invalid student QR code.", "error"); return; }

        try {
            const data = await api("/api/attendance", {
                method: "POST",
                body: JSON.stringify({ roll, method: "QR" })
            });
            showMessage(data.message);
            await loadAll();
        } catch (err) {
            showMessage(err.message, "error");
        }
    }

    // ─── 2. Face Recognition Camera Scanner ───────

    async function startFaceCamera() {
        if (faceRunning) return;
        startButton.disabled = true;
        cameraStatus.textContent = "Initializing Face Biometrics Engine...";

        try {
            await ensureFaceModelsLoaded();

            // Fetch enrolled students with face descriptors
            const faceData = await api("/api/students/face-descriptors");
            enrolledStudentsWithFace = faceData.students || [];

            if (enrolledStudentsWithFace.length === 0) {
                showMessage("No students with enrolled faces in this class! Register a student and enroll their face first.", "error");
                cameraStatus.textContent = "No face biometrics enrolled yet in this class.";
                startButton.disabled = false;
                return;
            }

            // Build LabeledFaceDescriptors for FaceMatcher
            const labeledDescriptors = [];
            for (const s of enrolledStudentsWithFace) {
                try {
                    const descArray = typeof s.face_descriptor === "string" ? JSON.parse(s.face_descriptor) : s.face_descriptor;
                    if (Array.isArray(descArray) && descArray.length >= 128) {
                        const float32 = new Float32Array(descArray);
                        labeledDescriptors.push(new faceapi.LabeledFaceDescriptors(s.roll, [float32]));
                    }
                } catch (e) {
                    console.warn("Invalid descriptor for student:", s.roll, e);
                }
            }

            if (labeledDescriptors.length === 0) {
                throw new Error("Could not parse student face descriptors.");
            }

            // Create FaceMatcher with strict distance threshold (0.55 = high confidence)
            faceMatcher = new faceapi.FaceMatcher(labeledDescriptors, 0.55);

            // Start webcam stream
            const video = $("faceVideo");
            video.muted = true;
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: "user" },
                audio: false
            });

            video.srcObject = stream;
            faceVideoTrack = stream.getVideoTracks()[0];

            await new Promise(resolve => {
                video.onloadedmetadata = async () => {
                    try { await video.play(); } catch (_) {}
                    resolve();
                };
            });

            // Setup overlay canvas
            const canvas = $("faceOverlay");
            canvas.width = video.videoWidth || 640;
            canvas.height = video.videoHeight || 480;

            faceRunning = true;
            stopButton.disabled = false;
            cameraStatus.textContent = `Face Recognition Active (${labeledDescriptors.length} students enrolled). Look at camera.`;
            showMessage("Face Scanner started!");

            // Run detection loop
            startFaceDetectionLoop();

        } catch (err) {
            console.error("Face Camera error:", err);
            await stopFaceCamera();
            showMessage(err.message, "error");
            cameraStatus.textContent = "Face scanner failed: " + err.message;
        } finally {
            startButton.disabled = false;
        }
    }

    function startFaceDetectionLoop() {
        const video = $("faceVideo");
        const canvas = $("faceOverlay");
        const ctx = canvas.getContext("2d");

        const options = new faceapi.TinyFaceDetectorOptions({ inputSize: 224, scoreThreshold: 0.5 });

        async function detectFrame() {
            if (!faceRunning || !video || video.paused || video.ended) return;

            try {
                const detections = await faceapi
                    .detectAllFaces(video, options)
                    .withFaceLandmarks()
                    .withFaceDescriptors();

                ctx.clearRect(0, 0, canvas.width, canvas.height);

                if (detections.length > 0 && faceMatcher) {
                    const resizedDetections = faceapi.resizeResults(detections, {
                        width: canvas.width,
                        height: canvas.height
                    });

                    for (const detection of resizedDetections) {
                        const box = detection.detection.box;
                        const bestMatch = faceMatcher.findBestMatch(detection.descriptor);

                        const isUnknown = bestMatch.label === "unknown";
                        const roll = bestMatch.label;
                        const student = enrolledStudentsWithFace.find(s => normalizeRoll(s.roll) === normalizeRoll(roll));

                        // Confidence percentage
                        const confidence = Math.max(0, Math.round((1 - bestMatch.distance) * 100));

                        // Draw bounding box
                        ctx.lineWidth = 3;
                        ctx.strokeStyle = isUnknown ? "#ef4444" : "#22c55e";
                        ctx.strokeRect(box.x, box.y, box.width, box.height);

                        // Draw text tag
                        const labelText = isUnknown
                            ? "Unrecognized Face"
                            : `${student ? student.name : roll} (${confidence}%)`;

                        ctx.font = "bold 13px Inter, sans-serif";
                        const textWidth = ctx.measureText(labelText).width;

                        ctx.fillStyle = isUnknown ? "rgba(239, 68, 68, 0.85)" : "rgba(34, 197, 94, 0.85)";
                        ctx.fillRect(box.x, box.y - 24, textWidth + 12, 24);

                        ctx.fillStyle = "#ffffff";
                        ctx.fillText(labelText, box.x + 6, box.y - 7);

                        // If high-confidence match found, trigger attendance with debounce
                        if (!isUnknown && student) {
                            handleFaceAttendanceMatch(student, confidence);
                        }
                    }
                }
            } catch (err) {
                console.warn("Face loop error:", err);
            }

            if (faceRunning) {
                faceDetectTimer = setTimeout(detectFrame, 160);
            }
        }

        detectFrame();
    }

    async function handleFaceAttendanceMatch(student, confidence) {
        const roll = student.roll;
        const now = Date.now();
        const lastScan = recentFaceScans.get(roll) || 0;

        // 4-second debounce per student face
        if (now - lastScan < 4000) return;
        recentFaceScans.set(roll, now);

        try {
            const data = await api("/api/attendance/face", {
                method: "POST",
                body: JSON.stringify({ roll: student.roll })
            });

            showMessage(`✓ Verified Face: ${student.name} marked Present (${confidence}% match)!`);
            await loadAll();
        } catch (err) {
            if (err.message.includes("already marked present")) {
                showMessage(`${student.name} is already marked present today.`, "error");
            } else {
                showMessage(err.message, "error");
            }
        }
    }

    async function stopFaceCamera() {
        faceRunning = false;
        clearTimeout(faceDetectTimer);

        if (faceVideoTrack) {
            faceVideoTrack.stop();
            faceVideoTrack = null;
        }

        const video = $("faceVideo");
        if (video) video.srcObject = null;

        const canvas = $("faceOverlay");
        if (canvas) {
            const ctx = canvas.getContext("2d");
            ctx.clearRect(0, 0, canvas.width, canvas.height);
        }

        startButton.disabled = false;
        stopButton.disabled = true;
        cameraStatus.textContent = "Camera is not running.";
    }

    // =============================================
    // STUDENT REGISTRATION (with Face Biometric)
    // =============================================

    $("studentForm").addEventListener("submit", async e => {
        e.preventDefault();

        const name = $("studentName").value.trim();
        const roll = normalizeRoll($("studentRoll").value);
        const department = ($("studentDept")?.value || "").trim();

        if (!name || !roll) {
            showMessage("Enter student name and roll number.", "error");
            return;
        }

        try {
            const data = await api("/api/students", {
                method: "POST",
                body: JSON.stringify({
                    name,
                    roll,
                    department,
                    photo: enrolledFacePhoto || "",
                    faceDescriptor: enrolledFaceDescriptor || null
                })
            });

            currentStudent = data.student;
            generateQR(data.student);

            if (data.existing) {
                showMessage("Student already registered. QR badge displayed.");
            } else {
                showMessage(
                    enrolledFaceDescriptor
                        ? "Student registered with Face Biometric & QR badge!"
                        : "Student registered! (QR badge generated)"
                );
                $("studentForm").reset();
                clearEnrolledFace();
            }

            await loadAll();
        } catch (err) {
            showMessage(err.message, "error");
        }
    });

    // ─── Face Enrollment: Camera Capture Modal ────

    $("captureFaceBtn").addEventListener("click", () => {
        targetExistingStudentForFace = null;
        $("captureModalTitle").textContent = "📸 Enroll Student Face Biometric";
        $("captureModalSubtitle").textContent = "Position the student's face clearly in the camera frame.";
        openFaceCaptureModal();
    });

    $("cancelCaptureBtn").addEventListener("click", closeFaceCaptureModal);
    $("snapFaceBtn").addEventListener("click", snapAndAnalyzeFace);

    async function openFaceCaptureModal() {
        $("faceCaptureModal").classList.remove("hidden");
        $("enrollStatus").textContent = "Loading AI Face Detector...";

        try {
            await ensureFaceModelsLoaded();

            const video = $("enrollVideo");
            video.muted = true;
            const stream = await navigator.mediaDevices.getUserMedia({
                video: { width: 480, height: 360, facingMode: "user" },
                audio: false
            });

            video.srcObject = stream;
            enrollVideoTrack = stream.getVideoTracks()[0];
            try { await video.play(); } catch (_) {}

            $("enrollStatus").textContent = "Camera ready. Position face inside frame and click Capture.";
        } catch (err) {
            console.error("Enroll modal camera error:", err);
            $("enrollStatus").textContent = "Failed to start camera: " + err.message;
        }
    }

    function closeFaceCaptureModal() {
        if (enrollVideoTrack) {
            enrollVideoTrack.stop();
            enrollVideoTrack = null;
        }
        const video = $("enrollVideo");
        if (video) video.srcObject = null;
        $("faceCaptureModal").classList.add("hidden");
        targetExistingStudentForFace = null;
    }

    async function snapAndAnalyzeFace() {
        const video = $("enrollVideo");
        const canvas = $("enrollCanvas");
        const statusEl = $("enrollStatus");

        if (!video || !video.videoWidth) {
            statusEl.textContent = "Camera feed not ready.";
            return;
        }

        statusEl.textContent = "Analyzing face biometrics with AI...";

        canvas.width = video.videoWidth;
        canvas.height = video.videoHeight;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        try {
            const detection = await faceapi
                .detectSingleFace(canvas, new faceapi.TinyFaceDetectorOptions({ scoreThreshold: 0.5 }))
                .withFaceLandmarks()
                .withFaceDescriptor();

            if (!detection) {
                statusEl.textContent = "❌ No clear face detected. Ensure good lighting and look directly at camera.";
                return;
            }

            // Extract 128-D descriptor
            const descriptorArray = Array.from(detection.descriptor);

            // Crop a clean face thumbnail for avatar display
            const box = detection.detection.box;
            const pad = 30;
            const cropCanvas = document.createElement("canvas");
            const cropSize = 120;
            cropCanvas.width = cropSize;
            cropCanvas.height = cropSize;
            const cropCtx = cropCanvas.getContext("2d");

            const sx = Math.max(0, box.x - pad);
            const sy = Math.max(0, box.y - pad);
            const sw = Math.min(canvas.width - sx, box.width + pad * 2);
            const sh = Math.min(canvas.height - sy, box.height + pad * 2);

            cropCtx.drawImage(canvas, sx, sy, sw, sh, 0, 0, cropSize, cropSize);
            const photoDataUrl = cropCanvas.toDataURL("image/jpeg", 0.85);

            // If updating an existing student from directory:
            if (targetExistingStudentForFace) {
                await api(`/api/students/${targetExistingStudentForFace.id}/face`, {
                    method: "PUT",
                    body: JSON.stringify({
                        photo: photoDataUrl,
                        faceDescriptor: descriptorArray
                    })
                });
                closeFaceCaptureModal();
                showMessage(`✓ Face Biometric updated for ${targetExistingStudentForFace.name}!`);
                await loadAll();
                return;
            }

            // Otherwise, preparing face for new student registration form:
            enrolledFaceDescriptor = descriptorArray;
            enrolledFacePhoto = photoDataUrl;
            displayEnrolledFace(enrolledFacePhoto);
            closeFaceCaptureModal();
            showMessage("✓ Face Biometric captured successfully!");

        } catch (err) {
            console.error("Face analysis error:", err);
            statusEl.textContent = "Face analysis error: " + err.message;
        }
    }

    // ─── Face Enrollment: File Upload ─────────────

    $("uploadFaceBtn").addEventListener("click", () => $("faceFileInput").click());

    $("faceFileInput").addEventListener("change", async e => {
        const file = e.target.files?.[0];
        if (!file) return;

        showMessage("Analyzing uploaded photo for face biometrics...");

        try {
            await ensureFaceModelsLoaded();

            const img = await faceapi.bufferToImage(file);
            const detection = await faceapi
                .detectSingleFace(img, new faceapi.TinyFaceDetectorOptions({ scoreThreshold: 0.5 }))
                .withFaceLandmarks()
                .withFaceDescriptor();

            if (!detection) {
                showMessage("No clear face found in uploaded photo. Please try a clearer portrait.", "error");
                return;
            }

            enrolledFaceDescriptor = Array.from(detection.descriptor);

            // Create thumbnail
            const cropCanvas = document.createElement("canvas");
            cropCanvas.width = 120;
            cropCanvas.height = 120;
            const cropCtx = cropCanvas.getContext("2d");
            const box = detection.detection.box;
            const pad = 30;
            const sx = Math.max(0, box.x - pad);
            const sy = Math.max(0, box.y - pad);
            const sw = Math.min(img.width - sx, box.width + pad * 2);
            const sh = Math.min(img.height - sy, box.height + pad * 2);
            cropCtx.drawImage(img, sx, sy, sw, sh, 0, 0, 120, 120);

            enrolledFacePhoto = cropCanvas.toDataURL("image/jpeg", 0.85);

            displayEnrolledFace(enrolledFacePhoto);
            showMessage("✓ Face Biometric extracted from photo!");

        } catch (err) {
            console.error("Face upload error:", err);
            showMessage("Face extraction failed: " + err.message, "error");
        } finally {
            e.target.value = "";
        }
    });

    function displayEnrolledFace(photoUrl) {
        $("enrolledFaceImg").src = photoUrl;
        $("enrolledFacePreview").classList.remove("hidden");
    }

    $("clearFaceBtn").addEventListener("click", clearEnrolledFace);

    function clearEnrolledFace() {
        enrolledFaceDescriptor = null;
        enrolledFacePhoto = null;
        $("enrolledFaceImg").src = "";
        $("enrolledFacePreview").classList.add("hidden");
    }

    // =============================================
    // GENERATE & DOWNLOAD QR BADGE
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
            new QRCode(qrBox, { text: qrData, width: 200, height: 200, correctLevel: QRCode.CorrectLevel.H });

            $("qrEmpty").classList.add("hidden");
            $("qrResult").classList.remove("hidden");

            const info = $("userInfo");
            info.replaceChildren();
            const nameLine = document.createElement("div");
            nameLine.textContent = "Name: " + student.name;
            const rollLine = document.createElement("div");
            rollLine.textContent = "Roll: " + student.roll;
            info.append(nameLine, rollLine);
        } catch (err) {
            console.error("QR error:", err);
            showMessage("Could not generate QR badge.", "error");
        }
    }

    $("downloadQrBtn").addEventListener("click", () => {
        if (!currentStudent) { showMessage("Register a student first.", "error"); return; }
        const canvas = $("qrcode").querySelector("canvas");
        const image = $("qrcode").querySelector("img");
        let url = "";
        try {
            if (canvas) url = canvas.toDataURL("image/png");
            else if (image && image.complete && image.naturalWidth > 0) url = image.src;
        } catch (_) {}

        if (!url) { showMessage("QR badge not ready.", "error"); return; }

        const link = document.createElement("a");
        link.href = url;
        link.download = "QR_" + currentStudent.roll.replace(/[^a-z0-9_-]/gi, "_") + ".png";
        document.body.appendChild(link);
        link.click();
        link.remove();
        showMessage("QR badge download started.");
    });

    // =============================================
    // UPLOAD QR IMAGE (File Scanner)
    // =============================================

    $("upload-file-btn").addEventListener("click", () => { $("qr-input-file").click(); });

    $("qr-input-file").addEventListener("change", async e => {
        const file = e.target.files?.[0];
        if (file) await handleQrFile(file);
        e.target.value = "";
    });

    async function handleQrFile(file) {
        $("selectedFile").textContent = file.name;
        if (!file.type.startsWith("image/")) { showMessage("Choose an image file.", "error"); return; }
        if (typeof Html5Qrcode === "undefined") { showMessage("Scanner unavailable.", "error"); return; }

        const imageScanner = new Html5Qrcode("fileReader");
        try {
            const decoded = await imageScanner.scanFile(file, true);
            await markAttendanceQr(decoded);
        } catch (err) {
            console.error("Image scan error:", err);
            showMessage("QR not found in image. Try another clear image.", "error");
        } finally {
            try { await imageScanner.clear(); } catch (_) {}
        }
    }

    const dropZone = $("dropZone");
    if (dropZone) {
        ["dragenter", "dragover"].forEach(evt => dropZone.addEventListener(evt, e => { e.preventDefault(); e.stopPropagation(); dropZone.classList.add("drag-over"); }));
        ["dragleave", "drop"].forEach(evt => dropZone.addEventListener(evt, e => { e.preventDefault(); e.stopPropagation(); dropZone.classList.remove("drag-over"); }));
        dropZone.addEventListener("drop", async e => { const f = e.dataTransfer?.files?.[0]; if (f) await handleQrFile(f); });
    }

    // =============================================
    // LOAD & RENDER DATA
    // =============================================

    async function loadAll() {
        try {
            const [studentsData, attendanceData, statsData] = await Promise.all([
                api("/api/students"),
                api("/api/attendance"),
                api("/api/stats")
            ]);

            renderAttendance(attendanceData.records);
            renderRegisteredStudents(studentsData.students);
            renderStats(statsData);
        } catch (err) {
            console.error("Load error:", err);
        }
    }

    function renderStats(stats) {
        updateStat("studentTotal", stats.totalStudents);
        updateStat("presentTotal", stats.presentToday);
        updateStat("checkinTotal", stats.totalCheckins);
        updateStat("attendanceRate", stats.rate + "%");
    }

    function updateStat(id, value) {
        const el = $(id);
        const newValue = String(value);
        if (el && el.textContent !== newValue) {
            el.textContent = newValue;
            el.classList.remove("pulse");
            void el.offsetWidth;
            el.classList.add("pulse");
        }
    }

    // ─── Render Attendance Records ────────────────

    let allRecords = [];

    function renderAttendance(records) {
        if (records) allRecords = records;

        const body = $("attendanceBody");
        body.replaceChildren();

        const search = $("searchInput").value.trim().toLowerCase();

        const filtered = allRecords.filter(r =>
            String(r.student_name || "").toLowerCase().includes(search) ||
            String(r.roll || "").toLowerCase().includes(search)
        );

        filtered.forEach(record => {
            const row = document.createElement("tr");

            const photoCell = document.createElement("td");
            if (record.photo) {
                photoCell.innerHTML = `<img src="${record.photo}" class="student-thumb" alt="${escapeHtml(record.student_name)}">`;
            } else {
                photoCell.innerHTML = `<div class="student-thumb-placeholder">${escapeHtml(record.student_name.charAt(0))}</div>`;
            }

            const rollCell = document.createElement("td");
            rollCell.innerHTML = `<code>${escapeHtml(record.roll)}</code>`;

            const nameCell = document.createElement("td");
            nameCell.innerHTML = `<strong>${escapeHtml(record.student_name)}</strong>`;

            const dateCell = document.createElement("td");
            dateCell.textContent = record.date;

            const timeCell = document.createElement("td");
            timeCell.textContent = record.time || "—";

            const methodCell = document.createElement("td");
            const methodBadge = document.createElement("span");
            if (record.method === "Face") {
                methodBadge.className = "badge-face badge-face--active";
                methodBadge.textContent = "👤 Face Recognition";
            } else {
                methodBadge.className = "badge-face";
                methodBadge.textContent = "▦ QR Badge";
            }
            methodCell.appendChild(methodBadge);

            const statusCell = document.createElement("td");
            const badge = document.createElement("span");
            badge.className = "status-pill";
            badge.textContent = record.status || "Present";
            statusCell.appendChild(badge);

            row.append(photoCell, rollCell, nameCell, dateCell, timeCell, methodCell, statusCell);
            body.appendChild(row);
        });

        $("tableEmpty").classList.toggle("hidden", filtered.length > 0);
        $("tableEmpty").textContent = search ? "No matching records." : "No attendance records for today yet.";
    }

    $("searchInput").addEventListener("input", () => renderAttendance());

    // ─── Render My Registered Students ─────────────

    function renderRegisteredStudents(students) {
        const body = $("registeredStudentsBody");
        body.replaceChildren();

        students.forEach(student => {
            const row = document.createElement("tr");

            const photoCell = document.createElement("td");
            if (student.photo) {
                photoCell.innerHTML = `<img src="${student.photo}" class="student-thumb" alt="${escapeHtml(student.name)}">`;
            } else {
                photoCell.innerHTML = `<div class="student-thumb-placeholder">${escapeHtml(student.name.charAt(0))}</div>`;
            }

            const rollCell = document.createElement("td");
            rollCell.innerHTML = `<code>${escapeHtml(student.roll)}</code>`;

            const nameCell = document.createElement("td");
            nameCell.innerHTML = `<strong>${escapeHtml(student.name)}</strong>`;

            const deptCell = document.createElement("td");
            deptCell.textContent = student.department || "—";

            const faceCell = document.createElement("td");
            const faceBadge = document.createElement("span");
            if (student.has_face) {
                faceBadge.className = "badge-face badge-face--active";
                faceBadge.innerHTML = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"><polyline points="20 6 9 17 4 12"/></svg> Enrolled';
            } else {
                faceBadge.className = "badge-face badge-face--none";
                faceBadge.textContent = "QR Only";
            }
            faceCell.appendChild(faceBadge);

            const statusCell = document.createElement("td");
            const badge = document.createElement("span");
            badge.className = student.presentToday ? "status-pill" : "status-pill status-absent";
            badge.textContent = student.presentToday ? "Present" : "Absent";
            statusCell.appendChild(badge);

            const countCell = document.createElement("td");
            countCell.textContent = student.attendanceCount || 0;

            const actionsCell = document.createElement("td");
            actionsCell.className = "admin-actions-cell";

            // Enroll / Update Face button
            const enrollFaceBtn = document.createElement("button");
            enrollFaceBtn.className = "button button-outline button-compact";
            enrollFaceBtn.type = "button";
            enrollFaceBtn.title = student.has_face ? "Update Face Biometric" : "Enroll Face Biometric";
            enrollFaceBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/><circle cx="12" cy="13" r="4"/></svg>';
            enrollFaceBtn.addEventListener("click", () => {
                targetExistingStudentForFace = student;
                $("captureModalTitle").textContent = `📸 Enroll Face: ${student.name}`;
                $("captureModalSubtitle").textContent = `Capture a clear portrait of ${student.name} (${student.roll}) to register their biometrics.`;
                openFaceCaptureModal();
            });

            // QR Code view button
            const viewQrBtn = document.createElement("button");
            viewQrBtn.className = "button button-outline button-compact";
            viewQrBtn.type = "button";
            viewQrBtn.title = "View QR Badge";
            viewQrBtn.innerHTML = '<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="2" width="8" height="8" rx="1"/><rect x="14" y="2" width="8" height="8" rx="1"/><rect x="2" y="14" width="8" height="8" rx="1"/><circle cx="18" cy="18" r="3"/></svg>';
            viewQrBtn.addEventListener("click", () => {
                currentStudent = student;
                generateQR(student);
                showMessage(`Viewing QR badge for ${student.name}`);
                window.scrollTo({ top: 300, behavior: "smooth" });
            });

            // Delete button
            const deleteBtn = document.createElement("button");
            deleteBtn.className = "btn-delete";
            deleteBtn.type = "button";
            deleteBtn.title = "Remove student";
            deleteBtn.innerHTML = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><polyline points="3 6 5 6 21 6"/><path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/></svg>';
            deleteBtn.addEventListener("click", async () => {
                const ok = await showConfirm("Remove Student", `Remove "${student.name}" (${student.roll})? All their attendance records will also be deleted.`);
                if (!ok) return;
                try {
                    const data = await api(`/api/students/${student.id}`, { method: "DELETE" });
                    showMessage(data.message);
                    await loadAll();
                } catch (err) {
                    showMessage(err.message, "error");
                }
            });

            actionsCell.append(enrollFaceBtn, viewQrBtn, deleteBtn);
            row.append(photoCell, rollCell, nameCell, deptCell, faceCell, statusCell, countCell, actionsCell);
            body.appendChild(row);
        });

        $("registeredEmpty").classList.toggle("hidden", students.length > 0);
    }

    // =============================================
    // CLEAR & EXPORT ACTIONS
    // =============================================

    $("clearBtn").addEventListener("click", async () => {
        const ok = await showConfirm("Clear Today's Attendance", "Remove all attendance records for today? Students will remain registered.");
        if (!ok) return;
        try {
            const data = await api("/api/attendance/today", { method: "DELETE" });
            showMessage(data.message);
            await loadAll();
        } catch (err) {
            showMessage(err.message, "error");
        }
    });

    $("exportCsvBtn").addEventListener("click", e => {
        e.preventDefault();
        window.open(`/api/attendance/export?date=${todayDate()}`, "_blank");
    });

    $("printBtn").addEventListener("click", () => window.print());

    // Year
    const footerYear = $("footerYear");
    if (footerYear) footerYear.textContent = new Date().getFullYear();
});
