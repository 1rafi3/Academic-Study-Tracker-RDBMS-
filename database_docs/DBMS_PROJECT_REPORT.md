# ACADEMIC STUDY TRACKER — DBMS ARCHITECTURE & SYSTEM REPORT

> **Project Title:** Academic Study Tracker (Full-Stack Relational Database Management System)  
> **Course:** Database Management Systems (DBMS / CSE 224)  
> **Database Engine:** MySQL 8.0+ / MariaDB 10.4+ (InnoDB Engine)  
> **ORM & Tools:** Prisma ORM, TypeScript, Node.js / Express, React 19  
> **Team Members:** MD Sheik Rafiwol Karim Rafi (`251-115-150`) & Merajun Tahera (`251-115-103`) — CSE 224, Metropolitan University  

---

## 1. PROJECT OVERVIEW & DOMAIN MOTIVATION
In modern universities, students face severe attendance anxiety, routine changes, and fragmented study tracking. **Academic Study Tracker** provides a centralized relational database system that models the complex university ecosystem:
- Managing multiple Semesters and Courses.
- Handling weekly multi-slot Course Schedules (Lectures, Labs, Seminars).
- Automatically generating daily Class Instances while factoring in official Bangladesh public holidays.
- Safely handling mid-semester routine changes using referential constraints.
- Real-time mathematical calculation of Attendance %, Bunk Allowances, and Recovery Classes.

---

## 2. ENTITY-RELATIONSHIP (ER) DIAGRAM

```mermaid
erDiagram
    USERS ||--o{ SEMESTERS : "owns"
    USERS ||--o{ COURSES : "creates"
    USERS ||--o{ CLASS_INSTANCES : "tracks"
    USERS ||--o{ ACADEMIC_EVENTS : "schedules"

    SEMESTERS ||--|{ COURSES : "contains (1:N)"
    SEMESTERS ||--o{ CLASS_INSTANCES : "scopes (1:N)"
    SEMESTERS ||--o{ ACADEMIC_EVENTS : "hosts (1:N)"

    COURSES ||--|{ COURSE_SCHEDULES : "has weekly (1:N)"
    COURSES ||--o{ CLASS_INSTANCES : "generates (1:N)"
    COURSES ||--o{ ACADEMIC_EVENTS : "associates (1:N)"

    COURSE_SCHEDULES ||--o{ CLASS_INSTANCES : "templates (1:N)"

    USERS {
        VARCHAR(36) id PK
        VARCHAR(255) email UK
        VARCHAR(150) name
        TIMESTAMP created_at
    }

    SEMESTERS {
        VARCHAR(36) id PK
        VARCHAR(36) user_id FK
        VARCHAR(100) name
        INT year
        ENUM term
        DATE start_date
        DATE end_date
        BOOLEAN is_active
    }

    COURSES {
        VARCHAR(36) id PK
        VARCHAR(36) user_id FK
        VARCHAR(36) semester_id FK
        VARCHAR(20) course_code "UK with semester_id"
        VARCHAR(200) course_name
        DECIMAL credit
        VARCHAR(150) instructor
        VARCHAR(20) color
    }

    COURSE_SCHEDULES {
        VARCHAR(36) id PK
        VARCHAR(36) course_id FK
        ENUM day_of_week
        TIME start_time
        TIME end_time
        VARCHAR(50) room
        ENUM type
    }

    CLASS_INSTANCES {
        VARCHAR(36) id PK
        VARCHAR(36) user_id FK
        VARCHAR(36) course_id FK
        VARCHAR(36) semester_id FK
        VARCHAR(36) schedule_id FK
        DATE date "UK with course_id & start_time"
        TIME start_time
        TIME end_time
        ENUM status "scheduled, cancelled, holiday"
        ENUM attendance_status "unmarked, attended, missed"
        VARCHAR(255) topic
        MEDIUMTEXT notes
        BOOLEAN has_homework
    }

    ACADEMIC_EVENTS {
        VARCHAR(36) id PK
        VARCHAR(36) user_id FK
        VARCHAR(36) semester_id FK
        VARCHAR(36) course_id FK
        VARCHAR(200) title
        ENUM event_type "Quiz, Class Test, Assignment, Viva, Final Exam, Presentation, Project Submission, Other"
        DATE date
        VARCHAR(8) start_time
        VARCHAR(50) room
    }
```

---

## 3. DATABASE NORMALIZATION ANALYSIS (3NF VERIFICATION)

The database schema has been engineered to strictly satisfy **Third Normal Form (3NF)** to eliminate update, insertion, and deletion anomalies.

### First Normal Form (1NF) Compliance:
1. **Atomic Values**: Every attribute contains only single, indivisible values (e.g., date, time, status, credits).
2. **No Repeating Groups**: In traditional unnormalized designs, a course might store multiple schedule slots in a single string or JSON array. Here, schedules are decoupled into a dedicated `course_schedules` table with a 1-to-many relationship.
3. **Primary Key Defined**: Every table has a distinct primary key (`id`).

