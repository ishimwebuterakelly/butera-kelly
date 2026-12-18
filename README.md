# 🎓 QR Attend — Smart Student Attendance Management System

[![Node.js Version](https://img.shields.io/badge/Node.js-%3E%3D22.5.0-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![Database](https://img.shields.io/badge/Database-SQLite%20(node%3Asqlite)-003B57?logo=sqlite&logoColor=white)](https://sqlite.org/)
[![AI Models](https://img.shields.io/badge/Face%20AI-face--api.js%20(TensorFlow.js)-FF6F00?logo=tensorflow&logoColor=white)](https://github.com/vladmandic/face-api)
[![License](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Security](https://img.shields.io/badge/Security-Helmet%20%7C%20Scrypt%20%7C%20RateLimit-success)]()

**QR Attend** is an enterprise-grade, full-stack attendance management platform built with modern Node.js, native SQLite, client-side neural network biometrics, and cryptographic security. It provides strict role separation between **Administrators** and **Instructors**, paired with dual attendance engines: **Real-Time Face Recognition** and **High-Density QR Code Badging**.

---

## 📑 Table of Contents

- [🌟 Features & Capabilities](#-features--capabilities)
- [🛡️ Role-Based Access Control (Admin vs. Instructor)](#️-role-based-access-control-admin-vs-instructor)
- [👤 Real-Time AI Face Recognition Attendance](#-real-time-ai-face-recognition-attendance)
- [▦ QR Badge Engine](#-qr-badge-engine)
- [🔑 Default Testing Accounts](#-default-testing-accounts)
- [🏃 Local Setup & Development](#-local-setup--development)
- [🌐 Live Hosting & Deployment Guide](#-live-hosting--deployment-guide)
  - [Crucial: Camera & HTTPS Requirement](#crucial-camera--https-requirement)
  - [Option A: Render.com (Recommended & Easiest)](#option-a-rendercom-recommended--easiest)
  - [Option B: Railway.app (1-Click Persistent Volume)](#option-b-railwayapp-1-click-persistent-volume)
  - [Option C: Fly.io (Docker + Volumes)](#option-c-flyio-docker--volumes)
  - [Option D: Linux VPS (Ubuntu + PM2 + Nginx + Let's Encrypt)](#option-d-linux-vps-ubuntu--pm2--nginx--lets-encrypt)
  - [Option E: Docker & Docker Compose](#option-e-docker--docker-compose)
- [⚙️ Environment Variables](#️-environment-variables)
- [📡 REST API Reference](#-rest-api-reference)
- [📂 Project Structure](#-project-structure)
- [🗄️ Database Architecture](#️-database-architecture)
- [❓ Troubleshooting & FAQ](#-troubleshooting--faq)

---

## 🌟 Features & Capabilities

- **Zero External Addon Failures**: Built with Node.js 24 native built-in `node:sqlite` (`DatabaseSync`) and `node:crypto` (`scrypt` + `timingSafeEqual`). No Python or Visual C++ compilation tools required on Windows, macOS, or Linux.
- **Offline-First Neural Network**: Bundled `@vladmandic/face-api` runtime and full local model weights (`TinyFaceDetector`, `FaceLandmark68Net`, `FaceRecognitionNet`). Works 100% offline without CDN reliance.
- **Real-Time Multi-Modal Attendance**: Switch seamlessly between live camera QR scanning, drag-and-drop QR image decoding, and real-time facial biometric matching.
- **Enterprise Security**: Production Helmet CSP rules, CORS lockdown, session fixation defense, dual rate-limiters (auth + API), and scrypt password hashing with unique salts.
- **Responsive UI & Themes**: Clean dashboard layout with Light/Dark mode toggling (`Alt+T`), printable badges, and student avatar generation.

---

## 🛡️ Role-Based Access Control (Admin vs. Instructor)

| Capability | 👨‍🏫 Instructor / Teacher (`/dashboard.html`) | 🛡️ Administrator (`/admin.html`) |
|---|---|---|
| **Primary Scope** | Private Classroom Workspace | System-Wide Institution Governance |
| **Student Roster** | Manage only their own classroom students | Master directory across all teachers & classes |
| **Attendance Taking** | Live Camera Scanner (Face + QR modes) | Real-time global attendance feed across all teachers |
| **Biometrics** | Capture & enroll student face vectors | Monitor institution-wide biometric enrollment status |
| **User Administration** | Manage own profile & credentials | Promote/demote roles (`teacher` ↔ `admin`), delete accounts |
| **Data Exports** | Export classroom attendance CSV | Export institution-wide master CSV audit report |
| **Class Reset** | Clear today's classroom records | System-wide master clear for the entire school |
| **Mode Switching** | Classroom dashboard only | Dedicated toggle to switch between Admin and Teacher views |

---

## 👤 Real-Time AI Face Recognition Attendance

The face recognition engine operates client-side inside the browser using WebAssembly and WebGL:

1. **Biometric Enrollment**:
   - **Webcam Snapshot**: Capture student photos directly in the registration modal. Automatically aligns the face, extracts the 128-float vector descriptor, and crops an avatar thumbnail.
   - **Photo Upload**: Upload portrait images (`.jpg`, `.png`, `.webp`) to extract facial landmarks and biometric descriptors.
   - **Roster Enrollment**: Existing students can have their face enrolled at any time by clicking the **"📸 Face"** button on their row.
2. **Classroom Live Scanner**:
   - Switch the scanner to **[ 👤 Face Recognition Mode ]**.
   - The scanner continuously detects faces at ~30 FPS, computes descriptors, and compares them against enrolled students using Euclidean distance matching (`faceapi.FaceMatcher`).
   - Renders animated tracking bounding boxes, student names, roll numbers, and live match confidence percentages (e.g., `Sarah Connor (CS101) - 96%`).
   - Automatically marks attendance with an audible confirmation chime and a 4-second anti-repetition debounce lock.

---

## ▦ QR Badge Engine

- **High-Density Vector Badges**: Generates error-corrected (`Level H`) QR codes encoding clean student identity payloads.
- **Downloadable Badges**: Download individual student badges formatted with school branding and metadata.
- **Dual Capture Methods**:
  - **Live Camera**: Front and rear camera scanning with auto-lock against double-scans.
  - **File Reader Dropzone**: Drag and drop any saved badge photo or scan files directly.

---

## 🔑 Default Testing Accounts

| Role | Email | Password | Access URL |
|---|---|---|---|
| **Administrator (local development only)** | `admin@qrattend.com` | `admin123` | [http://localhost:3000/admin.html](http://localhost:3000/admin.html) |
| **Instructor** | Register on `/` (Create account) | *Your password* | [http://localhost:3000/dashboard.html](http://localhost:3000/dashboard.html) |

---

## 🏃 Local Setup & Development

### Prerequisites
- **Node.js**: `v22.5.0` or higher (`v24.x` recommended)  
  *Verify via: `node --version`*

### 1. Install Dependencies
```bash
npm install
```

### 2. Start the Application
```bash
npm start
```

Or run with automatic file-watching during development:
```bash
npm run dev
```

Open your browser to: **`http://localhost:3000`**

---

## 🌐 Live Hosting & Deployment Guide

### Crucial: Camera & HTTPS Requirement
> [!IMPORTANT]
> Modern web browsers (Google Chrome, Apple Safari, Mozilla Firefox, Microsoft Edge) **strictly disable webcam/camera access** (`navigator.mediaDevices.getUserMedia`) over unencrypted HTTP (except on `localhost`).
> When deploying live, you **MUST host behind HTTPS** so students and instructors can grant camera permissions for Face Recognition and QR Scanning.

---

### Option A: Render.com (Recommended & Easiest)

Render provides automatic free SSL certificates, Node.js runtime, and GitHub CI/CD integration.

1. Push your repository to GitHub.
2. Go to [Render Dashboard](https://dashboard.render.com/) and click **New +** → **Web Service**.
3. Select your GitHub repository.
4. Fill in the deployment details:
   - **Name**: `qr-attend`
   - **Environment**: `Node`
   - **Branch**: `main`
   - **Build Command**: `npm install`
   - **Start Command**: `node server.js`
5. Under **Environment Variables**, add:
   - `NODE_ENV` = `production`
   - `SESSION_SECRET` = *(Enter a secure random string of 32+ characters)*
   - `ADMIN_PASSWORD` = *(Unique password of at least 12 characters; used to create or rotate the demo administrator password)*
6. Public registration only creates instructor accounts; administrators must be provisioned securely.
7. **Persistent SQLite Disk** *(Optional but recommended for permanent data)*:
   - Navigate to **Disks** → **Add Disk**
   - **Mount Path**: `/var/data`
   - Add environment variable: `DB_PATH` = `/var/data/qrattend.db`
7. Click **Deploy Web Service**.
8. Once built, open your HTTPS URL (e.g., `https://qr-attend.onrender.com`).

---

### Option B: Railway.app (1-Click Persistent Volume)

Railway automatically recognizes the `engines` field in `package.json` and supports volume mounts.

1. Visit [railway.app](https://railway.app) and click **New Project** → **Deploy from GitHub repo**.
2. Select your repository.
3. Open your service settings:
   - **Variables**:
     - `NODE_ENV` = `production`
     - `SESSION_SECRET` = `your-secure-session-secret`
     - `DB_PATH` = `/app/data/qrattend.db`
   - **Settings** → **Volumes** → Click **Add Volume**:
     - **Mount Path**: `/app/data`
4. Under **Networking**, click **Generate Domain** to get an instant HTTPS URL.

---

### Option C: Fly.io (Docker + Volumes)

Fly.io utilizes the included `Dockerfile` and attaches permanent NVMe volumes to your container.

1. Install the Fly CLI:
   ```bash
   # Windows PowerShell:
   powershell -Command "iwr https://fly.io/install.ps1 -useb | iex"

   # macOS / Linux:
   curl -L https://fly.io/install.sh | sh
   ```
2. Initialize app:
   ```bash
   fly launch --no-deploy
   ```
3. Create a persistent volume for the SQLite database:
   ```bash
   fly volumes create qrattend_data --size 1
   ```
4. Verify your `fly.toml` includes the mount:
   ```toml
   [mounts]
     source = "qrattend_data"
     destination = "/app/data"
   ```
5. Set your secret and deploy:
   ```bash
   fly secrets set SESSION_SECRET="your-production-secret-key"
   fly deploy
   ```

---

### Option D: Linux VPS (Ubuntu + PM2 + Nginx + Let's Encrypt)

For complete control on an Ubuntu 22.04 / 24.04 server (DigitalOcean, AWS EC2, Linode, Hetzner):

#### 1. Install Node.js 22, Git, and Nginx
```bash
curl -fsSL https://deb.nodesource.com/setup_22.x | sudo -E bash -
sudo apt update
sudo apt install -y nodejs git nginx
sudo npm install -g pm2
```

#### 2. Clone & Install
```bash
sudo mkdir -p /var/www/qrattend
sudo chown -R $USER:$USER /var/www/qrattend
cd /var/www/qrattend
git clone https://github.com/<your-username>/<your-repo-name>.git .
npm install --omit=dev
```

#### 3. Start with PM2
```bash
pm2 start server.js --name "qrattend"
pm2 save
pm2 startup
```

#### 4. Configure Nginx Reverse Proxy
Create `/etc/nginx/sites-available/qrattend`:
```nginx
server {
    server_name yourdomain.com www.yourdomain.com;

    location / {
        proxy_pass http://localhost:3000;
        proxy_http_version 1.1;
        proxy_set_header Upgrade $http_upgrade;
        proxy_set_header Connection 'upgrade';
        proxy_set_header Host $host;
        proxy_set_header X-Real-IP $remote_addr;
        proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
        proxy_set_header X-Forwarded-Proto $scheme;
        client_max_body_size 25M;
    }
}
```

Enable site and restart Nginx:
```bash
sudo ln -s /etc/nginx/sites-available/qrattend /etc/nginx/sites-enabled/
sudo nginx -t
sudo systemctl restart nginx
```

#### 5. Obtain Free HTTPS Certificate with Certbot
```bash
sudo apt install -y certbot python3-certbot-nginx
sudo certbot --nginx -d yourdomain.com -d www.yourdomain.com
```

---

### Option E: Docker & Docker Compose

Deploy on any host with Docker installed:

```bash
# Build and run in detached mode
docker compose up -d --build
```
Your database will persist in the named Docker volume `qrattend_data`.

---

## ⚙️ Environment Variables

Copy `.env.example` to `.env` to customize settings:

| Variable | Default Value | Description |
|---|---|---|
| `PORT` | `3000` | HTTP port the server binds to |
| `NODE_ENV` | `development` | Setting to `production` enables secure cookies & reverse proxy trust |
| `SESSION_SECRET` | *(Randomly generated)* | Secret used to sign session cookies (set explicitly in production) |
| `DB_PATH` | `./qrattend.db` | Absolute or relative path to the SQLite database file |
| `COOKIE_INSECURE` | `false` | Set to `true` only if running behind HTTP-only reverse proxy during testing |

---

## 📡 REST API Reference

### 🔐 Authentication (`/api/auth`)
| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `POST` | `/api/auth/register` | Register new user (`teacher` or `admin`) | Public |
| `POST` | `/api/auth/login` | Authenticate with email/password | Public |
| `POST` | `/api/auth/logout` | Terminate session | Authenticated |
| `GET` | `/api/auth/me` | Fetch currently logged-in user profile | Authenticated |

### 👨‍🏫 Classroom & Attendance (`/api/students`, `/api/attendance`)
| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `GET` | `/api/students` | Get instructor's student roster with today's status | Teacher / Admin |
| `POST` | `/api/students` | Register student (name, roll, dept, photo, face_descriptor) | Teacher / Admin |
| `PUT` | `/api/students/:id/face` | Enroll or update biometric face vector for a student | Teacher / Admin |
| `DELETE` | `/api/students/:id` | Delete student and cascade attendance | Teacher / Admin |
| `GET` | `/api/students/face-descriptors` | Fetch biometric face matcher vectors for live camera | Teacher / Admin |
| `POST` | `/api/attendance` | Record attendance via QR code scan | Teacher / Admin |
| `POST` | `/api/attendance/face` | Record attendance via Face Recognition match | Teacher / Admin |
| `GET` | `/api/attendance/export` | Download classroom attendance CSV | Teacher / Admin |
| `DELETE` | `/api/attendance/today` | Clear today's classroom attendance | Teacher / Admin |

### 🛡️ Administration Console (`/api/admin`)
| Method | Endpoint | Description | Auth Required |
|---|---|---|---|
| `GET` | `/api/admin/stats` | School-wide metrics (users, teachers, students, faces, rate) | Admin Only |
| `GET` | `/api/admin/users` | List all registered user accounts with activity stats | Admin Only |
| `PUT` | `/api/admin/users/:id/role` | Promote/demote user between `teacher` and `admin` | Admin Only |
| `DELETE` | `/api/admin/users/:id` | Delete user account and cascade associated data | Admin Only |
| `GET` | `/api/admin/students` | Global student directory across all teachers | Admin Only |
| `GET` | `/api/admin/attendance` | Global master attendance feed | Admin Only |
| `GET` | `/api/admin/attendance/export` | Export master institution-wide CSV log | Admin Only |
| `DELETE` | `/api/admin/attendance/today` | Clear institution-wide attendance for today | Admin Only |

---

## 📂 Project Structure

```
qr-attend/
├── package.json               # Node.js manifest with engines >=22.5.0
├── server.js                  # Express backend, session management, REST API
├── database.js                # Native SQLite schema, queries, WAL configuration
├── Dockerfile                 # Multi-stage production container definition
├── docker-compose.yml         # Container orchestration with persistent volume
├── .env.example               # Environment variables template
├── .gitignore                 # Git exclusions (database, node_modules, logs)
├── README.md                  # Complete documentation
└── public/
    ├── index.html             # Landing & authentication page
    ├── auth.js                # Login, registration, role switcher logic
    ├── dashboard.html         # Instructor / Teacher classroom console
    ├── script.js              # Live QR & Face Recognition attendance controller
    ├── admin.html             # System Administrator console
    ├── admin.js               # Administrator dashboard metrics and user management
    ├── style.css              # Shared responsive styles, themes, and overlays
    ├── vendor/
    │   ├── face-api.js        # Offline-bundled Face-API neural network library
    │   ├── html5-qrcode.min.js# Offline QR camera and file scanner
    │   └── qrcode.min.js      # Offline QR code generator
    └── models/                # Local neural network model weights
        ├── tiny_face_detector_model*
        ├── face_landmark_68_model*
        └── face_recognition_model*
```

---

## 🗄️ Database Architecture

The SQLite database (`qrattend.db`) uses Write-Ahead Logging (`WAL`) mode and enforces foreign keys:

```sql
-- Users (Teachers and Administrators)
CREATE TABLE users (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    name        TEXT NOT NULL,
    email       TEXT NOT NULL UNIQUE COLLATE NOCASE,
    password    TEXT NOT NULL,          -- scrypt salt:derivedKey hash
    role        TEXT NOT NULL DEFAULT 'teacher', -- 'teacher' | 'admin'
    institution TEXT DEFAULT '',
    created_at  TEXT NOT NULL DEFAULT (datetime('now'))
);

-- Students Roster
CREATE TABLE students (
    id              INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id         INTEGER NOT NULL,
    name            TEXT NOT NULL,
    roll            TEXT NOT NULL,      -- Normalized UPPERCASE
    department      TEXT DEFAULT '',
    photo           TEXT DEFAULT '',    -- Base64 avatar thumbnail
    face_descriptor TEXT DEFAULT '',    -- JSON array of 128 float biometric embeddings
    created_at      TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    UNIQUE(user_id, roll)
);

-- Attendance Records
CREATE TABLE attendance (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id  INTEGER NOT NULL,
    date        TEXT NOT NULL,          -- YYYY-MM-DD
    time        TEXT NOT NULL,          -- HH:MM:SS
    method      TEXT NOT NULL DEFAULT 'QR', -- 'QR' | 'Face'
    created_at  TEXT NOT NULL DEFAULT (datetime('now')),
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
    UNIQUE(student_id, date)
);
```

---

## ❓ Troubleshooting & FAQ

#### Q: The camera is not opening on my phone or remote laptop!
**A:** Ensure you are accessing the site via **HTTPS** (e.g. `https://your-domain.com`). Web browsers strictly block the camera API (`getUserMedia`) on unencrypted HTTP connections. On local machines, `http://localhost:3000` is permitted as a trusted origin.

#### Q: Face detection says "No face detected" when enrolling.
**A:** Ensure adequate front lighting, face the camera directly, and ensure your face takes up at least 20-30% of the video frame.

#### Q: How do I change the default admin credentials?
**A:** Log into the **Administrator Console** with `admin@qrattend.com` / `admin123`. You can register your own personal account, promote it to `admin`, and delete the default demo account directly from the **Users** table.

---

## 📄 License

This project is licensed under the MIT License — see the [LICENSE](LICENSE) file for details.
