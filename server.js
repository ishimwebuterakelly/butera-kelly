"use strict";

const express = require("express");
const session = require("express-session");
const helmet = require("helmet");
const cors = require("cors");
const rateLimit = require("express-rate-limit");
const path = require("path");
const crypto = require("node:crypto");
const { DatabaseSync } = require("node:sqlite");

const {
    userQueries,
    studentQueries,
    attendanceQueries,
    adminQueries,
    getDashboardStats,
    closeDb
} = require("./database");

const app = express();
const PORT = process.env.PORT || 3000;

// ─── Cryptographic Password Hashing (Built-in scrypt) ─────

function hashPassword(password) {
    return new Promise((resolve, reject) => {
        const salt = crypto.randomBytes(16).toString("hex");
        crypto.scrypt(password, salt, 64, (err, derivedKey) => {
            if (err) return reject(err);
            resolve(salt + ":" + derivedKey.toString("hex"));
        });
    });
}

function verifyPassword(password, storedHash) {
    return new Promise(resolve => {
        if (!storedHash || typeof storedHash !== "string") return resolve(false);
        const [salt, key] = storedHash.split(":");
        if (!salt || !key) return resolve(false);
        crypto.scrypt(password, salt, 64, (err, derivedKey) => {
            if (err) return resolve(false);
            try {
                const keyBuffer = Buffer.from(key, "hex");
                if (keyBuffer.length !== derivedKey.length) return resolve(false);
                resolve(crypto.timingSafeEqual(keyBuffer, derivedKey));
            } catch {
                resolve(false);
            }
        });
    });
}

// ─── Seed Default Admin Account ────────────────────────────

async function seedDefaultAdmin() {
    try {
        const existing = userQueries.findByEmail("admin@qrattend.com");
        if (existing) {
            const isDefaultPassword = await verifyPassword("admin123", existing.password);
            if (process.env.NODE_ENV === "production" && isDefaultPassword) {
                const replacement = process.env.ADMIN_PASSWORD || "";
                if (replacement.length < 12) {
                    console.error("  ! Refusing production startup: the bundled administrator still uses the demo password. Set ADMIN_PASSWORD (12+ characters) to rotate it.");
                    process.exit(1);
                    return;
                }
                const replacementHash = await hashPassword(replacement);
                userQueries.updatePassword(existing.id, replacementHash);
                console.log("  ★ Replaced the demo administrator password using ADMIN_PASSWORD.");
            }
            return;
        }
        if (!existing) {
            const initialPassword = process.env.ADMIN_PASSWORD || (process.env.NODE_ENV === "production" ? "" : "admin123");
            if (!initialPassword) {
                console.warn("  ! No admin account seeded. Set ADMIN_PASSWORD to create the initial administrator.");
                return;
            }
            if (initialPassword.length < 12 && process.env.NODE_ENV === "production") {
                throw new Error("ADMIN_PASSWORD must be at least 12 characters in production.");
            }
            const hashed = await hashPassword(initialPassword);
            userQueries.create("System Administrator", "admin@qrattend.com", hashed, "Headquarters", "admin");
            console.log("  ★ Seeded initial administrator: admin@qrattend.com");
        }
    } catch (err) {
        console.error("Admin seed error:", err);
    }
}
seedDefaultAdmin();

// ─── Security & Middleware ─────────────────────────────────

app.use(helmet({
    contentSecurityPolicy: {
        directives: {
            defaultSrc: ["'self'"],
            scriptSrc: [
                "'self'",
                "'unsafe-inline'",
                "https://cdnjs.cloudflare.com",
                "https://unpkg.com",
                "https://cdn.jsdelivr.net"
            ],
            styleSrc: ["'self'", "'unsafe-inline'", "https://fonts.googleapis.com"],
            fontSrc: ["'self'", "https://fonts.gstatic.com"],
            imgSrc: ["'self'", "data:", "blob:"],
            connectSrc: ["'self'", "https://cdn.jsdelivr.net"],
            mediaSrc: ["'self'", "blob:"],
            workerSrc: ["'self'", "blob:"]
        }
    }
}));