### Second Normal Form (2NF) Compliance:
1. All tables meet 1NF requirements.
2. **No Partial Functional Dependencies**: In tables with composite candidate keys or unique constraints (e.g. `class_instances` unique on `(course_id, date, start_time)`), all non-key attributes (`topic`, `notes`, `attendance_status`, `room`) are functionally dependent on the entire primary key (`id`), and not a partial subset of any candidate key.

### Third Normal Form (3NF) Compliance:
1. All tables meet 2NF requirements.
2. **No Transitive Functional Dependencies**: Non-prime attributes depend *strictly* on the primary key, and not on another non-prime attribute ($X \to Y, Y \to Z$ does not exist).
   - E.g., `attendance_status` depends on `class_instances.id`. We do *not* store derived calculations like `attendance_percentage` or `bunk_allowance` in the table; they are dynamically computed via SQL Views and stored procedures.

---

## 4. RELATIONAL CONSTRAINTS & DATA INTEGRITY

1. **Foreign Key Integrity with Cascade Rules**:
   - `ON DELETE CASCADE` is enforced from `users` $\to$ `semesters` $\to$ `courses` $\to$ `class_instances`. Deleting a semester safely and cleanly removes all dependent classes, preventing orphaned rows.
   - `schedule_id` in `class_instances` uses `ON DELETE SET NULL`: if an instructor changes their weekly routine, past class records preserve their attendance and notes without losing historical data.
2. **Composite Unique Constraints**:
   - `uq_course_code_per_semester`: Course code (e.g., "CSE-311") is unique per semester, allowing re-use across different semesters.
   - `uq_class_course_datetime`: Prevents double-booking or duplicate class generation on the same date and start time for a given course.
3. **Domain Check Constraints**:
   - `chk_semester_dates`: Enforces `end_date >= start_date`.
   - `chk_schedule_time`: Enforces `end_time > start_time`.

---

## 5. ADVANCED DATABASE FEATURES

1. **Relational Views**:
   - `v_weekly_timetable`: Consolidates course schedules, course names, colors, and active semester info into a single virtual view for rendering timetable matrices.
   - `v_upcoming_deadlines`: Consolidates academic events and exams ordered by days remaining.
2. **Stored Procedures**:
   - `sp_get_bunk_and_recovery`: Performs server-side mathematical computation of bunk allowance and recovery classes using transactional variables.
3. **Audit Triggers**:
   - `trg_audit_class_cancellation`: Automatically marks attendance as `unmarked` and populates default cancellation reason whenever class status changes to `cancelled`.

---

## 6. SYSTEM ARCHITECTURE & TEAM OWNERSHIP

| Member & Student ID | Database & Backend Responsibilities | Frontend & UI/UX Responsibilities | Core Architecture Deliverables |
|---|---|---|---|
| **MD Sheik Rafiwol Karim Rafi**<br>(`251-115-150`)<br>*Backend Engine, Core RDBMS & Architecture* | • Core transactional tables (`users`, `courses`, `course_schedules`, `class_instances`, `course_assessment_structures`, `assessment_components`, `study_resources`)<br>• Express + TypeScript REST API & Prisma ORM parameterized queries<br>• Multi-tenant auth (`scrypt` + JWT + strict `user_id` scoping)<br>• Stored Procedure (`sp_get_bunk_and_recovery`), Audit Trigger (`trg_audit_class_cancellation`), mid-semester sync & atomic transactions<br>• Vitest integration testing (17 suites / 125 live MySQL tests) | • Course Academic Hub & Custom Assessment Structure Builder UI<br>• Real-Time Attendance Analytics (Bunk & Recovery forecasting)<br>• Dual-Mode Study Resource Vault (`Google Drive drive.file` & Local PC storage) | Multi-tenant isolation (`WHERE user_id = ?`), `ON DELETE SET NULL` routine sync preservation, Stored Procedure & Trigger execution, Prisma ACID transactions, and hybrid Drive/Local storage. |
| **Merajun Tahera**<br>(`251-115-103`)<br>*Database Views, ER Modeling & Frontend UI/UX* | • Conceptual & Logical E-R Modeling (`users → semesters → courses → class_instances / academic_events`) & 1NF/2NF/3NF normalization proofs<br>• Core entity tables (`semesters`, `academic_events`) & domain integrity constraints (`chk_semester_dates`, `chk_schedule_time`, `uq_course_code_per_semester`)<br>• Relational Virtual Views (`v_weekly_timetable`, `v_upcoming_deadlines`) & complex reporting SQL JOIN queries (`queries.sql`)<br>• Multi-user sample profile seeding (`seed.sql`) | • Responsive Workspace Shell (`Sidebar`, `Navbar`, mobile slide drawer)<br>• Standard vs Bento Glass layout & Soft Light Mode color grading<br>• Bangladesh 6-Season (`ষড়ঋতু`) Ambient Theme Engine<br>• Academic Calendar Dashboard, Day Drawer, Weekly 90-min Print Routine & 4.00-scale GPA Calculator UI | Entity-Relationship Diagram (InnoDB schema), 1NF/2NF/3NF proofs, `CHECK` & `UNIQUE` relational constraints, Virtual Views (`v_weekly_timetable`, `v_upcoming_deadlines`), and Calendar/Routine UI workflow. |
