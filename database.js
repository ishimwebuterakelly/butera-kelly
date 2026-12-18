"use strict";

const { DatabaseSync } = require("node:sqlite");
const path = require("path");
const fs = require("node:fs");

const DB_PATH = process.env.DB_PATH || path.join(__dirname, "qrattend.db");

let db;

function getDb() {
    if (!db) {
        const dbDir = path.dirname(DB_PATH);
        if (!fs.existsSync(dbDir)) {
            fs.mkdirSync(dbDir, { recursive: true });
        }
        db = new DatabaseSync(DB_PATH);
        db.exec("PRAGMA journal_mode = WAL;");
        db.exec("PRAGMA foreign_keys = ON;");
        initTables();
    }
    return db;
}

function initTables() {
    db.exec(`
        CREATE TABLE IF NOT EXISTS users (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            name        TEXT    NOT NULL,
            email       TEXT    NOT NULL UNIQUE COLLATE NOCASE,
            password    TEXT    NOT NULL,
            role        TEXT    NOT NULL DEFAULT 'teacher',
            institution TEXT    DEFAULT '',
            created_at  TEXT    NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS students (
            id              INTEGER PRIMARY KEY AUTOINCREMENT,
            user_id         INTEGER NOT NULL,
            name            TEXT    NOT NULL,
            roll            TEXT    NOT NULL,
            department      TEXT    DEFAULT '',
            photo           TEXT    DEFAULT '',
            face_descriptor TEXT    DEFAULT '',
            created_at      TEXT    NOT NULL DEFAULT (datetime('now')),
            FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
            UNIQUE(user_id, roll)
        );

        CREATE TABLE IF NOT EXISTS attendance (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            student_id  INTEGER NOT NULL,
            user_id     INTEGER NOT NULL,
            date        TEXT    NOT NULL,
            time        TEXT    NOT NULL,
            status      TEXT    NOT NULL DEFAULT 'Present',
            method      TEXT    NOT NULL DEFAULT 'QR',
            FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
            FOREIGN KEY (user_id)    REFERENCES users(id)    ON DELETE CASCADE,
            UNIQUE(student_id, date)
        );

        CREATE INDEX IF NOT EXISTS idx_students_user    ON students(user_id);
        CREATE INDEX IF NOT EXISTS idx_attendance_user   ON attendance(user_id);
        CREATE INDEX IF NOT EXISTS idx_attendance_date   ON attendance(date);
        CREATE INDEX IF NOT EXISTS idx_attendance_student ON attendance(student_id);
    `);

    // Safe column migrations in case tables were previously created without these columns
    try { db.exec("ALTER TABLE students ADD COLUMN photo TEXT DEFAULT '';"); } catch (_) {}
    try { db.exec("ALTER TABLE students ADD COLUMN face_descriptor TEXT DEFAULT '';"); } catch (_) {}
    try { db.exec("ALTER TABLE attendance ADD COLUMN method TEXT DEFAULT 'QR';"); } catch (_) {}
}

function cleanRoll(val) {
    return String(val || "").trim().toUpperCase();
}

// ─── User queries ──────────────────────────────────────────

const userQueries = {
    create(name, email, hashedPassword, institution = "", role = "teacher") {
        const stmt = getDb().prepare(`
            INSERT INTO users (name, email, password, institution, role)
            VALUES (?, ?, ?, ?, ?)
        `);
        return stmt.run(name.trim(), email.trim().toLowerCase(), hashedPassword, institution.trim(), role);
    },

    findByEmail(email) {
        return getDb().prepare("SELECT * FROM users WHERE email = ?").get(String(email || "").trim().toLowerCase());
    },

    findById(id) {
        return getDb().prepare(
            "SELECT id, name, email, role, institution, created_at FROM users WHERE id = ?"
        ).get(Number(id));
    },

    updateProfile(id, name, institution) {
        return getDb().prepare(
            "UPDATE users SET name = ?, institution = ? WHERE id = ?"
        ).run(name.trim(), (institution || "").trim(), Number(id));
    },

    updatePassword(id, hashedPassword) {
        return getDb().prepare(
            "UPDATE users SET password = ? WHERE id = ?"
        ).run(hashedPassword, Number(id));
    }
};

// ─── Student queries ───────────────────────────────────────