app.use(cors({ origin: false }));
app.use(express.json({ limit: "25mb" }));
app.use(express.urlencoded({ extended: false, limit: "25mb" }));

// Session
const isProduction = process.env.NODE_ENV === "production";
if (isProduction && !process.env.SESSION_SECRET) {
    throw new Error("SESSION_SECRET must be configured in production.");
}
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(48).toString("hex");

if (isProduction) {
    app.set("trust proxy", 1);
}

// Persist sessions in SQLite instead of express-session's in-memory default.
// This survives restarts and avoids MemoryStore leaks in production.
class SQLiteSessionStore extends session.Store {
    constructor() {
        super();
        const sessionDbPath = process.env.DB_PATH || path.join(__dirname, "qrattend.db");
        this.db = new DatabaseSync(sessionDbPath);
        this.db.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
        this.db.exec(`CREATE TABLE IF NOT EXISTS app_sessions (
            sid TEXT PRIMARY KEY,
            expires_at INTEGER NOT NULL,
            data TEXT NOT NULL
        )`);
        this.getStatement = this.db.prepare("SELECT expires_at, data FROM app_sessions WHERE sid = ?");
        this.setStatement = this.db.prepare(`INSERT INTO app_sessions (sid, expires_at, data)
            VALUES (?, ?, ?) ON CONFLICT(sid) DO UPDATE SET expires_at = excluded.expires_at, data = excluded.data`);
        this.deleteStatement = this.db.prepare("DELETE FROM app_sessions WHERE sid = ?");
        this.touchStatement = this.db.prepare("UPDATE app_sessions SET expires_at = ? WHERE sid = ?");
        this.cleanupStatement = this.db.prepare("DELETE FROM app_sessions WHERE expires_at <= ?");
        this.cleanupStatement.run(Date.now());
    }
    get(sid, callback) {
        try {
            const row = this.getStatement.get(sid);
            if (!row) return callback(null, null);
            if (row.expires_at <= Date.now()) {
                this.deleteStatement.run(sid);
                return callback(null, null);
            }
            callback(null, JSON.parse(row.data));
        } catch (err) { callback(err); }
    }
    set(sid, sess, callback) {
        try {
            const expiresAt = sess.cookie && sess.cookie.expires
                ? new Date(sess.cookie.expires).getTime()
                : Date.now() + (sess.cookie?.maxAge || 86400000);
            this.setStatement.run(sid, expiresAt, JSON.stringify(sess));
            callback?.(null);
        } catch (err) { callback?.(err); }
    }
    destroy(sid, callback) {
        try { this.deleteStatement.run(sid); callback?.(null); }
        catch (err) { callback?.(err); }
    }
    touch(sid, sess, callback) {
        try {
            const expiresAt = sess.cookie && sess.cookie.expires
                ? new Date(sess.cookie.expires).getTime()
                : Date.now() + (sess.cookie?.maxAge || 86400000);
            this.touchStatement.run(expiresAt, sid);
            callback?.(null);
        } catch (err) { callback?.(err); }
    }
    close() { this.db.close(); }
}
const sessionStore = new SQLiteSessionStore();

app.use(session({
    store: sessionStore,
    secret: SESSION_SECRET,
    resave: false,
    saveUninitialized: false,
    name: "qr_sid",
    cookie: {
        httpOnly: true,
        secure: isProduction && process.env.COOKIE_INSECURE !== "true",
        sameSite: "lax",
        maxAge: 24 * 60 * 60 * 1000 // 24 hours
    }
}));

// Rate limiters
const authLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 60,
    message: { error: "Too many attempts. Try again in 15 minutes." }
});

const apiLimiter = rateLimit({
    windowMs: 1 * 60 * 1000,
    max: 300,
    message: { error: "Too many requests. Slow down." }
});

