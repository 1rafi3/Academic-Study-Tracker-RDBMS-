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

describe('=== Phase 3: Class Instance Generation & Attendance Tests (MySQL RDBMS) ===', () => {
  let semesterId: string;
  let course1Id: string;
  let course2Id: string;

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

    const c1 = await prisma.course.create({
      data: {
        courseCode: 'CSE 221',
        courseName: 'Object Oriented Programming',
        credit: 3,
        semesterId: sem.id,
        schedules: {
          create: [
            { dayOfWeek: 'Sunday', startTime: '10:00', endTime: '11:30', room: 'Room 302' },
            { dayOfWeek: 'Tuesday', startTime: '10:00', endTime: '11:30', room: 'Room 302' },
          ],
        },
      },
    });
    course1Id = c1.id;

    const c2 = await prisma.course.create({
      data: {
        courseCode: 'CSE 223',
        courseName: 'Database Management Systems',
        credit: 3,
        semesterId: sem.id,
        schedules: {
          create: [
            { dayOfWeek: 'Sunday', startTime: '14:00', endTime: '15:30', room: 'Lab 4' },
          ],
        },
      },
    });
    course2Id = c2.id;
  });

  it('1. Generates correct weekday instances strictly within semester date boundaries', async () => {
    const res = await request(app)
      .post('/api/class-instances/generate')
      .send({ semesterId });

    expect(res.status).toBe(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.created).toBe(6);

    const listRes = await request(app).get(`/api/class-instances?semesterId=${semesterId}`);
    expect(listRes.body.count).toBe(6);

    const validDays = ['Sunday', 'Tuesday'];
    for (const inst of listRes.body.data) {
      expect(validDays).toContain(inst.dayOfWeek);
      expect(new Date(inst.date).getTime()).toBeGreaterThanOrEqual(new Date('2026-09-01T00:00:00.000Z').getTime());
      expect(new Date(inst.date).getTime()).toBeLessThanOrEqual(new Date('2026-09-14T00:00:00.000Z').getTime());
    }
  });

  it('2. Supports multiple courses on the same day as independent records', async () => {
    await request(app).post('/api/class-instances/generate').send({ semesterId });

    const res = await request(app).get(
      `/api/class-instances?semesterId=${semesterId}&date=2026-09-06`
    );

    expect(res.status).toBe(200);
    expect(res.body.count).toBe(2);

    const codes = res.body.data.map((c: any) => c.courseId.courseCode);
    expect(codes).toContain('CSE 221');
    expect(codes).toContain('CSE 223');
  });

  it('3. Prevents duplicate class generation on re-run (idempotency)', async () => {
    const run1 = await request(app).post('/api/class-instances/generate').send({ semesterId });
    expect(run1.body.data.created).toBe(6);
    expect(run1.body.data.skipped).toBe(0);

    const run2 = await request(app).post('/api/class-instances/generate').send({ semesterId });
    expect(run2.body.data.created).toBe(0);
    expect(run2.body.data.skipped).toBe(6);

    const totalInDb = await prisma.classInstance.count({ where: { semesterId } });
    expect(totalInDb).toBe(6);
  });

  it('4. Default attendance status is "unmarked"', async () => {
    await request(app).post('/api/class-instances/generate').send({ semesterId });

    const instances = await prisma.classInstance.findMany({ where: { semesterId } });
    for (const inst of instances) {
      expect(inst.attendanceStatus).toBe('unmarked');
    }
  });

  it('5. Allows attendance state transitions: unmarked -> attended -> missed -> unmarked', async () => {
    await request(app).post('/api/class-instances/generate').send({ semesterId });

    const instance = await prisma.classInstance.findFirst({ where: { courseId: course1Id } });
    expect(instance).not.toBeNull();
    const instId = instance!.id;

    const toAttended = await request(app)
      .patch(`/api/class-instances/${instId}/attendance`)
      .send({ status: 'attended' });
    expect(toAttended.status).toBe(200);
    expect(toAttended.body.data.attendanceStatus).toBe('attended');

    const toMissed = await request(app)
      .patch(`/api/class-instances/${instId}/attendance`)
      .send({ status: 'missed' });
    expect(toMissed.status).toBe(200);
    expect(toMissed.body.data.attendanceStatus).toBe('missed');

    const toUnmarked = await request(app)
      .patch(`/api/class-instances/${instId}/attendance`)
      .send({ status: 'unmarked' });
    expect(toUnmarked.status).toBe(200);
    expect(toUnmarked.body.data.attendanceStatus).toBe('unmarked');
  });

  it('6. Rejects invalid attendance status with HTTP 400', async () => {
    await request(app).post('/api/class-instances/generate').send({ semesterId });

    const instance = await prisma.classInstance.findFirst({ where: { courseId: course1Id } });
    const instId = instance!.id;

    const res = await request(app)
      .patch(`/api/class-instances/${instId}/attendance`)
      .send({ status: 'absent_with_reason' });

    expect(res.status).toBe(400);
    expect(res.body.message).toContain('Invalid attendance status');
  });

  it('7. Handles invalid and nonexistent class instance IDs correctly', async () => {
    const invalidIdRes = await request(app)
      .patch('/api/class-instances/invalid-id/attendance')
      .send({ status: 'attended' });
    expect(invalidIdRes.status).toBe(400);

    const missingRes = await request(app)
      .patch(`/api/class-instances/${fakeUUID()}/attendance`)
      .send({ status: 'attended' });
    expect(missingRes.status).toBe(404);
  });

  it('8. Correctly calculates attendance stats and excludes unmarked classes from denominator', async () => {
    await request(app).post('/api/class-instances/generate').send({ semesterId });

    const c1Instances = await prisma.classInstance.findMany({
      where: { courseId: course1Id },
      orderBy: { date: 'asc' },
    });
    expect(c1Instances.length).toBe(4);

    await prisma.classInstance.update({
      where: { id: c1Instances[0].id },
      data: { attendanceStatus: 'attended' },
    });
    await prisma.classInstance.update({
      where: { id: c1Instances[1].id },
      data: { attendanceStatus: 'attended' },
    });
    await prisma.classInstance.update({
      where: { id: c1Instances[2].id },
      data: { attendanceStatus: 'missed' },
    });

    const statsRes = await request(app).get(
      `/api/class-instances/stats?semesterId=${semesterId}&courseId=${course1Id}`
    );

    expect(statsRes.status).toBe(200);
    const c1Stats = statsRes.body.data.courses.find((c: any) => c.courseId === course1Id);

    expect(c1Stats).toBeDefined();
    expect(c1Stats.total).toBe(4);
    expect(c1Stats.attended).toBe(2);
    expect(c1Stats.missed).toBe(1);
    expect(c1Stats.unmarked).toBe(1);
    expect(c1Stats.decided).toBe(3);
    expect(c1Stats.percentage).toBe(66.67);
  });

  it('9. Returns 0% when all classes are unmarked (attended + missed == 0)', async () => {
    await request(app).post('/api/class-instances/generate').send({ semesterId });

    const statsRes = await request(app).get(
      `/api/class-instances/stats?semesterId=${semesterId}&courseId=${course2Id}`
    );

    expect(statsRes.status).toBe(200);
    const c2Stats = statsRes.body.data.courses.find((c: any) => c.courseId === course2Id);

    expect(c2Stats.total).toBe(2);
    expect(c2Stats.unmarked).toBe(2);
    expect(c2Stats.decided).toBe(0);
    expect(c2Stats.percentage).toBe(0);
  });

  it('10. Safely preserves past attended/missed classes when syncing mid-semester schedule changes', async () => {
    await request(app).post('/api/class-instances/generate').send({ semesterId });

    const tuesClass = await prisma.classInstance.findFirst({
      where: { courseId: course1Id, dayOfWeek: 'Tuesday', dateString: '2026-09-01' },
    });
    expect(tuesClass).not.toBeNull();
    await prisma.classInstance.update({
      where: { id: tuesClass!.id },
      data: { attendanceStatus: 'attended' },
    });

    const sunClass = await prisma.classInstance.findFirst({
      where: { courseId: course1Id, dayOfWeek: 'Sunday', dateString: '2026-09-06' },
    });
    expect(sunClass).not.toBeNull();
    await prisma.classInstance.update({
      where: { id: sunClass!.id },
      data: { attendanceStatus: 'missed', notes: 'Lecturer covered chapter 3' },
    });

    // Mid-semester routine change: drops Tuesday, adds Wednesday 11:00-12:30
    await prisma.courseSchedule.deleteMany({ where: { courseId: course1Id } });
    await prisma.courseSchedule.createMany({
      data: [
        { courseId: course1Id, dayOfWeek: 'Sunday', startTime: '10:00', endTime: '11:30', room: 'Room 302' },
        { courseId: course1Id, dayOfWeek: 'Wednesday', startTime: '11:00', endTime: '12:30', room: 'Room 405' },
      ],
    });

    const syncRes = await request(app)
      .post('/api/class-instances/sync-schedule')
      .send({
        semesterId,
        courseId: course1Id,
        effectiveDate: '2026-09-07',
      });

    expect(syncRes.status).toBe(200);
    expect(syncRes.body.success).toBe(true);
    expect(syncRes.body.data.effectiveDate).toBe('2026-09-07');
    expect(syncRes.body.data.preservedCount).toBeGreaterThanOrEqual(2);

    const preservedTues = await prisma.classInstance.findUnique({ where: { id: tuesClass!.id } });
    expect(preservedTues?.attendanceStatus).toBe('attended');

    const preservedSun = await prisma.classInstance.findUnique({ where: { id: sunClass!.id } });
    expect(preservedSun?.attendanceStatus).toBe('missed');
    expect(preservedSun?.notes).toBe('Lecturer covered chapter 3');

    const obsoleteTues = await prisma.classInstance.findFirst({
      where: { courseId: course1Id, dateString: '2026-09-08' },
    });
    expect(obsoleteTues).toBeNull();

    const newWed = await prisma.classInstance.findFirst({
      where: {
        courseId: course1Id,
        dateString: '2026-09-09',
        dayOfWeek: 'Wednesday',
        startTime: '11:00',
      },
    });
    expect(newWed).not.toBeNull();
    expect(newWed?.attendanceStatus).toBe('unmarked');
  });
});