const studentQueries = {
    create(userId, name, roll, department = "", photo = "", faceDescriptor = "") {
        const stmt = getDb().prepare(`
            INSERT INTO students (user_id, name, roll, department, photo, face_descriptor)
            VALUES (?, ?, ?, ?, ?, ?)
        `);
        return stmt.run(
            Number(userId),
            name.trim(),
            cleanRoll(roll),
            (department || "").trim(),
            photo || "",
            faceDescriptor || ""
        );
    },

    updateFace(id, userId, photo, faceDescriptor) {
        return getDb().prepare(`
            UPDATE students SET photo = ?, face_descriptor = ?
            WHERE id = ? AND user_id = ?
        `).run(photo || "", faceDescriptor || "", Number(id), Number(userId));
    },

    findByRoll(userId, roll) {
        return getDb().prepare(
            "SELECT * FROM students WHERE user_id = ? AND roll = ?"
        ).get(Number(userId), cleanRoll(roll));
    },

    findById(id, userId) {
        return getDb().prepare(
            "SELECT * FROM students WHERE id = ? AND user_id = ?"
        ).get(Number(id), Number(userId));
    },

    listAll(userId) {
        return getDb().prepare(`
            SELECT id, user_id, name, roll, department, photo,
                   (face_descriptor IS NOT NULL AND face_descriptor != '' AND face_descriptor != 'null') as has_face,
                   created_at
            FROM students
            WHERE user_id = ?
            ORDER BY roll ASC
        `).all(Number(userId));
    },

    listWithFaceDescriptors(userId) {
        return getDb().prepare(`
            SELECT id, name, roll, photo, face_descriptor
            FROM students
            WHERE user_id = ? AND face_descriptor IS NOT NULL AND face_descriptor != '' AND face_descriptor != 'null'
        `).all(Number(userId));
    },

    remove(id, userId) {
        return getDb().prepare(
            "DELETE FROM students WHERE id = ? AND user_id = ?"
        ).run(Number(id), Number(userId));
    },

    count(userId) {
        const row = getDb().prepare(
            "SELECT COUNT(*) as total FROM students WHERE user_id = ?"
        ).get(Number(userId));
        return row ? row.total : 0;
    }
};

// ─── Attendance queries ────────────────────────────────────

const attendanceQueries = {
    mark(studentId, userId, date, time, method = "QR") {
        const stmt = getDb().prepare(`
            INSERT OR IGNORE INTO attendance (student_id, user_id, date, time, status, method)
            VALUES (?, ?, ?, ?, 'Present', ?)
        `);
        return stmt.run(Number(studentId), Number(userId), date, time, method);
    },

    getByDate(userId, date) {
        return getDb().prepare(`
            SELECT a.id, a.date, a.time, a.status, a.method,
                   s.name AS student_name, s.roll, s.department, s.photo
            FROM attendance a
            JOIN students s ON a.student_id = s.id
            WHERE a.user_id = ? AND a.date = ?
            ORDER BY a.time DESC
        `).all(Number(userId), date);
    },

    getHistory(userId, limit = 50) {
        return getDb().prepare(`
            SELECT a.id, a.date, a.time, a.status, a.method,
                   s.name AS student_name, s.roll
            FROM attendance a
            JOIN students s ON a.student_id = s.id
            WHERE a.user_id = ?
            ORDER BY a.date DESC, a.time DESC
            LIMIT ?
        `).all(Number(userId), limit);
    },

    clearByDate(userId, date) {
        return getDb().prepare(
            "DELETE FROM attendance WHERE user_id = ? AND date = ?"
        ).run(Number(userId), date);
    },

    countByDate(userId, date) {
        const row = getDb().prepare(
            "SELECT COUNT(DISTINCT student_id) as present FROM attendance WHERE user_id = ? AND date = ?"
        ).get(Number(userId), date);
        return row ? row.present : 0;
    },

    totalCheckins(userId) {
        const row = getDb().prepare(
            "SELECT COUNT(*) as total FROM attendance WHERE user_id = ?"
        ).get(Number(userId));
        return row ? row.total : 0;
    },

    isPresent(studentId, date) {
        return getDb().prepare(
            "SELECT id, time, method FROM attendance WHERE student_id = ? AND date = ?"
        ).get(Number(studentId), date);
    },

    getStudentCount(studentId) {
        const row = getDb().prepare(
            "SELECT COUNT(*) as cnt FROM attendance WHERE student_id = ?"
        ).get(Number(studentId));
        return row ? row.cnt : 0;
    },

    getDatesForUser(userId) {
        return getDb().prepare(
            "SELECT DISTINCT date FROM attendance WHERE user_id = ? ORDER BY date DESC LIMIT 60"
        ).all(Number(userId)).map(r => r.date);
    }
};