// Static files
app.use(express.static(path.join(__dirname, "public")));

// ─── Auth Middleware ───────────────────────────────────────

function requireAuth(req, res, next) {
    if (!req.session.userId) {
        return res.status(401).json({ error: "Please log in first." });
    }
    next();
}

function requireAdmin(req, res, next) {
    if (!req.session.userId) {
        return res.status(401).json({ error: "Please log in first." });
    }
    const user = userQueries.findById(req.session.userId);
    if (!user || user.role !== "admin") {
        return res.status(403).json({ error: "Access denied. Administrator privileges required." });
    }
    req.currentUser = user;
    next();
}

// ─── Helpers ───────────────────────────────────────────────

function todayDate() {
    const d = new Date();
    return [
        d.getFullYear(),
        String(d.getMonth() + 1).padStart(2, "0"),
        String(d.getDate()).padStart(2, "0")
    ].join("-");
}

function timeNow() {
    return new Date().toLocaleTimeString([], {
        hour: "2-digit",
        minute: "2-digit",
        second: "2-digit"
    });
}

function validateEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

// =============================================
// AUTH ROUTES
// =============================================

app.post("/api/auth/register", authLimiter, async (req, res) => {
    try {
        const { name, email, password, institution, role } = req.body;

        if (!name || !email || !password) {
            return res.status(400).json({ error: "Name, email and password are required." });
        }

        if (name.length < 2 || name.length > 100) {
            return res.status(400).json({ error: "Name must be 2–100 characters." });
        }

        if (!validateEmail(email)) {
            return res.status(400).json({ error: "Enter a valid email address." });
        }

        if (password.length < 6) {
            return res.status(400).json({ error: "Password must be at least 6 characters." });
        }

        if (password.length > 128) {
            return res.status(400).json({ error: "Password is too long." });
        }

        // Public self-registration must never grant administrator privileges.
        // Admin accounts are bootstrapped by the server or promoted by an existing admin.
        const assignedRole = "teacher";

        const existing = userQueries.findByEmail(email.trim().toLowerCase());
        if (existing) {
            return res.status(409).json({ error: "An account with this email already exists." });
        }

        const hashed = await hashPassword(password);
        const result = userQueries.create(
            name.trim(),
            email.trim().toLowerCase(),
            hashed,
            (institution || "").trim(),
            assignedRole
        );

        req.session.userId = result.lastInsertRowid;

        const user = userQueries.findById(result.lastInsertRowid);
        res.status(201).json({ message: "Account created!", user });

    } catch (err) {
        console.error("Register error:", err);
        res.status(500).json({ error: "Registration failed. Try again." });
    }
});

app.post("/api/auth/login", authLimiter, async (req, res) => {
    try {
        const { email, password } = req.body;

        if (!email || !password) {
            return res.status(400).json({ error: "Email and password are required." });
        }

        const user = userQueries.findByEmail(email.trim().toLowerCase());
        if (!user) {
            return res.status(401).json({ error: "Invalid email or password." });
        }

        const match = await verifyPassword(password, user.password);
        if (!match) {
            return res.status(401).json({ error: "Invalid email or password." });
        }

        req.session.userId = user.id;

        const safeUser = userQueries.findById(user.id);
        res.json({ message: "Welcome back!", user: safeUser });

    } catch (err) {
        console.error("Login error:", err);
        res.status(500).json({ error: "Login failed. Try again." });
    }
});

app.post("/api/auth/logout", (req, res) => {
    req.session.destroy(err => {
        if (err) {
            return res.status(500).json({ error: "Logout failed." });
        }
        res.clearCookie("qr_sid");
        res.json({ message: "Logged out." });
    });
});

app.get("/api/auth/me", requireAuth, (req, res) => {
    const user = userQueries.findById(req.session.userId);
    if (!user) {
        req.session.destroy(() => { });
        return res.status(401).json({ error: "Session expired." });
    }
    res.json({ user });
});

