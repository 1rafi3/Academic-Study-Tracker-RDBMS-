-- ==============================================================================
-- ACADEMIC STUDY TRACKER — RELATIONAL DATABASE MANAGEMENT SYSTEM (RDBMS)
-- Target RDBMS: MySQL 8.0+ / MariaDB 10.4+ (XAMPP & MySQL Workbench Ready)
-- Features:
--   - 3NF Normalized Relational Tables (InnoDB Engine)
--   - Foreign Keys with ON DELETE CASCADE & ON DELETE SET NULL
--   - Composite Unique Constraints & Domain CHECK Constraints
--   - Relational Views, Stored Procedure & Audit Trigger
-- ==============================================================================

DROP DATABASE IF EXISTS academic_tracker_db;
CREATE DATABASE academic_tracker_db CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE academic_tracker_db;

-- ------------------------------------------------------------------------------
-- 1. USERS TABLE (Multi-Tenant Authentication & Identity)
-- ------------------------------------------------------------------------------
CREATE TABLE users (
    id VARCHAR(36) PRIMARY KEY,                         -- Appwrite User ID / UUID
    email VARCHAR(255) NOT NULL UNIQUE,
    name VARCHAR(150) NOT NULL DEFAULT '',
    password_hash VARCHAR(255) NULL,                    -- Salted scrypt hash for local MySQL RDBMS users
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB;

-- ------------------------------------------------------------------------------
-- 2. SEMESTERS TABLE
-- ------------------------------------------------------------------------------
CREATE TABLE semesters (
    id VARCHAR(36) PRIMARY KEY,                         -- UUID
    user_id VARCHAR(36) NULL,                           -- FK -> users.id
    name VARCHAR(100) NOT NULL,                         -- e.g. "Fall 2026"
    year INT NOT NULL,                                  -- e.g. 2026
    term ENUM('Fall', 'Spring', 'Summer', 'Winter', 'Other') NOT NULL,
    start_date DATE NOT NULL,
    end_date DATE NOT NULL,
    is_active BOOLEAN NOT NULL DEFAULT FALSE,
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

    CONSTRAINT fk_semesters_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT chk_semester_dates CHECK (end_date >= start_date)
) ENGINE=InnoDB;

CREATE INDEX idx_semesters_user ON semesters(user_id);
CREATE INDEX idx_semesters_active ON semesters(user_id, is_active);

-- ------------------------------------------------------------------------------
-- 3. COURSES TABLE
-- ------------------------------------------------------------------------------
CREATE TABLE courses (
    id VARCHAR(36) PRIMARY KEY,                         -- UUID
    user_id VARCHAR(36) NULL,                           -- FK -> users.id
    semester_id VARCHAR(36) NOT NULL,                   -- FK -> semesters.id
    course_code VARCHAR(20) NOT NULL DEFAULT '',        -- e.g. "CSE 224"
    course_name VARCHAR(200) NOT NULL,                  -- e.g. "Database Management System"
    credit DECIMAL(3, 1) NOT NULL DEFAULT 3.0,          -- e.g. 3.0 or 1.5
    instructor VARCHAR(150) NOT NULL DEFAULT '',
    description TEXT NULL,
    color VARCHAR(20) NOT NULL DEFAULT '#6366f1',
    is_archived BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

    CONSTRAINT fk_courses_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_courses_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE,
    CONSTRAINT uq_course_code_per_semester UNIQUE (semester_id, course_code)
) ENGINE=InnoDB;

CREATE INDEX idx_courses_semester ON courses(semester_id);
CREATE INDEX idx_courses_user ON courses(user_id);

-- ------------------------------------------------------------------------------
-- 4. COURSE_SCHEDULES TABLE (Weekly Recurring Timetable Slots - 1NF/3NF Decoupled)
-- ------------------------------------------------------------------------------
CREATE TABLE course_schedules (
    id VARCHAR(36) PRIMARY KEY,                         -- UUID
    course_id VARCHAR(36) NOT NULL,                     -- FK -> courses.id
    day_of_week ENUM('Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday') NOT NULL,
    start_time VARCHAR(8) NOT NULL,                     -- e.g. '09:30' (24h HH:mm)
    end_time VARCHAR(8) NOT NULL,                       -- e.g. '11:00'
    room VARCHAR(50) NOT NULL DEFAULT '',
    type ENUM('Lecture', 'Lab', 'Tutorial', 'Seminar', 'Other') NOT NULL DEFAULT 'Lecture',
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

    CONSTRAINT fk_schedules_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    CONSTRAINT chk_schedule_time CHECK (end_time > start_time)
) ENGINE=InnoDB;

CREATE INDEX idx_schedules_course ON course_schedules(course_id);
CREATE INDEX idx_schedules_day ON course_schedules(day_of_week);

-- ------------------------------------------------------------------------------
-- 5. CLASS_INSTANCES TABLE (Generated Daily Lectures & Attendance Tracking)
-- ------------------------------------------------------------------------------
CREATE TABLE class_instances (
    id VARCHAR(36) PRIMARY KEY,                         -- UUID
    user_id VARCHAR(36) NULL,                           -- FK -> users.id
    course_id VARCHAR(36) NOT NULL,                     -- FK -> courses.id
    semester_id VARCHAR(36) NOT NULL,                   -- FK -> semesters.id
    schedule_id VARCHAR(36) NULL,                       -- FK -> course_schedules.id (SET NULL preserves history)
    date DATE NOT NULL,
    date_string VARCHAR(10) NOT NULL,                   -- 'YYYY-MM-DD'
    day_of_week ENUM('Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday') NOT NULL,
    start_time VARCHAR(8) NOT NULL,
    end_time VARCHAR(8) NOT NULL,
    room VARCHAR(50) NOT NULL DEFAULT '',
    type ENUM('Lecture', 'Lab', 'Tutorial', 'Seminar', 'Other') NOT NULL DEFAULT 'Lecture',
    status ENUM('scheduled', 'cancelled', 'holiday') NOT NULL DEFAULT 'scheduled',
    cancellation_reason VARCHAR(255) NOT NULL DEFAULT '',
    holiday_name VARCHAR(150) NOT NULL DEFAULT '',
    attendance_status ENUM('unmarked', 'attended', 'missed') NOT NULL DEFAULT 'unmarked',
    topic VARCHAR(255) NOT NULL DEFAULT '',
    notes MEDIUMTEXT NULL,
    has_homework BOOLEAN NOT NULL DEFAULT FALSE,
    homework_details TEXT NULL,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

    CONSTRAINT fk_classes_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_classes_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    CONSTRAINT fk_classes_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE,
    CONSTRAINT fk_classes_schedule FOREIGN KEY (schedule_id) REFERENCES course_schedules(id) ON DELETE SET NULL,
    CONSTRAINT uq_class_course_datetime UNIQUE (course_id, date, start_time)
) ENGINE=InnoDB;

CREATE INDEX idx_classes_lookup ON class_instances(semester_id, date);
CREATE INDEX idx_classes_attendance ON class_instances(course_id, attendance_status);
CREATE INDEX idx_classes_status ON class_instances(course_id, status);
CREATE INDEX idx_classes_user_date ON class_instances(user_id, date);

-- ------------------------------------------------------------------------------
-- 6. ACADEMIC_EVENTS TABLE (Quizzes, Class Tests, Assignments, Viva, Finals)
-- ------------------------------------------------------------------------------
CREATE TABLE academic_events (
    id VARCHAR(36) PRIMARY KEY,                         -- UUID
    user_id VARCHAR(36) NULL,                           -- FK -> users.id
    semester_id VARCHAR(36) NOT NULL,                   -- FK -> semesters.id
    course_id VARCHAR(36) NULL,                         -- Optional FK -> courses.id (NULL = General Event)
    title VARCHAR(200) NOT NULL,
    event_type ENUM('Quiz', 'Class Test', 'Assignment', 'Viva', 'Final Exam', 'Presentation', 'Project Submission', 'Other') NOT NULL,
    date DATE NOT NULL,
    date_string VARCHAR(10) NOT NULL,
    end_date DATE NULL,                                 -- Optional end date for multi-day events
    end_date_string VARCHAR(10) NULL,
    start_time VARCHAR(8) NOT NULL DEFAULT '',
    end_time VARCHAR(8) NOT NULL DEFAULT '',
    room VARCHAR(50) NOT NULL DEFAULT '',
    description TEXT NULL,
    obtained_marks DECIMAL(6,2) NULL,                   -- Phase 11: Event result tracking
    full_marks DECIMAL(6,2) NULL,
    personal_notes MEDIUMTEXT NULL,                     -- Student reflection / preparation notes
    is_completed BOOLEAN NOT NULL DEFAULT FALSE,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

    CONSTRAINT fk_events_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_events_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE,
    CONSTRAINT fk_events_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    CONSTRAINT chk_event_marks CHECK ((obtained_marks IS NULL OR obtained_marks >= 0) AND (full_marks IS NULL OR full_marks >= 0))
) ENGINE=InnoDB;

CREATE INDEX idx_events_semester_date ON academic_events(semester_id, date);
CREATE INDEX idx_events_course_date ON academic_events(course_id, date);
CREATE INDEX idx_events_completed ON academic_events(course_id, is_completed);
CREATE INDEX idx_events_user ON academic_events(user_id);

-- ------------------------------------------------------------------------------
-- 7. COURSE_ASSESSMENT_STRUCTURES TABLE (1:1 Marks Distribution per Course)
-- ------------------------------------------------------------------------------
CREATE TABLE course_assessment_structures (
    id VARCHAR(36) PRIMARY KEY,                         -- UUID
    user_id VARCHAR(36) NULL,                           -- FK -> users.id
    course_id VARCHAR(36) NOT NULL UNIQUE,              -- 1:1 FK -> courses.id
    semester_id VARCHAR(36) NOT NULL,                   -- FK -> semesters.id
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

    CONSTRAINT fk_assess_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_assess_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    CONSTRAINT fk_assess_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE
) ENGINE=InnoDB;

CREATE INDEX idx_assess_user_semester ON course_assessment_structures(user_id, semester_id);

-- ------------------------------------------------------------------------------
-- 8. ASSESSMENT_COMPONENTS TABLE (1:N Normalized Marks Components)
-- ------------------------------------------------------------------------------
CREATE TABLE assessment_components (
    id VARCHAR(36) PRIMARY KEY,                         -- UUID
    structure_id VARCHAR(36) NOT NULL,                  -- FK -> course_assessment_structures.id
    name VARCHAR(150) NOT NULL,
    allocated_marks DECIMAL(6,2) NOT NULL,
    is_optional BOOLEAN NOT NULL DEFAULT FALSE,
    sort_order INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

    CONSTRAINT fk_component_structure FOREIGN KEY (structure_id) REFERENCES course_assessment_structures(id) ON DELETE CASCADE,
    CONSTRAINT chk_component_marks CHECK (allocated_marks >= 0)
) ENGINE=InnoDB;

CREATE INDEX idx_components_structure ON assessment_components(structure_id, sort_order);

-- ------------------------------------------------------------------------------
-- 9. STUDY_RESOURCES TABLE (Dual-Mode Study Vault: Local Files + Google Drive + Links)
-- ------------------------------------------------------------------------------
CREATE TABLE study_resources (
    id VARCHAR(36) PRIMARY KEY,                         -- UUID
    user_id VARCHAR(36) NULL,                           -- FK -> users.id
    semester_id VARCHAR(36) NULL,                       -- Optional FK -> semesters.id
    course_id VARCHAR(36) NULL,                         -- Optional FK -> courses.id (NULL = General / Question Bank)
    title VARCHAR(200) NOT NULL,
    category ENUM('Combined Notes', 'Question Bank', 'Lecture Slides', 'Formula Sheet', 'Lab Manual', 'Handwritten Image', 'Other') NOT NULL DEFAULT 'Combined Notes',
    storage_provider ENUM('local', 'google_drive', 'external_link') NOT NULL DEFAULT 'local',
    file_name VARCHAR(255) NOT NULL DEFAULT '',
    mime_type VARCHAR(120) NOT NULL DEFAULT '',
    file_size INT NOT NULL DEFAULT 0,
    storage_path VARCHAR(500) NOT NULL DEFAULT '',      -- Safe relative filename under server/uploads/<userId>/
    drive_file_id VARCHAR(200) NULL,
    external_url VARCHAR(1000) NULL,
    shared_by VARCHAR(150) NOT NULL DEFAULT '',         -- Friend / author name
    description TEXT NULL,
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,           -- Pinned = Exam Ultimate PDF / Starred
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3),

    CONSTRAINT fk_resources_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    CONSTRAINT fk_resources_semester FOREIGN KEY (semester_id) REFERENCES semesters(id) ON DELETE CASCADE,
    CONSTRAINT fk_resources_course FOREIGN KEY (course_id) REFERENCES courses(id) ON DELETE CASCADE,
    CONSTRAINT chk_resource_file_size CHECK (file_size >= 0)
) ENGINE=InnoDB;

