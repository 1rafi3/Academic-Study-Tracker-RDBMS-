# Academic Study Tracker (RDBMS Edition)

A full-stack **Relational Database Management System (RDBMS)** web application for university students to manage semesters, 90-minute weekly routines, daily class attendance, bunk/recovery analytics, course assessment blueprints, study resource vaults, and academic deadlines—powered by **MySQL / MariaDB (InnoDB)** and **Prisma ORM**.

---

## Key Capabilities

- **3NF Relational MySQL Schema:** 10 normalized InnoDB tables with foreign keys, composite unique constraints, `CHECK` domain constraints, 2 relational views (`v_weekly_timetable`, `v_upcoming_deadlines`), stored procedure (`sp_get_bunk_and_recovery`), and an audit trigger (`trg_audit_class_cancellation`).
- **Smart Academic Calendar & Day Drawer:** Auto-populates recurring classes across active semesters, tracks official holidays and cancelled classes, and stores daily lecture topics, notes, and homework.
- **Live Attendance Intelligence:** Interactive target threshold selector (`65%`–`90%`+) calculating exact bunk allowances and required consecutive recovery classes per course.
- **Course Academic Hub & Grading Blueprints:** Per-course event explorer (previous vs. upcoming exams/CTs/labs), private performance notes isolated from course descriptions, and atomic 100-mark assessment component allocation.
- **Weekly 90-Minute Routine Matrix:** Conflict-aware timetable supporting single 90-minute lectures and double-slot 3-hour labs with mid-semester sync preservation (`ON DELETE SET NULL`) and print-ready PDF export.
- **Study Resource Vault:** Organize course PDFs, combined class notes, and question banks with direct Google Drive (`drive.file`) upload or local file storage.
- **Multi-Tenant Authentication & Isolation:** Salted `scrypt` password hashing, signed JWT authentication, optional Appwrite JWT verification, and strict `user_id` data isolation across all queries.

---

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS v4, TanStack React Query, Lucide Icons
- **Backend:** Node.js, Express 4, TypeScript, Prisma ORM (`@prisma/client`), Multer
- **Database:** MySQL 8.0+ / MariaDB 10.4+ (XAMPP InnoDB Engine & MySQL Workbench compatible)
- **Testing:** Vitest & Supertest integration suite (`server/src/__tests__/`)

---

## Project Structure

```text
Academic-Study-Tracker-RDBMS-/
├── client/                  # React 19 + TypeScript + Vite frontend
├── server/                  # Express + TypeScript + Prisma ORM backend API
│   └── prisma/              # Prisma schema matching MySQL InnoDB DDL
├── database_docs/           # schema.sql, seed.sql, queries.sql, ER & architecture docs
├── demo/                    # 1080p product showcase walkthrough video
│   └── Academic_Tracker_Showcase.mp4
├── DEPLOYMENT.md            # Production deployment instructions
├── LICENSE                  # MIT License
└── README.md                # Repository documentation
```

## Product Showcase

Watch the full application walkthrough: [`demo/Academic_Tracker_Showcase.mp4`](demo/Academic_Tracker_Showcase.mp4).

---

## Getting Started (XAMPP MySQL / MariaDB)

### 1. Prerequisites
- Node.js `v18+` and npm `v9+`
- XAMPP (`Apache` + `MySQL / MariaDB 10.4+`) or `MySQL 8.0+ Server`

### 2. Initialize the MySQL Database
1. Start **MySQL** (and **Apache** for phpMyAdmin) in the XAMPP Control Panel.
2. Import the DDL schema and optional demo dataset:
   ```powershell
   mysql -u root < database_docs/schema.sql
   mysql -u root < database_docs/seed.sql
   ```

### 3. Backend Setup (`http://localhost:5000`)
```powershell
cd server
npm install
copy .env.example .env    # Set DATABASE_URL="mysql://root:@localhost:3306/academic_tracker_db"
npx prisma generate
npm run dev
```
Health check endpoint: `http://localhost:5000/api/health`

### 4. Frontend Setup (`http://localhost:5173`)
```powershell
cd client
npm install
copy .env.example .env    # Configure VITE_API_URL=http://localhost:5000/api
npm run dev
```

### 5. Build & Test Verification
```powershell
# Type-check & build backend and frontend
npm --prefix server run build
npm --prefix client run build

# Run MySQL integration tests (requires TEST_DATABASE_URL / academic_tracker_test)
npm --prefix server test
```

---

## Authors & Team Division (`CSE 224 — Database Management System`)

**Course Instructor:** Shrabanti Chowdhury, Senior Lecturer, Dept. of CSE, Metropolitan University, Sylhet

| Team Member | Student ID | Database & Backend Responsibilities | Frontend & UI/UX Responsibilities |
|---|---|---|---|
| **MD Sheik Rafiwol Karim Rafi** | `251-115-150` | Core Relational Tables (`users`, `courses`, `course_schedules`, `class_instances`, `course_assessment_structures`, `assessment_components`, `study_resources`), Prisma ORM REST APIs, Multi-Tenant Auth (`scrypt`/JWT), `sp_get_bunk_and_recovery` Stored Procedure, `trg_audit_class_cancellation` Trigger, Mid-Semester Sync Engine & Integration Tests | Course Academic Hub, Assessment Builder, Bento Attendance Analytics, Study Resource Vault (Google Drive & Local PC) |
| **Merajun Tahera** | `251-115-103` | Conceptual & Logical E-R Modeling (3NF Proofs), Core Schema Tables (`semesters`, `academic_events`), Domain Constraints (`CHECK`, Composite `UNIQUE`), Relational SQL Views (`v_weekly_timetable`, `v_upcoming_deadlines`), Reporting JOIN Queries & Multi-User Demo Data Seeding | Responsive Workspace Shell (`Sidebar`, `Navbar`, Theme Switchers), Soft Light Mode Color Grading, Bangladesh ৬ ঋতু Ambient Engine, Academic Calendar Grid, Weekly Routine Print Matrix & GPA Calculator |

---

## License

Licensed under the [MIT License](LICENSE) &copy; 2026 MD Sheik Rafiwol Karim Rafi & Merajun Tahera.