app.put("/api/auth/profile", requireAuth, (req, res) => {
    const { name, institution } = req.body;
    if (!name || name.length < 2) {
        return res.status(400).json({ error: "Name is required." });
    }
    userQueries.updateProfile(req.session.userId, name.trim(), (institution || "").trim());
    const user = userQueries.findById(req.session.userId);
    res.json({ message: "Profile updated.", user });
});

// =============================================
// STUDENT ROUTES (with Face Data Support)
// =============================================

app.get("/api/students", apiLimiter, requireAuth, (req, res) => {
    const students = studentQueries.listAll(req.session.userId);
    const date = req.query.date || todayDate();

    const enriched = students.map(s => {
        const attendanceRecord = attendanceQueries.isPresent(s.id, date);
        const totalCount = attendanceQueries.getStudentCount(s.id);
        return {
            ...s,
            presentToday: !!attendanceRecord,
            attendanceTime: attendanceRecord ? attendanceRecord.time : null,
            attendanceMethod: attendanceRecord ? attendanceRecord.method : null,
            attendanceCount: totalCount
        };
    });

    res.json({ students: enriched });
});

// Returns student descriptors for teacher's face recognition camera
app.get("/api/students/face-descriptors", apiLimiter, requireAuth, (req, res) => {
    const students = studentQueries.listWithFaceDescriptors(req.session.userId);
    res.json({ students });
});

app.post("/api/students", apiLimiter, requireAuth, (req, res) => {
    const { name, roll, department, photo, faceDescriptor } = req.body;

    if (!name || !roll) {
        return res.status(400).json({ error: "Student name and roll number are required." });
    }

    if (name.length > 100 || roll.length > 40) {
        return res.status(400).json({ error: "Name or roll number is too long." });
    }

    const cleanRollStr = String(roll).trim().toUpperCase();
    const existing = studentQueries.findByRoll(req.session.userId, cleanRollStr);
    if (existing) {
        return res.json({
            message: "Student already registered.",
            student: existing,
            existing: true
        });
    }

    const descStr = typeof faceDescriptor === "string"
        ? faceDescriptor
        : (faceDescriptor ? JSON.stringify(faceDescriptor) : "");

    try {
        const result = studentQueries.create(
            req.session.userId,
            name.trim(),
            cleanRollStr,
            (department || "").trim(),
            photo || "",
            descStr
        );
        const student = studentQueries.findById(result.lastInsertRowid, req.session.userId);
        res.status(201).json({ message: "Student registered successfully!", student });
    } catch (err) {
        console.error("Student create error:", err);
        res.status(500).json({ error: "Failed to register student." });
    }
});

// Update/Enroll Face for an existing student
app.put("/api/students/:id/face", apiLimiter, requireAuth, (req, res) => {
    const id = parseInt(req.params.id, 10);
    const { photo, faceDescriptor } = req.body;

    if (!faceDescriptor) {
        return res.status(400).json({ error: "Face descriptor vector is required." });
    }

    const student = studentQueries.findById(id, req.session.userId);
    if (!student) {
        return res.status(404).json({ error: "Student not found." });
    }

    const descStr = typeof faceDescriptor === "string"
        ? faceDescriptor
        : JSON.stringify(faceDescriptor);

    studentQueries.updateFace(
        id,
        req.session.userId,
        photo || "",
        descStr
    );

    res.json({ message: `Face biometric enrolled for ${student.name}!` });
});

app.delete("/api/students/:id", apiLimiter, requireAuth, (req, res) => {
    const id = parseInt(req.params.id, 10);
    if (isNaN(id)) {
        return res.status(400).json({ error: "Invalid student ID." });
    }

    const student = studentQueries.findById(id, req.session.userId);
    if (!student) {
        return res.status(404).json({ error: "Student not found." });
    }

    studentQueries.remove(id, req.session.userId);
    res.json({ message: `Removed ${student.name}.` });
});

// =============================================
// ATTENDANCE ROUTES (QR & Face Recognition)
// =============================================

