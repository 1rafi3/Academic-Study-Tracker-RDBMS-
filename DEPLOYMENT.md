# Academic Study Tracker (RDBMS Edition) — Production Deployment Guide

This guide walks through deploying **Academic Study Tracker (MySQL RDBMS Edition)** with a managed MySQL 8.0+ database, an Express + Prisma backend, and a React + Vite frontend.

---

## Architecture Overview

```text
Student Browsers (Desktop / Mobile)
       │
       ├──► Frontend (Vercel / Netlify) ──► React 19 + Vite Static App
       │         │
       │         └──► Authenticated API Calls (Bearer JWT)
       ▼                    ▼
  Appwrite / Local Auth ◄── Express + TypeScript Backend (Render / Railway)
                            │
                            ▼
                  Managed MySQL 8.0+ / MariaDB 10.4+
                  (InnoDB 3NF Schema via Prisma ORM)
```

---

## Step 1: Provision a MySQL 8.0+ Database

1. Create a managed **MySQL 8.0+** database on [Railway](https://railway.app/), [Aiven](https://aiven.io/), or your cloud VPS.
2. Import [`database_docs/schema.sql`](database_docs/schema.sql) to create all 10 3NF InnoDB tables, foreign keys, views (`v_weekly_timetable`, `v_upcoming_deadlines`), stored procedure (`sp_get_bunk_and_recovery`), and audit trigger (`trg_audit_class_cancellation`).
3. Copy your MySQL connection string (`mysql://USER:PASSWORD@HOST:PORT/academic_tracker_db`).

---

## Step 2: Deploy the Backend (Render / Railway)

1. Connect your GitHub repository to your Node host and set **Root Directory** to `server`.
2. Configure build and start commands:
   - **Build Command:** `npm install && npx prisma generate && npm run build`
   - **Start Command:** `node dist/server.js`
3. Set the following **Environment Variables** in the host dashboard (never commit real `.env` secrets to Git):

| Key | Example Value | Description |
| :--- | :--- | :--- |
| `NODE_ENV` | `production` | Enables production configuration |
| `PORT` | `5000` | Port for Express server listener |
| `DATABASE_URL` | `mysql://user:pass@host:3306/academic_tracker_db` | Production MySQL connection URI |
| `CLIENT_URL` | `https://your-frontend.vercel.app` | Allowed frontend origins (CORS) |
| `AUTH_TOKEN_SECRET` | `<strong-random-32byte-secret>` | HMAC signing key for local RDBMS JWTs |
| `APPWRITE_ENDPOINT` | `https://cloud.appwrite.io/v1` | Optional Appwrite endpoint URL |
| `APPWRITE_PROJECT_ID` | `your_appwrite_project_id` | Optional Appwrite Project ID |
| `LEGACY_MIGRATION_SECRET` | `<strong-migration-secret>` | Passkey guarding `/api/auth/claim-legacy-data` |

4. Verify `/api/health` returns HTTP `200` with `"status": "ok"` and MySQL connected.

---

## Step 3: Deploy the Frontend (Vercel / Netlify)

1. Connect the same GitHub repository and set **Root Directory** to `client`.
2. Configure framework settings:
   - **Framework Preset:** `Vite`
   - **Build Command:** `npm run build`
   - **Output Directory:** `dist`
3. Add **Environment Variables**:

| Key | Value | Description |
| :--- | :--- | :--- |
| `VITE_API_URL` | `https://your-backend-service.onrender.com/api` | Deployed backend API URL |
| `VITE_APPWRITE_ENDPOINT` | `https://cloud.appwrite.io/v1` | Appwrite Cloud endpoint URL |
| `VITE_APPWRITE_PROJECT_ID` | `your_appwrite_project_id` | Appwrite Project ID |
| `VITE_GOOGLE_CLIENT_ID` | `your_google_oauth_client_id.apps.googleusercontent.com` | Optional Google Drive OAuth Client ID for Resource Vault |

---

## Step 4: Configure CORS & OAuth Origins

1. Ensure `CLIENT_URL` on the backend matches your live frontend domain.
2. If using Appwrite or Google Drive OAuth in the Resource Vault, register your live HTTPS origin as an authorized Web Platform / JavaScript Origin.

---

## Authors

- **MD Sheik Rafiwol Karim Rafi** (`251-115-150`)
- **Merajun Tahera** (`251-115-103`)
