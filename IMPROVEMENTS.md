# QR Attend — Improvements in this revision

## Interface and usability
- Updated the sign-in, instructor, and administrator screens to a clean SaaS visual system.
- Made light mode the default while retaining the dark-mode toggle and saved preference.
- Refined dashboard cards, tables, forms, buttons, spacing, colors, and responsive layouts.
- Added compact section navigation to the instructor and administrator dashboards.
- Improved focus states, reduced-motion handling, and small-screen layouts.
- Removed the public login-page display of demo administrator credentials.

## Security and reliability
- Public self-registration always creates an instructor account; a request cannot self-assign administrator privileges.
- Production startup requires an explicit `SESSION_SECRET`.
- Production bootstrap requires a unique `ADMIN_PASSWORD` of at least 12 characters.
- If the bundled database still has the demo administrator password, production startup rotates it using `ADMIN_PASSWORD` and refuses to continue if no valid replacement is configured.
- Sessions are persisted in the project's SQLite database rather than the express-session in-memory store, so sessions survive a server restart.

## Run locally
1. Install Node.js 22.5 or newer (Node.js 24 is recommended).
2. Run `npm install`.
3. Run `npm start`.
4. Open `http://localhost:3000`.

For local development only, the fresh database bootstrap still creates `admin@qrattend.com` with password `admin123`. Change it before using any real student or institutional data. Production deployments must set `NODE_ENV=production`, `SESSION_SECRET`, `ADMIN_PASSWORD`, and a persistent `DB_PATH` volume.

## Notes
- Existing API routes, QR scanning, face recognition, student records, and attendance workflows have been retained.
- The archive omits `node_modules` and compiled C artifacts; run `npm install` after extracting it.
- Face descriptors and photos remain sensitive student data. Use HTTPS, restrict database access, collect appropriate consent, and define a retention/deletion policy before real-world deployment.