app.get("/api/attendance", apiLimiter, requireAuth, (req, res) => {
    const date = req.query.date || todayDate();
    const records = attendanceQueries.getByDate(req.session.userId, date);
    res.json({ records, date });
});

app.get("/api/attendance/history", apiLimiter, requireAuth, (req, res) => {
    const limit = Math.min(parseInt(req.query.limit, 10) || 50, 500);
    const records = attendanceQueries.getHistory(req.session.userId, limit);
    const dates = attendanceQueries.getDatesForUser(req.session.userId);
    res.json({ records, dates });
});

// Standard attendance marking (supports QR and manual)
app.post("/api/attendance", apiLimiter, requireAuth, (req, res) => {
    const { roll, method } = req.body;

    if (!roll) {
        return res.status(400).json({ error: "Roll number is required." });
    }

    const cleanRollStr = String(roll).trim().toUpperCase();
    const student = studentQueries.findByRoll(req.session.userId, cleanRollStr);
    if (!student) {
        return res.status(404).json({ error: "Student is not registered." });
    }

    const date = todayDate();
    const already = attendanceQueries.isPresent(student.id, date);
    if (already) {
        return res.status(409).json({
            error: `${student.name} is already marked present today (at ${already.time}).`
        });
    }

    attendanceQueries.mark(student.id, req.session.userId, date, timeNow(), method || "QR");

    res.json({ message: `Attendance marked via ${method || "QR"}: ${student.name}`, student });
});

// Mark attendance directly via Face Recognition
app.post("/api/attendance/face", apiLimiter, requireAuth, (req, res) => {
    const { studentId, roll } = req.body;

    let student;
    if (studentId) {
        student = studentQueries.findById(studentId, req.session.userId);
    } else if (roll) {
        const cleanRollStr = String(roll).trim().toUpperCase();
        student = studentQueries.findByRoll(req.session.userId, cleanRollStr);
    }

    if (!student) {
        return res.status(404).json({ error: "Student not identified in this class." });
    }

    const date = todayDate();
    const already = attendanceQueries.isPresent(student.id, date);
    if (already) {
        return res.status(409).json({
            error: `${student.name} is already marked present today (at ${already.time}).`
        });
    }

    const time = timeNow();
    attendanceQueries.mark(student.id, req.session.userId, date, time, "Face");

    res.json({
        message: `Face Verified! ${student.name} marked Present.`,
        student: { id: student.id, name: student.name, roll: student.roll },
        time
    });
});

app.delete("/api/attendance/today", apiLimiter, requireAuth, (req, res) => {
    const date = todayDate();
    const result = attendanceQueries.clearByDate(req.session.userId, date);
    res.json({ message: "Today's attendance cleared.", removed: result.changes });
});

