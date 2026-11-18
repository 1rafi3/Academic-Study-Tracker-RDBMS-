import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { prisma } from '../config/db.js';
import {
  timeToMinutes,
  calculateDurationMinutes,
  formatTimeDisplay,
  getRoutineTimeRange,
  calculateWeeklySummary,
  extractUniqueTimeSlots,
} from '../utils/routineCalculator.js';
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

describe('=== Phase 9: Pure Routine Calculations Unit Tests ===', () => {
  it('converts time strings to minutes accurately', () => {
    expect(timeToMinutes('00:00')).toBe(0);
    expect(timeToMinutes('08:30')).toBe(510);
    expect(timeToMinutes('10:00')).toBe(600);
    expect(timeToMinutes('14:45')).toBe(885);
    expect(timeToMinutes('')).toBe(0);
  });

  it('calculates class duration in minutes correctly', () => {
    expect(calculateDurationMinutes('09:00', '10:30')).toBe(90);
    expect(calculateDurationMinutes('10:00', '11:30')).toBe(90);
    expect(calculateDurationMinutes('11:00', '14:00')).toBe(180);
    expect(calculateDurationMinutes('10:00', '09:00')).toBe(0);
  });

  it('formats time to 12-hour and 24-hour display correctly', () => {
    expect(formatTimeDisplay('09:00', false)).toBe('09:00');
    expect(formatTimeDisplay('09:00', true)).toBe('9 AM');
    expect(formatTimeDisplay('12:00', true)).toBe('12 PM');
    expect(formatTimeDisplay('14:30', true)).toBe('2:30 PM');
    expect(formatTimeDisplay('00:15', true)).toBe('12:15 AM');
  });

  it('determines dynamic time bounding range strictly matching scheduled class hours', () => {
    const range1 = getRoutineTimeRange([
      { startTime: '09:00', endTime: '10:30' },
      { startTime: '15:00', endTime: '16:30' },
    ]);
    expect(range1.startHour).toBe(9);
    expect(range1.endHour).toBe(17);

    const range2 = getRoutineTimeRange([
      { startTime: '11:00', endTime: '12:30' },
      { startTime: '13:00', endTime: '14:30' },
    ]);
    expect(range2.startHour).toBe(11);
    expect(range2.endHour).toBe(15);
  });

  it('calculates weekly summary metrics and busiest day correctly', () => {
    const schedules = [
      { courseCode: 'CSE 221', courseName: 'OOP', dayOfWeek: 'Sunday' as const, startTime: '10:00', endTime: '11:30' },
      { courseCode: 'CSE 221', courseName: 'OOP', dayOfWeek: 'Wednesday' as const, startTime: '10:00', endTime: '11:30' },
      { courseCode: 'CSE 223', courseName: 'DB', dayOfWeek: 'Sunday' as const, startTime: '12:00', endTime: '14:00' },
    ];

    const summary = calculateWeeklySummary(schedules);
    expect(summary.totalClasses).toBe(3);
    expect(summary.totalHours).toBe(5);
    expect(summary.busiestDay).toBe('Sunday');
  });

  it('extracts unique time slots matching university routine format', () => {
    const schedules = [
      { startTime: '09:00', endTime: '10:30' },
      { startTime: '10:30', endTime: '12:00' },
      { startTime: '13:30', endTime: '15:00' },
      { startTime: '15:00', endTime: '16:30' },
      { startTime: '09:00', endTime: '10:30' },
    ];

    const slots = extractUniqueTimeSlots(schedules);
    expect(slots.length).toBe(4);
    expect(slots[0].label12).toBe('9 AM - 10:30 AM');
    expect(slots[1].label12).toBe('10:30 AM - 12 PM');
    expect(slots[2].label12).toBe('1:30 PM - 3 PM');
    expect(slots[3].label12).toBe('3 PM - 4:30 PM');
  });
});

describe('=== Phase 9: Course Schedule Integration for Routine Tests (MySQL RDBMS) ===', () => {
  it('retrieves courses with relational course_schedules to build routine dynamically', async () => {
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

    await prisma.course.create({
      data: {
        courseCode: 'CSE 221',
        courseName: 'Object Oriented Programming',
        credit: 3,
        instructor: 'Dr. John',
        color: '#6366f1',
        semesterId: sem.id,
        schedules: {
          create: [
            { dayOfWeek: 'Sunday', startTime: '10:00', endTime: '11:30', room: 'Room 302', type: 'Lecture' },
            { dayOfWeek: 'Wednesday', startTime: '10:00', endTime: '11:30', room: 'Room 302', type: 'Lecture' },
          ],
        },
      },
    });

    await prisma.course.create({
      data: {
        courseCode: 'CSE 222',
        courseName: 'OOP Lab',
        credit: 1.5,
        instructor: 'Lab Instructor',
        color: '#10b981',
        semesterId: sem.id,
        schedules: {
          create: [
            { dayOfWeek: 'Sunday', startTime: '12:00', endTime: '15:00', room: 'Lab 2', type: 'Lab' },
          ],
        },
      },
    });

    const res = await request(app).get(`/api/courses?semesterId=${sem.id}`);
    expect(res.status).toBe(200);
    expect(res.body.data.length).toBe(2);

    const allSchedules = res.body.data.flatMap((c: any) =>
      c.schedules.map((s: any) => ({ ...s, courseCode: c.courseCode, courseName: c.courseName }))
    );

    expect(allSchedules.length).toBe(3);
    const sundayClasses = allSchedules.filter((s: any) => s.dayOfWeek === 'Sunday');
    expect(sundayClasses.length).toBe(2);
    expect(sundayClasses[0].room).toBe('Room 302');
    expect(sundayClasses[1].room).toBe('Lab 2');
  });
});
