import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { prisma } from '../config/db.js';
import { setupTestDB, teardownTestDB, resetTestDB, ensureTestUser } from './testHelper.js';

beforeAll(async () => {
  await setupTestDB();
});

afterAll(async () => {
  await teardownTestDB();
});

beforeEach(async () => {
  await resetTestDB();
});

describe('=== RDBMS Relational Integrity & Constraint Tests (MySQL InnoDB) ===', () => {
  it('1. Enforces ON DELETE CASCADE from Semester -> Course -> CourseSchedule -> ClassInstance -> AcademicEvent', async () => {
    await ensureTestUser('user_cascade', 'cascade@university.edu', 'Cascade Student');

    const sem = await prisma.semester.create({
      data: {
        userId: 'user_cascade',
        name: 'Fall 2026',
        year: 2026,
        term: 'Fall',
        startDate: new Date('2026-09-01T00:00:00.000Z'),
        endDate: new Date('2026-12-20T00:00:00.000Z'),
      },
    });

    const course = await prisma.course.create({
      data: {
        userId: 'user_cascade',
        semesterId: sem.id,
        courseCode: 'CSE 224',
        courseName: 'Database Management System',
        schedules: {
          create: [{ dayOfWeek: 'Sunday', startTime: '09:30', endTime: '11:00', room: 'Lab 1' }],
        },
      },
      include: { schedules: true },
    });

    await prisma.classInstance.create({
      data: {
        userId: 'user_cascade',
        courseId: course.id,
        semesterId: sem.id,
        scheduleId: course.schedules[0].id,
        date: new Date('2026-09-06T00:00:00.000Z'),
        dateString: '2026-09-06',
        dayOfWeek: 'Sunday',
        startTime: '09:30',
        endTime: '11:00',
        attendanceStatus: 'attended',
      },
    });

    await prisma.academicEvent.create({
      data: {
        userId: 'user_cascade',
        semesterId: sem.id,
        courseId: course.id,
        title: 'Midterm Viva',
        eventType: 'Viva',
        date: new Date('2026-10-15T00:00:00.000Z'),
        dateString: '2026-10-15',
      },
    });

    // Deleting semester in MySQL should cascade down and remove every child row
    await prisma.semester.delete({ where: { id: sem.id } });

    expect(await prisma.course.count()).toBe(0);
    expect(await prisma.courseSchedule.count()).toBe(0);
    expect(await prisma.classInstance.count()).toBe(0);
    expect(await prisma.academicEvent.count()).toBe(0);
  });

  it('2. Enforces ON DELETE SET NULL on ClassInstance.scheduleId when CourseSchedule is removed', async () => {
    const sem = await prisma.semester.create({
      data: {
        name: 'Fall 2026',
        year: 2026,
        term: 'Fall',
        startDate: new Date('2026-09-01T00:00:00.000Z'),
        endDate: new Date('2026-12-20T00:00:00.000Z'),
      },
    });

    const course = await prisma.course.create({
      data: {
        semesterId: sem.id,
        courseCode: 'CSE 224',
        courseName: 'DBMS',
        schedules: {
          create: [{ dayOfWeek: 'Monday', startTime: '10:00', endTime: '11:30' }],
        },
      },
      include: { schedules: true },
    });

    const schedId = course.schedules[0].id;

    const inst = await prisma.classInstance.create({
      data: {
        courseId: course.id,
        semesterId: sem.id,
        scheduleId: schedId,
        date: new Date('2026-09-07T00:00:00.000Z'),
        dateString: '2026-09-07',
        dayOfWeek: 'Monday',
        startTime: '10:00',
        endTime: '11:30',
        attendanceStatus: 'attended',
        topic: 'ER Modeling & 3NF',
      },
    });

    // Delete parent CourseSchedule
    await prisma.courseSchedule.delete({ where: { id: schedId } });

    // Historical ClassInstance survives with scheduleId set cleanly to NULL
    const preserved = await prisma.classInstance.findUnique({ where: { id: inst.id } });
    expect(preserved).not.toBeNull();
    expect(preserved?.scheduleId).toBeNull();
    expect(preserved?.attendanceStatus).toBe('attended');
    expect(preserved?.topic).toBe('ER Modeling & 3NF');
  });

  it('3. Rejects Foreign Key violation when referencing non-existent Semester ID', async () => {
    await expect(
      prisma.course.create({
        data: {
          semesterId: '00000000-0000-4000-8000-000000000000',
          courseCode: 'CSE 999',
          courseName: 'Orphan Course',
        },
      })
    ).rejects.toThrow();
  });

  it('4. Enforces Composite Unique constraint uq_class_course_datetime at DB level', async () => {
    const sem = await prisma.semester.create({
      data: {
        name: 'Fall 2026',
        year: 2026,
        term: 'Fall',
        startDate: new Date('2026-09-01T00:00:00.000Z'),
        endDate: new Date('2026-12-20T00:00:00.000Z'),
      },
    });

    const course = await prisma.course.create({
      data: {
        semesterId: sem.id,
        courseCode: 'CSE 224',
        courseName: 'DBMS',
      },
    });

    await prisma.classInstance.create({
      data: {
        courseId: course.id,
        semesterId: sem.id,
        date: new Date('2026-09-07T00:00:00.000Z'),
        dateString: '2026-09-07',
        dayOfWeek: 'Monday',
        startTime: '10:00',
        endTime: '11:30',
      },
    });

    await expect(
      prisma.classInstance.create({
        data: {
          courseId: course.id,
          semesterId: sem.id,
          date: new Date('2026-09-07T00:00:00.000Z'),
          dateString: '2026-09-07',
          dayOfWeek: 'Monday',
          startTime: '10:00',
          endTime: '11:30',
        },
      })
    ).rejects.toThrow();
  });
});
