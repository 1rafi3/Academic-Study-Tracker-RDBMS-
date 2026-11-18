import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { prisma } from '../config/db.js';
import { setupTestDB, teardownTestDB, resetTestDB, fakeUUID } from './testHelper.js';

beforeAll(async () => {
  await setupTestDB();
});

afterAll(async () => {
  await teardownTestDB();
});

beforeEach(async () => {
  await resetTestDB();
});

describe('=== Phase 11: Course Assessment Structure API Tests (MySQL RDBMS) ===', () => {
  let semesterId: string;
  let courseId: string;

  beforeEach(async () => {
    const sem = await prisma.semester.create({
      data: {
        name: 'Spring 2026',
        year: 2026,
        term: 'Spring',
        startDate: new Date('2026-01-01T00:00:00.000Z'),
        endDate: new Date('2026-05-31T00:00:00.000Z'),
        isActive: true,
      },
    });
    semesterId = sem.id;

    const course = await prisma.course.create({
      data: {
        courseCode: 'CSE 321',
        courseName: 'Operating Systems',
        credit: 3,
        color: '#6366f1',
        semesterId: sem.id,
      },
    });
    courseId = course.id;
  });

  it('returns empty structure for a new course without failing', async () => {
    const res = await request(app)
      .get(`/api/assessment-structures/${courseId}`)
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.components).toEqual([]);
    expect(res.body.data.courseId).toBe(courseId);
    expect(res.body.data.semesterId).toBe(semesterId);
  });

  it('rejects invalid course ID with 400', async () => {
    const res = await request(app)
      .get('/api/assessment-structures/invalid-id')
      .expect(400);

    expect(res.body.success).toBe(false);
  });

  it('returns 404 for non-existent course', async () => {
    const res = await request(app)
      .get(`/api/assessment-structures/${fakeUUID()}`)
      .expect(404);

    expect(res.body.success).toBe(false);
  });

  it('upserts full assessment structure with normalized components atomically', async () => {
    const components = [
      { name: 'Attendance', allocatedMarks: 10, isOptional: false, order: 0 },
      { name: 'Class Test-1', allocatedMarks: 15, isOptional: false, order: 1 },
      { name: 'Class Test-2', allocatedMarks: 15, isOptional: false, order: 2 },
      { name: 'Midterm', allocatedMarks: 20, isOptional: false, order: 3 },
      { name: 'Final Exam', allocatedMarks: 40, isOptional: false, order: 4 },
    ];

    const res = await request(app)
      .put(`/api/assessment-structures/${courseId}`)
      .send({ components })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.components.length).toBe(5);
    expect(res.body.data.components[0].name).toBe('Attendance');
    expect(res.body.data.components[0].allocatedMarks).toBe(10);
    expect(res.body.data.components[4].name).toBe('Final Exam');
    expect(res.body.data.components[4].allocatedMarks).toBe(40);
  });

  it('rejects negative marks in upsert', async () => {
    const res = await request(app)
      .put(`/api/assessment-structures/${courseId}`)
      .send({ components: [{ name: 'CT-1', allocatedMarks: -5 }] })
      .expect(400);

    expect(res.body.success).toBe(false);
  });

  it('adds a single component via POST', async () => {
    const res = await request(app)
      .post(`/api/assessment-structures/${courseId}/components`)
      .send({ name: 'Assignment 1', allocatedMarks: 10, isOptional: false })
      .expect(201);

    expect(res.body.success).toBe(true);
    expect(res.body.data.components.length).toBe(1);
    expect(res.body.data.components[0].name).toBe('Assignment 1');
    expect(res.body.data.components[0].allocatedMarks).toBe(10);
  });

  it('updates an existing component via PATCH', async () => {
    const addRes = await request(app)
      .post(`/api/assessment-structures/${courseId}/components`)
      .send({ name: 'Quiz 1', allocatedMarks: 10 })
      .expect(201);

    const compId = addRes.body.data.components[0]._id;

    const updateRes = await request(app)
      .patch(`/api/assessment-structures/${courseId}/components/${compId}`)
      .send({ name: 'Quiz 1 (Surprise)', allocatedMarks: 15, isOptional: true })
      .expect(200);

    expect(updateRes.body.success).toBe(true);
    const updated = updateRes.body.data.components.find((c: { _id: string }) => c._id === compId);
    expect(updated.name).toBe('Quiz 1 (Surprise)');
    expect(updated.allocatedMarks).toBe(15);
    expect(updated.isOptional).toBe(true);
  });

  it('deletes a component via DELETE', async () => {
    const addRes = await request(app)
      .post(`/api/assessment-structures/${courseId}/components`)
      .send({ name: 'To Be Deleted', allocatedMarks: 5 })
      .expect(201);

    const compId = addRes.body.data.components[0]._id;

    const delRes = await request(app)
      .delete(`/api/assessment-structures/${courseId}/components/${compId}`)
      .expect(200);

    expect(delRes.body.success).toBe(true);
    expect(delRes.body.data.components).toEqual([]);
  });
});