CREATE INDEX idx_resources_user_course ON study_resources(user_id, course_id);
CREATE INDEX idx_resources_semester ON study_resources(semester_id, is_pinned);
CREATE INDEX idx_resources_category ON study_resources(user_id, category);

-- ------------------------------------------------------------------------------
-- 10. MIGRATION_LOGS TABLE (One-Time Legacy Claim Audit Lock)
-- ------------------------------------------------------------------------------
CREATE TABLE migration_logs (
    id VARCHAR(36) PRIMARY KEY,
    migration_key VARCHAR(100) NOT NULL UNIQUE,
    claimed_by VARCHAR(36) NOT NULL,
    claimed_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    semesters_migrated INT NOT NULL DEFAULT 0,
    courses_migrated INT NOT NULL DEFAULT 0,
    class_instances_migrated INT NOT NULL DEFAULT 0,
    academic_events_migrated INT NOT NULL DEFAULT 0,
    total_migrated INT NOT NULL DEFAULT 0,
    created_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    updated_at DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3) ON UPDATE CURRENT_TIMESTAMP(3)
) ENGINE=InnoDB;

-- ==============================================================================
-- RELATIONAL VIEWS (Virtual Tables)
-- ==============================================================================

CREATE OR REPLACE VIEW v_weekly_timetable AS
SELECT
    s.id AS schedule_id,
    c.id AS course_id,
    c.user_id,
    sem.name AS semester_name,
    c.course_code,
    c.course_name,
    c.color,
    s.day_of_week,
    s.start_time,
    s.end_time,
    s.room,
    s.type,
    c.instructor
