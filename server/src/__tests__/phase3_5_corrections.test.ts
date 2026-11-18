import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { prisma } from '../config/db.js';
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

describe('=== Phase 3.5 Corrections & Enhancements (MySQL RDBMS) ===', () => {
  let semesterId: string;

  beforeEach(async () => {
    const sem = await prisma.semester.create({
      data: {
        name: '2026 Fall Test',
        year: 2026,
        term: 'Fall',
        startDate: new Date('2026-09-01T00:00:00.000Z'),
        endDate: new Date('2026-09-14T00:00:00.000Z'),
        isActive: true,
      },
    });
    semesterId = sem.id;
  });

  it('1. DELETE /api/class-instances/:id - removes a specific class instance', async () => {
    await prisma.course.create({
      data: {
        courseCode: 'CSE 221',
        courseName: 'OOP',
        semesterId,
        credit: 3,
        schedules: {
          create: [
            { dayOfWeek: 'Sunday', startTime: '10:00', endTime: '11:30', room: 'Room 302' },
          ],
        },
      },
    });

    await request(app).post('/api/class-instances/generate').send({ semesterId });

    const instances = await prisma.classInstance.findMany({ where: { semesterId } });
    expect(instances.length).toBeGreaterThan(0);

    const targetId = instances[0].id;
    const delRes = await request(app).delete(`/api/class-instances/${targetId}`);
    expect(delRes.status).toBe(200);
    expect(delRes.body.success).toBe(true);

    const check = await prisma.classInstance.findUnique({ where: { id: targetId } });
    expect(check).toBeNull();
  });

  it('2. PUT /api/courses/:id - allows updating inline schedules atomically', async () => {
    const course = await prisma.course.create({
      data: {
        courseCode: 'CSE 301',
        courseName: 'Algorithms',
        semesterId,
        credit: 3,
        schedules: {
          create: [
            { dayOfWeek: 'Sunday', startTime: '09:00', endTime: '10:30', room: 'Room 101' },
          ],
        },
      },
    });

    const updateRes = await request(app)
      .put(`/api/courses/${course.id}`)
      .send({
        courseCode: 'CSE 301',
        courseName: 'Algorithms & Complexity',
        schedules: [
          { dayOfWeek: 'Sunday', startTime: '09:00', endTime: '10:30', room: 'Room 101' },
          { dayOfWeek: 'Wednesday', startTime: '14:00', endTime: '15:30', room: 'Lab 2' },
        ],
      });

    expect(updateRes.status).toBe(200);
    expect(updateRes.body.data.courseName).toBe('Algorithms & Complexity');
    expect(updateRes.body.data.schedules.length).toBe(2);
    expect(updateRes.body.data.schedules[1].dayOfWeek).toBe('Wednesday');
  });

  it('3. PUT /api/courses/:id - allows unarchiving/restoring an archived course', async () => {
    const course = await prisma.course.create({
      data: {
        courseCode: 'CSE 400',
        courseName: 'Thesis',
        semesterId,
        credit: 6,
        isArchived: true,
      },
    });

    const restoreRes = await request(app)
      .put(`/api/courses/${course.id}`)
      .send({ isArchived: false });

    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.isArchived).toBe(false);

    const listRes = await request(app).get(`/api/courses?semesterId=${semesterId}`);
    expect(listRes.body.count).toBe(1);
    expect(listRes.body.data[0].courseCode).toBe('CSE 400');
  });

  it('4. PUT /api/semesters/:id - allows unarchiving/restoring an archived semester', async () => {
    const sem = await prisma.semester.create({
      data: {
        name: '2025 Summer',
        year: 2025,
        term: 'Summer',
        startDate: new Date('2025-06-01T00:00:00.000Z'),
        endDate: new Date('2025-08-15T00:00:00.000Z'),
        isActive: false,
        isArchived: true,
      },
    });

    const restoreRes = await request(app)
      .put(`/api/semesters/${sem.id}`)
      .send({ isArchived: false });

    expect(restoreRes.status).toBe(200);
    expect(restoreRes.body.data.isArchived).toBe(false);

    const listRes = await request(app).get('/api/semesters');
    const found = listRes.body.data.some((s: any) => s._id === sem.id);
    expect(found).toBe(true);
  });
});
