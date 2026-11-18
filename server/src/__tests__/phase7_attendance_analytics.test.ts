import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { prisma } from '../config/db.js';
import {
  calculateAttendancePercentage,
  calculateBunkAllowance,
  calculateRecoveryRequirement,
  classifyAttendanceStatus,
} from '../utils/analyticsCalculator.js';
import { setupTestDB, teardownTestDB, resetTestDB } from './testHelper.js';

beforeAll(async () => {
  await setupTestDB();
});

afterAll(async () => {
  await teardownTestDB();
});

beforeEach(async () => {
  await resetTestDB();
});

describe('=== Phase 7: Pure Mathematical Calculator Unit Tests ===', () => {
  it('calculates attendance percentage correctly and avoids NaN', () => {
    expect(calculateAttendancePercentage(0, 0)).toBe(0);
    expect(calculateAttendancePercentage(15, 3)).toBe(83.33);
    expect(calculateAttendancePercentage(20, 0)).toBe(100);
    expect(calculateAttendancePercentage(0, 5)).toBe(0);
  });

  it('classifies attendance status correctly', () => {
    expect(classifyAttendanceStatus(0, 75, false)).toBe('NO_DATA');
    expect(classifyAttendanceStatus(82, 75, true)).toBe('SAFE');
    expect(classifyAttendanceStatus(77, 75, true)).toBe('WARNING');
    expect(classifyAttendanceStatus(75, 75, true)).toBe('WARNING');
    expect(classifyAttendanceStatus(74.9, 75, true)).toBe('DANGER');
  });

  it('calculates bunk allowance accurately for normal cases and edge cases', () => {
    expect(calculateBunkAllowance(20, 4, 75)).toBe(2);
    expect(calculateBunkAllowance(15, 5, 75)).toBe(0);
    expect(calculateBunkAllowance(14, 6, 75)).toBe(0);
    expect(calculateBunkAllowance(0, 0, 75)).toBe(0);
    expect(calculateBunkAllowance(10, 0, 100)).toBe(0);
  });

  it('calculates recovery requirement accurately', () => {
    expect(calculateRecoveryRequirement(15, 7, 75)).toBe(6);
    expect(calculateRecoveryRequirement(20, 4, 75)).toBe(0);
    expect(calculateRecoveryRequirement(15, 5, 75)).toBe(0);
    expect(calculateRecoveryRequirement(0, 0, 75)).toBe(0);
    expect(calculateRecoveryRequirement(10, 1, 100)).toBe(-1);
  });
});

