# Academic Study Tracker (RDBMS Edition) — Dual Development & Production Deployment Guide

This repository runs identically in **Local Development** (XAMPP / MySQL Workbench + Vite) and **Cloud Production** (Managed MySQL 8.0+ + Render/Railway + Vercel/Netlify, or single-server Node deployment).

---

## Architecture Overview

```text
Student Browsers (Desktop / Mobile)
       │
       ├──► Frontend (Vercel / Netlify / Vite Dev) ──► React 19 + TypeScript SPA
       │         │
       │         └──► Authenticated API Calls (Bearer HS256 JWT / Optional Appwrite JWT)
       ▼                    ▼
  Local MySQL RDBMS Auth ◄── Express + TypeScript Backend (Render / Railway / Local :5000)
  (+ Optional Appwrite)     │
                            ▼
                  MySQL 8.0+ / MariaDB 10.4+ (Local XAMPP or Cloud Aiven / TiDB)
                  (10 Normalized 3NF InnoDB Tables via Prisma ORM)
```

---

## Mode A: Local Development / Viva Fallback (XAMPP + Node)

If offline or demonstrating live locally during presentation/viva:

1. Start **MySQL** in XAMPP Control Panel (`localhost:3306`) and import `database_docs/schema.sql` + `database_docs/seed.sql` into `academic_tracker_db` (once).
2. Configure `server/.env` (from `server/.env.example`) and `client/.env` (from `client/.env.example`).
3. Launch both services:
   ```bash
   # Terminal 1 (Backend API on http://localhost:5000)
   npm run dev:server

   # Terminal 2 (Frontend UI on http://localhost:5173)
   npm run dev:client
   ```
   When `VITE_API_URL` is omitted locally, Vite automatically proxies `/api/*` to `http://localhost:5000`.

---

## Mode B: Free Cloud Production Deployment (Cloud MySQL + Render + Vercel)

### Step 1: Provision a Free Cloud MySQL 8.0+ Database

Use **Aiven for MySQL (Free Tier)**, **TiDB Cloud Serverless**, or **Railway MySQL**:

1. Create a MySQL 8.0+ database service and copy the connection URI.
2. Append `?sslaccept=strict` if your provider enforces TLS (required for Aiven and TiDB Serverless), for example:
   `mysql://USER:PASSWORD@HOST:PORT/defaultdb?sslaccept=strict`
3. *(Optional)* To also install SQL views (`v_weekly_timetable`, `v_upcoming_deadlines`), stored procedure (`sp_get_bunk_and_recovery`), and trigger (`trg_audit_class_cancellation`) in Cloud MySQL Workbench/SQL editor, run `database_docs/schema.sql` statements excluding local `DROP DATABASE` / `USE`. All 10 InnoDB tables are automatically pushed on boot by `npm run start:prod` (`prisma db push`).

---

### Step 2: Deploy the Backend API (Render Blueprint or Manual Service)

1. Connect your GitHub repository to **Render** (either via **New Blueprint** reading `render.yaml`, or **New Web Service** with Root Directory = `server`).
2. Build & Start commands:
   - **Build Command:** `npm install && npm run build:prod`
   - **Start Command:** `npm run start:prod`
3. Configure **Environment Variables** in Render (never commit `.env` secrets to Git):

| Key | Value / Guidance | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | Enables production security & error hygiene |
| `PORT` | `5000` | Server listener port |
| `DATABASE_URL` | `mysql://USER:PASS@HOST:PORT/DB?sslaccept=strict` | Managed MySQL URI |
| `CLIENT_URL` | `https://your-app.vercel.app` | Comma-separated allowed CORS origins (also supports `https://*.vercel.app`) |
| `AUTH_TOKEN_SECRET` | Strong 32+ char random string | HMAC HS256 signing key for MySQL RDBMS auth JWTs |
| `LEGACY_MIGRATION_SECRET` | Strong random secret | Protects `/api/auth/claim-legacy-data` |
| `AUTO_SEED_DEMO` | `true` | Automatically seeds the 4 Demo Student accounts **only if `users` table is empty** |
| `SERVE_CLIENT` | `false` | Keep `false` when frontend is hosted separately on Vercel |
| `UPLOAD_DIR` | `/var/data/uploads` *(optional)* | Persistent disk mount path for local PDF uploads if Render Disk is attached |

4. Verify `https://your-backend.onrender.com/api/health` returns `"status": "ok"` and `"database": { "status": "connected" }`.

---

### Step 3: Deploy the Frontend (Vercel)

1. Import the same GitHub repository into **Vercel** and set **Root Directory** to `client`.
2. **Framework Preset:** `Vite`, **Build Command:** `npm run build`, **Output Directory:** `dist` (`client/vercel.json` handles SPA rewrites automatically).
3. Add **Environment Variables**:

| Key | Value | Description |
| :--- | :--- | :--- |
| `VITE_API_URL` | `https://your-backend.onrender.com/api` | Live backend API URL (`/api` auto-normalized if omitted) |
| `VITE_GOOGLE_CLIENT_ID` | `your-id.apps.googleusercontent.com` *(optional)* | Enables direct Google Drive uploads in Study Resource Vault |
| `VITE_APPWRITE_PROJECT_ID` | *(leave blank unless using Appwrite)* | When blank, login and registration run natively on your MySQL RDBMS backend |

4. After Vercel deploys, copy your live `https://*.vercel.app` URL into `CLIENT_URL` on Render and register that HTTPS origin in Google Cloud OAuth Authorized JavaScript Origins (if Google Drive upload is enabled).

---

## Mode C: Single-Server Full-Stack Production (Optional)

To serve both React SPA + Express API from a single host/port with zero CORS configuration:

```bash
npm run build
NODE_ENV=production SERVE_CLIENT=true node server/dist/server.js
```

---

## Authors

- **MD Sheik Rafiwol Karim Rafi** (`251-115-150`)
- **Merajun Tahera** (`251-115-103`)