app.get("/api/attendance/export", apiLimiter, requireAuth, (req, res) => {
    const date = req.query.date || todayDate();
    const records = attendanceQueries.getByDate(req.session.userId, date);

    if (records.length === 0) {
        return res.status(404).json({ error: "No records to export for this date." });
    }

    const header = "Roll Number,Student Name,Department,Date,Time,Status,Method\n";
    const rows = records.map(r =>
        [r.roll, r.student_name, r.department || "", r.date, r.time, r.status, r.method || "QR"]
            .map(v => `"${String(v).replace(/"/g, '""')}"`)
            .join(",")
    ).join("\n");

    const csv = "\uFEFF" + header + rows;

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="attendance_${date}.csv"`);
    res.send(csv);
});

// =============================================
// TEACHER STATS
// =============================================

app.get("/api/stats", apiLimiter, requireAuth, (req, res) => {
    const date = req.query.date || todayDate();
    const stats = getDashboardStats(req.session.userId, date);
    res.json(stats);
});

// =============================================
// ADMINISTRATOR ROUTES (System-Wide Management)
// =============================================

app.get("/api/admin/stats", apiLimiter, requireAdmin, (req, res) => {
    const date = req.query.date || todayDate();
    const stats = adminQueries.getGlobalStats(date);
    res.json(stats);
});

app.get("/api/admin/users", apiLimiter, requireAdmin, (req, res) => {
    const users = adminQueries.listAllUsers();
    res.json({ users });
});

app.put("/api/admin/users/:id/role", apiLimiter, requireAdmin, (req, res) => {
    const id = parseInt(req.params.id, 10);
    const { role } = req.body;

    if (!["admin", "teacher"].includes(role)) {
        return res.status(400).json({ error: "Role must be 'admin' or 'teacher'." });
    }

    if (id === req.session.userId) {
        return res.status(400).json({ error: "You cannot change your own role." });
    }

    adminQueries.setUserRole(id, role);
    res.json({ message: "User role updated successfully." });
});

app.delete("/api/admin/users/:id", apiLimiter, requireAdmin, (req, res) => {
    const id = parseInt(req.params.id, 10);

    if (id === req.session.userId) {
        return res.status(400).json({ error: "You cannot delete your own admin account." });
    }

    adminQueries.deleteUser(id);
    res.json({ message: "User account and associated records deleted." });
});

app.get("/api/admin/students", apiLimiter, requireAdmin, (req, res) => {
    const students = adminQueries.listAllStudentsGlobal();
    res.json({ students });
});

app.get("/api/admin/attendance", apiLimiter, requireAdmin, (req, res) => {
    const date = req.query.date || todayDate();
    const limit = parseInt(req.query.limit, 10) || 100;
    const records = adminQueries.getGlobalAttendance(date, limit);
    res.json({ records, date });
});

app.get("/api/admin/attendance/export", apiLimiter, requireAdmin, (req, res) => {
    const date = req.query.date || todayDate();
    const records = adminQueries.getGlobalAttendance(date, 5000);

    if (records.length === 0) {
        return res.status(404).json({ error: "No records to export for this date." });
    }

    const header = "Roll Number,Student Name,Department,Instructor,Instructor Email,Date,Time,Status,Method\n";
    const rows = records.map(r =>
        [r.roll, r.student_name, r.department || "", r.instructor_name, r.instructor_email, r.date, r.time, r.status, r.method || "QR"]
            .map(v => `"${String(v).replace(/"/g, '""')}"`)
            .join(",")
    ).join("\n");

    const csv = "\uFEFF" + header + rows;

    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="master_attendance_${date}.csv"`);
    res.send(csv);
});

app.delete("/api/admin/attendance/today", apiLimiter, requireAdmin, (req, res) => {
    const date = todayDate();
    const result = adminQueries.clearGlobalAttendanceToday(date);
    res.json({ message: "All attendance records for today cleared across the system.", removed: result.changes });
});

// =============================================
// PAGE ROUTING & REDIRECTS
// =============================================

app.get("/", (req, res) => {
    if (req.session.userId) {
        const user = userQueries.findById(req.session.userId);
        if (user && user.role === "admin") {
            return res.redirect("/admin.html");
        }
        return res.redirect("/dashboard.html");
    }
    res.sendFile(path.join(__dirname, "public", "index.html"));
});

// ─── Start Server ──────────────────────────────────────────

const server = app.listen(PORT, () => {
    console.log(`\n  ╔═════════════════════════════════════════════════════╗`);
    console.log(`  ║   QR Attend (Dual QR & Face Recognition Server)     ║`);
    console.log(`  ║   URL: http://localhost:${PORT}                        ║`);
    console.log(`  ║   Admin account: configure ADMIN_PASSWORD on first run ║`);
    console.log(`  ╚═════════════════════════════════════════════════════╝\n`);
});

process.on("SIGINT", () => {
    console.log("\nShutting down...");
    closeDb();
    sessionStore.close();
    server.close(() => process.exit(0));
});

process.on("SIGTERM", () => {
    closeDb();
    sessionStore.close();
    server.close(() => process.exit(0));
});
