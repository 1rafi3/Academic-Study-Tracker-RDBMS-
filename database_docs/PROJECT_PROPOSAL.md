# PROJECT PROPOSAL

**Course Title:** Database Management System  
**Course Code:** CSE 224  

---

### Submitted To:
**Shrabanti Chowdhury**  
Senior Lecturer  
Department of Computer Science and Engineering  
Metropolitan University, Sylhet, Bangladesh  

---

### Submitted By:
1. **MD Sheik Rafiwol Karim Rafi**  
   ID: 251-115-150
2. **Merajun Tahera**  
   ID: 251-115-103   

**Batch:** 62nd || **Section:** C  
Department of Computer Science & Engineering (CSE)  
Metropolitan University, Sylhet, Bangladesh  

**Submission Date:** 27 October 2026  

---

## Project Title:
**Academic Study Tracker & Attendance Analytics Relational Database System**

---

## Introduction:
University students in modern academic environments face significant administrative and scheduling challenges. Managing multiple semesters, fluctuating course routines, varying class timings, and continuous coursework deadlines often leads to poor time management and attendance deficiencies. In many institutions, maintaining a minimum attendance threshold (typically 75% or 80%) is mandatory for final examination eligibility; yet, students lack real-time computational tools to determine their attendance risk levels, bunk allowances, or recovery requirements.

To address these challenges, this project presents the **Academic Study Tracker & Attendance Analytics System**—a full-stack web portal driven by a structured **Relational Database Management System (MySQL)**. The system models the university academic ecosystem, automatically generates semester-long calendar schedules, preserves historical records during mid-semester routine changes, and calculates real-time attendance analytics using relational queries, constraints, and stored procedures.

---

## Objectives:
i. To design and implement a normalized (3NF) relational database schema for university academic tracking.  
ii. To provide an automated routine-to-calendar generation engine that accounts for official national and religious public holidays.  
iii. To implement dynamic schedule synchronization that preserves attendance and study notes during mid-term timetable revisions.  
iv. To compute mathematical attendance metrics, including exact percentages, bunk allowances, and recovery class forecasts.  
v. To demonstrate practical implementation of core DBMS concepts, including Foreign Key Cascade Rules, Composite Unique Constraints, Relational Views, Stored Procedures, Triggers, and ACID transactions.  

---

## System Features & Modules:

### 1. Semester & Course Management Module
* **Semester Lifecycle Management:**  
  Students can create, activate, and archive academic semesters with defined date ranges (`start_date` to `end_date`), term types, and academic years.
* **Course Cataloging & Credit Weighting:**  
  Allows registering courses with course codes, credit weights, instructor details, syllabus descriptions, and custom color tagging.
* **Weekly Schedule Slotting:**  
  Enables configuring recurring weekly timetable slots (Day of week, start time, end time, room number, and class type such as Lecture, Lab, or Tutorial).

### 2. Routine Automation & Calendar Generation Module
* **Automated Class Instance Generation:**  
  Traverses the entire semester duration and automatically generates individual lecture instances based on weekly routines using bulk relational operations.
* **Holiday Integration:**  
  Automatically identifies Bangladesh national and lunar public holidays (e.g., Eid, Independence Day, Pohela Boishakh) and marks calendar slots as official holidays.
* **Mid-Semester Routine Synchronization:**  
  A smart sync algorithm handles routine revisions by pruning only future unmarked placeholder slots while strictly preserving past attended classes, lecture notes, and homework.

### 3. Attendance Tracking & Analytics Module
* **Three-State Attendance Recording:**  
  Students can mark each class instance as `Attended`, `Missed`, or `Unmarked`.
* **Cancelled Class Distinction:**  
  Cancelled classes are distinctly flagged with reasons (e.g., faculty illness, university closure) and excluded from negative attendance penalty calculations.