FROM course_schedules s
INNER JOIN courses c ON s.course_id = c.id
INNER JOIN semesters sem ON c.semester_id = sem.id
WHERE c.is_archived = FALSE AND sem.is_active = TRUE;

CREATE OR REPLACE VIEW v_upcoming_deadlines AS
SELECT
    e.id AS event_id,
    e.user_id,
    e.title,
    e.event_type,
    e.date AS deadline_date,
    e.date_string,
    c.course_code,
    c.course_name,
    e.room,
    e.description,
    DATEDIFF(e.date, CURDATE()) AS days_remaining
FROM academic_events e
LEFT JOIN courses c ON e.course_id = c.id
WHERE e.date >= CURDATE()
ORDER BY e.date ASC;

-- ==============================================================================
-- STORED PROCEDURE & AUDIT TRIGGER
-- ==============================================================================

DELIMITER //

DROP PROCEDURE IF EXISTS sp_get_bunk_and_recovery //
CREATE PROCEDURE sp_get_bunk_and_recovery(
    IN p_course_id VARCHAR(36),
    IN p_target_percent DECIMAL(5,2),
    OUT p_attended INT,
    OUT p_missed INT,
    OUT p_current_percent DECIMAL(5,2),
    OUT p_bunk_allowance INT,
    OUT p_recovery_required INT
)
BEGIN
    DECLARE v_target DECIMAL(5,4);
    DECLARE v_decided INT;

    SET v_target = p_target_percent / 100.0;

    -- Count attended and missed classes only for scheduled (non-cancelled, non-holiday) classes
    SELECT
        COALESCE(SUM(CASE WHEN attendance_status = 'attended' THEN 1 ELSE 0 END), 0),
        COALESCE(SUM(CASE WHEN attendance_status = 'missed' THEN 1 ELSE 0 END), 0)
    INTO p_attended, p_missed
    FROM class_instances
    WHERE course_id = p_course_id AND status = 'scheduled';

    SET v_decided = p_attended + p_missed;

    IF v_decided = 0 THEN
        SET p_current_percent = 0;
        SET p_bunk_allowance = 0;
        SET p_recovery_required = 0;
    ELSE
        SET p_current_percent = ROUND((p_attended * 100.0) / v_decided, 2);

        -- Bunk Allowance formula: floor( A / T - (A + M) )
        IF p_current_percent >= p_target_percent THEN
            IF p_target_percent >= 100.0 THEN
                SET p_bunk_allowance = 0;
            ELSE
                SET p_bunk_allowance = GREATEST(0, FLOOR((p_attended / v_target) - v_decided));
            END IF;
            SET p_recovery_required = 0;
        ELSE
            -- Recovery Required formula: ceil( (T * M - A * (1 - T)) / (1 - T) )
            SET p_bunk_allowance = 0;
            IF p_target_percent >= 100.0 THEN
                SET p_recovery_required = -1;
            ELSE
                SET p_recovery_required = GREATEST(0, CEIL((v_target * p_missed - p_attended * (1 - v_target)) / (1 - v_target)));
            END IF;
        END IF;
    END IF;
END //

DROP TRIGGER IF EXISTS trg_audit_class_cancellation //
CREATE TRIGGER trg_audit_class_cancellation
BEFORE UPDATE ON class_instances
FOR EACH ROW
BEGIN
    IF NEW.status = 'cancelled' AND OLD.status != 'cancelled' THEN
        SET NEW.attendance_status = 'unmarked';
        IF NEW.cancellation_reason IS NULL OR NEW.cancellation_reason = '' THEN
            SET NEW.cancellation_reason = 'Cancelled by Department / Instructor';
        END IF;
    END IF;
END //

DELIMITER ;
