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

describe('=== Phase 11: Academic Event Results, Marks & Notes Tests (MySQL RDBMS) ===', () => {
  let semesterId: string;
  let courseId: string;
  let eventId: string;

  beforeEach(async () => {
    const sem = await prisma.semester.create({
      data: {
        name: 'Fall 2026',
        year: 2026,
        term: 'Fall',
        startDate: new Date('2026-09-01T00:00:00.000Z'),
        endDate: new Date('2026-12-31T00:00:00.000Z'),
        isActive: true,
      },
    });
    semesterId = sem.id;

    const course = await prisma.course.create({
      data: {
        courseCode: 'CSE 221',
        courseName: 'Algorithms',
        credit: 3,
        color: '#6366f1',
        semesterId: sem.id,
      },
    });
    courseId = course.id;

    const event = await prisma.academicEvent.create({
      data: {
        title: 'Class Test 1: Dynamic Programming',
        eventType: 'Class_Test',
        date: new Date('2026-10-15T00:00:00.000Z'),
        dateString: '2026-10-15',
        semesterId: sem.id,
        courseId: course.id,
        description: 'Covers Memoization and Tabulation chapters 1-4',
      },
    });
    eventId = event.id;
  });

  it('updates event result with obtainedMarks, fullMarks, personalNotes, isCompleted', async () => {
    const res = await request(app)
      .patch(`/api/academic-events/${eventId}/result`)
      .send({
        obtainedMarks: 16.5,
        fullMarks: 20,
        personalNotes: 'Made mistakes in problem 2 traceback. Need revision.',
        isCompleted: true,
      })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.obtainedMarks).toBe(16.5);
    expect(res.body.data.fullMarks).toBe(20);
    expect(res.body.data.personalNotes).toBe('Made mistakes in problem 2 traceback. Need revision.');
    expect(res.body.data.isCompleted).toBe(true);
    // Existing event description & title must remain intact
    expect(res.body.data.description).toBe('Covers Memoization and Tabulation chapters 1-4');
    expect(res.body.data.title).toBe('Class Test 1: Dynamic Programming');
  });

  it('rejects obtainedMarks greater than fullMarks', async () => {
    const res = await request(app)
      .patch(`/api/academic-events/${eventId}/result`)
      .send({
        obtainedMarks: 25,
        fullMarks: 20,
      })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('cannot exceed');
  });

  it('rejects negative marks', async () => {
    const res1 = await request(app)
      .patch(`/api/academic-events/${eventId}/result`)
      .send({
        obtainedMarks: -5,
        fullMarks: 20,
      })
      .expect(400);

    expect(res1.body.success).toBe(false);

    const res2 = await request(app)
      .patch(`/api/academic-events/${eventId}/result`)
      .send({
        fullMarks: -10,
      })
      .expect(400);

    expect(res2.body.success).toBe(false);
  });

  it('allows clearing marks by passing null', async () => {
    await request(app)
      .patch(`/api/academic-events/${eventId}/result`)
      .send({ obtainedMarks: 18, fullMarks: 20 })
      .expect(200);

    const res = await request(app)
      .patch(`/api/academic-events/${eventId}/result`)
      .send({ obtainedMarks: null, fullMarks: null })
      .expect(200);

    expect(res.body.success).toBe(true);
    expect(res.body.data.obtainedMarks).toBeNull();
    expect(res.body.data.fullMarks).toBeNull();
  });

  it('supports multi-day events with endDateString creation and date-range lookup', async () => {
    const createRes = await request(app)
      .post('/api/academic-events')
      .send({
        title: 'Midterm Lab Week',
        eventType: 'Viva',
        dateString: '2026-11-10',
        endDateString: '2026-11-12',
        semesterId,
        courseId,
      })
      .expect(201);

    expect(createRes.body.data.dateString).toBe('2026-11-10');
    expect(createRes.body.data.endDateString).toBe('2026-11-12');

    const dayQueryRes = await request(app)
      .get(`/api/academic-events?semesterId=${semesterId}&date=2026-11-11`)
      .expect(200);

    expect(dayQueryRes.body.data.some((ev: { title: string }) => ev.title === 'Midterm Lab Week')).toBe(true);
  });

  it('rejects invalid event ID format and returns 404 for missing UUID', async () => {
    await request(app)
      .patch('/api/academic-events/bad-id/result')
      .send({ obtainedMarks: 10 })
      .expect(400);

    await request(app)
      .patch(`/api/academic-events/${fakeUUID()}/result`)
      .send({ obtainedMarks: 10 })
      .expect(404);
  });
});