* **Live Bunk & Recovery Analytics:**  
  Computes exact attendance percentages, classifies risk (`SAFE`, `WARNING`, `DANGER`), and calculates:
  - **Bunk Allowance:** How many future classes can be skipped while staying above target (e.g., 75%).
  - **Recovery Requirement:** How many consecutive classes must be attended to recover from a penalty status.

### 4. Study Notes & Academic Events Module
* **Chronological Lecture Timeline:**  
  Students can maintain lecture topics, detailed study summaries, and homework deadlines associated with specific lecture instances.
* **Academic Events & Deadlines:**  
  Tracks upcoming Quizzes, Midterms, Lab Finals, Assignments, and Project presentations with countdown days remaining.

### 5. Database Administration & Portability Module
* **Database Disaster Recovery & Backup:**  
  Provides full database JSON/SQL export and atomic restoration with schema validation and foreign key remapping.
* **CSV Data Export:**  
  Generates structured CSV reports of attendance records, course directories, and academic deadlines for academic documentation.

---

## Technology Used:

* **Frontend:** React 19, TypeScript, Tailwind CSS, Lucide Icons, TanStack Query  
* **Backend:** Node.js, Express.js, Prisma ORM / Native MySQL Driver  
* **Database:** MySQL 8.0+ / MariaDB 10.4+ (InnoDB Storage Engine)  
* **Development Server & Tools:** XAMPP, MySQL Workbench, Vite  

---

## Database Operations:

* **Create (INSERT):**  
  Inserting student accounts, semesters, courses, weekly schedule slots, academic events, and bulk generation of semester class instances.
* **Read (SELECT with Multi-Table JOINs):**  
  Querying comprehensive weekly routines, timetable matrices, event deadline alerts, and aggregate attendance calculations using `INNER JOIN`, `LEFT JOIN`, `GROUP BY`, and `HAVING`.
* **Update (UPDATE):**  
  Modifying course syllabus, updating attendance status, updating lecture topics and homework details, and adjusting schedule timings.
* **Delete (DELETE with Referential Cascades):**  
  Safely archiving or removing semesters with `ON DELETE CASCADE` across courses and class instances, and pruning obsolete future slots during routine revisions.
* **Advanced DBMS Concepts Implemented:**
  - **Normalization:** Engineered in Third Normal Form (3NF) to eliminate insertion, update, and deletion anomalies.
  - **Relational Views:** Virtual views (`v_weekly_timetable`, `v_upcoming_deadlines`) for rapid data retrieval.
  - **Stored Procedures:** Server-side procedure (`sp_get_bunk_and_recovery`) for mathematical analytics execution.
  - **Audit Triggers:** Trigger (`trg_audit_class_cancellation`) to audit and auto-reset attendance on class cancellations.

---

## Expected Outcome:
The system will provide university students with a single, highly reliable academic companion that eliminates attendance anxiety, prevents missed deadlines, and streamlines timetable management. Academically, the project demonstrates proficiency in relational database architecture, ER modeling, foreign key constraints, 3NF normalization, and query optimization.

---

## Future Enhancement Plan:

### 1. Optical Character Recognition (OCR) Routine Scanner:
Implementing an OCR parser that reads photographed physical university routine sheets and automatically maps them into relational database schedule slots.

### 2. Multi-University Routine Scraper & Integration:
Automating schedule fetching by connecting to university student portals (UMS/ERP) via secure APIs or web scrapers.

### 3. Automated SMS / Email Class Notifications:
Integrating cloud notification services (e.g., Twilio or SMTP) to alert students 30 minutes before upcoming lectures, quizzes, and assignment submission deadlines.

### 4. CGPA Forecasting & Grade Analytics Engine:
Expanding the grade calculator into a full semester GPA forecasting system that predicts required grades in final exams to achieve a target CGPA.

---

## Conclusion:
The **Academic Study Tracker & Attendance Analytics System** bridges the gap between academic scheduling complexities and student time management through a robust Relational Database Management System. By combining mathematical predictive analytics with strict 3NF relational data integrity, this project delivers a practical, production-ready educational platform while fulfilling all academic criteria of the Database Management System course.