// ─── Admin Queries (System-wide) ───────────────────────────

const adminQueries = {
    getGlobalStats(date) {
        const totalUsers = getDb().prepare("SELECT COUNT(*) as count FROM users").get().count;
        const totalTeachers = getDb().prepare("SELECT COUNT(*) as count FROM users WHERE role = 'teacher'").get().count;
        const totalAdmins = getDb().prepare("SELECT COUNT(*) as count FROM users WHERE role = 'admin'").get().count;
        const totalStudents = getDb().prepare("SELECT COUNT(*) as count FROM students").get().count;
        const totalFaces = getDb().prepare("SELECT COUNT(*) as count FROM students WHERE face_descriptor IS NOT NULL AND face_descriptor != '' AND face_descriptor != 'null'").get().count;
        const totalAttendance = getDb().prepare("SELECT COUNT(*) as count FROM attendance").get().count;
        const presentToday = getDb().prepare("SELECT COUNT(DISTINCT student_id) as count FROM attendance WHERE date = ?").get(date).count;
        const rate = totalStudents > 0 ? Math.round((presentToday / totalStudents) * 100) : 0;

        return {
            totalUsers,
            totalTeachers,
            totalAdmins,
            totalStudents,
            totalFaces,
            totalAttendance,
            presentToday,
            rate
        };
    },

    listAllUsers() {
        return getDb().prepare(`
            SELECT u.id, u.name, u.email, u.role, u.institution, u.created_at,
                   (SELECT COUNT(*) FROM students s WHERE s.user_id = u.id) AS student_count,
                   (SELECT COUNT(*) FROM attendance a WHERE a.user_id = u.id) AS attendance_count
            FROM users u
            ORDER BY u.created_at DESC
        `).all();
    },

    setUserRole(userId, newRole) {
        return getDb().prepare("UPDATE users SET role = ? WHERE id = ?").run(newRole, Number(userId));
    },

    deleteUser(userId) {
        return getDb().prepare("DELETE FROM users WHERE id = ?").run(Number(userId));
    },

    listAllStudentsGlobal() {
        return getDb().prepare(`
            SELECT s.id, s.name, s.roll, s.department, s.photo,
                   (s.face_descriptor IS NOT NULL AND s.face_descriptor != '' AND s.face_descriptor != 'null') as has_face,
                   s.created_at,
                   u.name AS instructor_name, u.email AS instructor_email
            FROM students s
            JOIN users u ON s.user_id = u.id
            ORDER BY s.roll ASC
        `).all();
    },

    getGlobalAttendance(date, limit = 100) {
        return getDb().prepare(`
            SELECT a.id, a.date, a.time, a.status, a.method,
                   s.name AS student_name, s.roll, s.department,
                   u.name AS instructor_name, u.email AS instructor_email
            FROM attendance a
            JOIN students s ON a.student_id = s.id
            JOIN users u ON a.user_id = u.id
            WHERE a.date = ?
            ORDER BY a.time DESC
            LIMIT ?
        `).all(date, limit);
    },

    clearGlobalAttendanceToday(date) {
        return getDb().prepare("DELETE FROM attendance WHERE date = ?").run(date);
    }
};

// ─── Dashboard stats ──────────────────────────────────────

function getDashboardStats(userId, date) {
    const totalStudents = studentQueries.count(userId);
    const presentToday = attendanceQueries.countByDate(userId, date);
    const totalCheckins = attendanceQueries.totalCheckins(userId);
    const rate = totalStudents > 0 ? Math.round((presentToday / totalStudents) * 100) : 0;

    return { totalStudents, presentToday, totalCheckins, rate };
}

function closeDb() {
    if (db) {
        db.close();
        db = null;
    }
}

module.exports = {
    getDb,
    closeDb,
    userQueries,
    studentQueries,
    attendanceQueries,
    adminQueries,
    getDashboardStats
};