describe('=== Phase 7: Analytics API Endpoints Integration Tests (MySQL RDBMS) ===', () => {
  let semesterId: string;
  let course1Id: string;
  let course2Id: string;

  beforeEach(async () => {
    const sem = await prisma.semester.create({
      data: {
        name: 'Spring 2026',
        year: 2026,
        term: 'Spring',
        startDate: new Date('2026-01-10T00:00:00.000Z'),
        endDate: new Date('2026-05-30T00:00:00.000Z'),
        isActive: true,
      },
    });
    semesterId = sem.id;

    const c1 = await prisma.course.create({
      data: {
        courseCode: 'CSE 221',
        courseName: 'Algorithms',
        credit: 3,
        color: '#6366f1',
        semesterId: sem.id,
        schedules: {
          create: [{ dayOfWeek: 'Sunday', startTime: '10:00', endTime: '11:30' }],
        },
      },
    });
    course1Id = c1.id;

    const c2 = await prisma.course.create({
      data: {
        courseCode: 'CSE 202',
        courseName: 'Database Systems',
        credit: 3,
        color: '#10b981',
        semesterId: sem.id,
        schedules: {
          create: [{ dayOfWeek: 'Monday', startTime: '12:00', endTime: '13:30' }],
        },
      },
    });
    course2Id = c2.id;

    const c1Instances: any[] = [];
    for (let i = 0; i < 20; i++) {
      c1Instances.push({
        courseId: c1.id,
        semesterId: sem.id,
        date: new Date(`2026-02-${String(i + 1).padStart(2, '0')}T00:00:00.000Z`),
        dateString: `2026-02-${String(i + 1).padStart(2, '0')}`,
        dayOfWeek: 'Sunday',
        startTime: '10:00',
        endTime: '11:30',
        status: 'scheduled',
        attendanceStatus: 'attended',
      });
    }
    for (let i = 0; i < 4; i++) {
      c1Instances.push({
        courseId: c1.id,
        semesterId: sem.id,
        date: new Date(`2026-03-${String(i + 1).padStart(2, '0')}T00:00:00.000Z`),
        dateString: `2026-03-${String(i + 1).padStart(2, '0')}`,
        dayOfWeek: 'Sunday',
        startTime: '10:00',
        endTime: '11:30',
        status: 'scheduled',
        attendanceStatus: 'missed',
      });
    }
    c1Instances.push({
      courseId: c1.id,
      semesterId: sem.id,
      date: new Date('2026-03-10T00:00:00.000Z'),
      dateString: '2026-03-10',
      dayOfWeek: 'Sunday',
      startTime: '10:00',
      endTime: '11:30',
      status: 'cancelled',
      cancellationReason: 'Storm',
      attendanceStatus: 'unmarked',
    });
    c1Instances.push({
      courseId: c1.id,
      semesterId: sem.id,
      date: new Date('2026-03-17T00:00:00.000Z'),
      dateString: '2026-03-17',
      dayOfWeek: 'Sunday',
      startTime: '10:00',
      endTime: '11:30',
      status: 'holiday',
      holidayName: 'National Holiday',
      attendanceStatus: 'unmarked',
    });
    await prisma.classInstance.createMany({ data: c1Instances });

    const c2Instances: any[] = [];
    for (let i = 0; i < 15; i++) {
      c2Instances.push({
        courseId: c2.id,
        semesterId: sem.id,
        date: new Date(`2026-02-${String(i + 1).padStart(2, '0')}T00:00:00.000Z`),
        dateString: `2026-02-${String(i + 1).padStart(2, '0')}`,
        dayOfWeek: 'Monday',
        startTime: '12:00',
        endTime: '13:30',
        status: 'scheduled',
        attendanceStatus: 'attended',
      });
    }
    for (let i = 0; i < 7; i++) {
      c2Instances.push({
        courseId: c2.id,
        semesterId: sem.id,
        date: new Date(`2026-03-${String(i + 1).padStart(2, '0')}T00:00:00.000Z`),
        dateString: `2026-03-${String(i + 1).padStart(2, '0')}`,
        dayOfWeek: 'Monday',
        startTime: '12:00',
        endTime: '13:30',
        status: 'scheduled',
        attendanceStatus: 'missed',
      });
    }
    await prisma.classInstance.createMany({ data: c2Instances });
  });

  it('retrieves full attendance analytics with default 75% target', async () => {
    const res = await request(app).get(`/api/analytics/attendance?semesterId=${semesterId}`);

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);

    const { targetPercentage, overall, courses } = res.body.data;
    expect(targetPercentage).toBe(75);

    const cse221 = courses.find((c: any) => c.courseCode === 'CSE 221');
    expect(cse221).toBeDefined();
    expect(cse221.attended).toBe(20);
    expect(cse221.missed).toBe(4);
    expect(cse221.cancelled).toBe(1);
    expect(cse221.holiday).toBe(1);
    expect(cse221.percentage).toBe(83.33);
    expect(cse221.status).toBe('SAFE');
    expect(cse221.canBunk).toBe(2);
    expect(cse221.needToAttend).toBe(0);

    const cse202 = courses.find((c: any) => c.courseCode === 'CSE 202');
    expect(cse202).toBeDefined();
    expect(cse202.attended).toBe(15);
    expect(cse202.missed).toBe(7);
    expect(cse202.percentage).toBe(68.18);
    expect(cse202.status).toBe('DANGER');
    expect(cse202.canBunk).toBe(0);
    expect(cse202.needToAttend).toBe(6);

    expect(overall.attended).toBe(35);
    expect(overall.missed).toBe(11);
    expect(overall.decided).toBe(46);
    expect(overall.percentage).toBe(76.09);
    expect(overall.status).toBe('WARNING');
  });

  it('supports custom target percentage (e.g. 85%) and re-evaluates risk dynamically', async () => {
    const res = await request(app).get(
      `/api/analytics/attendance?semesterId=${semesterId}&target=85`
    );

    expect(res.status).toBe(200);
    const { targetPercentage, courses } = res.body.data;
    expect(targetPercentage).toBe(85);

    const cse221 = courses.find((c: any) => c.courseCode === 'CSE 221');
    expect(cse221.status).toBe('DANGER');
    expect(cse221.canBunk).toBe(0);
    expect(cse221.needToAttend).toBe(3);
  });

  it('filters analytics strictly by specific courseId', async () => {
    const res = await request(app).get(`/api/analytics/attendance?courseId=${course1Id}`);

    expect(res.status).toBe(200);
    expect(res.body.data.courses.length).toBe(1);
    expect(res.body.data.courses[0].courseCode).toBe('CSE 221');
  });
});
