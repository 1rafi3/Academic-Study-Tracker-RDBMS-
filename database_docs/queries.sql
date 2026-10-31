-- ==============================================================================
-- ACADEMIC STUDY TRACKER — ADVANCED SQL QUERIES, VIEWS, PROCEDURES & TRIGGERS
-- Target RDBMS: MySQL 8.0+ / MariaDB 10.4+ (XAMPP Ready)
-- Purpose: Analytical JOIN Queries, Relational Views, Stored Procedures & Triggers
-- ==============================================================================

USE academic_tracker_db;

-- ==============================================================================
-- SECTION A: CORE RELATIONAL JOINS & AGGREGATIONS
-- ==============================================================================

-- 1. Course Attendance Summary Report (LEFT JOIN + GROUP BY + Conditional Aggregation)
-- Calculates Decided Classes, Attended, Missed, Exact Percentage, and Risk Status
SELECT
    c.course_code AS 'Course Code',
    c.course_name AS 'Course Name',
    c.credit AS 'Credits',
    c.instructor AS 'Instructor',
    SUM(CASE WHEN ci.status = 'scheduled' AND ci.attendance_status = 'attended' THEN 1 ELSE 0 END) AS 'Attended',
    SUM(CASE WHEN ci.status = 'scheduled' AND ci.attendance_status = 'missed' THEN 1 ELSE 0 END) AS 'Missed',
    SUM(CASE WHEN ci.status = 'scheduled' AND ci.attendance_status IN ('attended', 'missed') THEN 1 ELSE 0 END) AS 'Decided Classes',
    COALESCE(ROUND(
        (SUM(CASE WHEN ci.status = 'scheduled' AND ci.attendance_status = 'attended' THEN 1 ELSE 0 END) * 100.0) /
        NULLIF(SUM(CASE WHEN ci.status = 'scheduled' AND ci.attendance_status IN ('attended', 'missed') THEN 1 ELSE 0 END), 0),
        2
    ), 0.00) AS 'Attendance (%)',
    CASE
        WHEN SUM(CASE WHEN ci.status = 'scheduled' AND ci.attendance_status IN ('attended', 'missed') THEN 1 ELSE 0 END) = 0 THEN 'NO DATA'
        WHEN (SUM(CASE WHEN ci.status = 'scheduled' AND ci.attendance_status = 'attended' THEN 1 ELSE 0 END) * 100.0) /
             SUM(CASE WHEN ci.status = 'scheduled' AND ci.attendance_status IN ('attended', 'missed') THEN 1 ELSE 0 END) >= 80.0 THEN 'SAFE'
        WHEN (SUM(CASE WHEN ci.status = 'scheduled' AND ci.attendance_status = 'attended' THEN 1 ELSE 0 END) * 100.0) /
             SUM(CASE WHEN ci.status = 'scheduled' AND ci.attendance_status IN ('attended', 'missed') THEN 1 ELSE 0 END) >= 75.0 THEN 'WARNING'
        ELSE 'DANGER'
    END AS 'Risk Status'
FROM courses c
LEFT JOIN class_instances ci ON c.id = ci.course_id
WHERE c.is_archived = FALSE
GROUP BY c.id, c.course_code, c.course_name, c.credit, c.instructor
ORDER BY c.course_code ASC;

-- 2. Full Schedule with Associated Academic Events (INNER JOIN + LEFT JOIN)
SELECT
    ci.date_string AS 'Date',
    ci.day_of_week AS 'Day',
    ci.start_time AS 'Start Time',
    ci.end_time AS 'End Time',
    c.course_code AS 'Course',
    ci.type AS 'Type',
    ci.room AS 'Room',
    ci.status AS 'Class Status',
    ci.attendance_status AS 'Attendance',
    NULLIF(ci.topic, '') AS 'Lecture Topic',
    COALESCE(e.title, 'No Event') AS 'Event / Exam'
FROM class_instances ci
INNER JOIN courses c ON ci.course_id = c.id
LEFT JOIN academic_events e ON e.course_id = c.id AND e.date = ci.date
ORDER BY ci.date ASC, ci.start_time ASC;

-- 3. Subquery with HAVING Clause: Courses Below 75% Attendance Threshold
SELECT
    c.course_code,
    c.course_name,
    sub.attended_count,
    sub.missed_count,
    sub.attendance_rate
FROM courses c
INNER JOIN (
    SELECT
        course_id,
        SUM(CASE WHEN attendance_status = 'attended' THEN 1 ELSE 0 END) AS attended_count,
        SUM(CASE WHEN attendance_status = 'missed' THEN 1 ELSE 0 END) AS missed_count,
        ROUND(
            (SUM(CASE WHEN attendance_status = 'attended' THEN 1 ELSE 0 END) * 100.0) /
            COUNT(*),
            2
        ) AS attendance_rate
    FROM class_instances
    WHERE status = 'scheduled' AND attendance_status IN ('attended', 'missed')
    GROUP BY course_id
    HAVING attendance_rate < 75.0
) sub ON c.id = sub.course_id;

-- ==============================================================================
-- SECTION B: QUERYING THE RELATIONAL VIEWS
-- ==============================================================================

-- Weekly Timetable Virtual View
SELECT * FROM v_weekly_timetable ORDER BY FIELD(day_of_week, 'Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'), start_time;

-- Upcoming Deadlines Virtual View
SELECT * FROM v_upcoming_deadlines;

-- ==============================================================================
-- SECTION C: CALLING THE STORED PROCEDURE
-- ==============================================================================

-- Example call for course 'CSE 224' targeting 75% attendance:
-- SET @c_id = (SELECT id FROM courses WHERE course_code = 'CSE 224' LIMIT 1);
-- CALL sp_get_bunk_and_recovery(@c_id, 75.00, @att, @mis, @pct, @bunk, @rec);
-- SELECT @att AS Attended, @mis AS Missed, @pct AS 'Current (%)', @bunk AS 'Can Bunk', @rec AS 'Need To Attend';
