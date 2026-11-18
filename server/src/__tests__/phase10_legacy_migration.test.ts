import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { prisma } from '../config/db.js';
import {
  setAppwriteVerifier,
  resetAppwriteVerifier,
  AppwriteVerifier,
} from '../middleware/auth.middleware.js';
import type { AuthenticatedUser } from '../types/auth.types.js';
import { AppwriteException } from 'node-appwrite';
import { setupTestDB, teardownTestDB, resetTestDB, ensureTestUser } from './testHelper.js';

const TEST_SECRET = 'test-vitest-migration-secret-only';

class MigrationMockVerifier implements AppwriteVerifier {
  async verifyToken(jwt: string): Promise<AuthenticatedUser> {
    if (jwt === 'token_owner') {
      return { userId: 'owner_user_id', email: 'owner@university.edu', name: 'Original Owner' };
    }
    if (jwt === 'token_other_user') {
      return { userId: 'other_user_id', email: 'other@university.edu', name: 'Other User' };
    }
    throw new AppwriteException('Invalid token', 401, 'user_jwt_invalid');
  }
}

beforeAll(async () => {
  await setupTestDB();
  setAppwriteVerifier(new MigrationMockVerifier());
  process.env.LEGACY_MIGRATION_SECRET = TEST_SECRET;
});

afterAll(async () => {
  resetAppwriteVerifier();
  await teardownTestDB();
});

beforeEach(async () => {
  process.env.TEST_AUTH_BYPASS = 'false';
  await resetTestDB();
});

afterEach(() => {
  process.env.TEST_AUTH_BYPASS = 'true';
});

describe('=== Phase 10: Safe Legacy Data Migration Tests (MySQL RDBMS) ===', () => {
  describe('1. Authentication & Secret Authorization Protection', () => {
    it('rejects unauthenticated requests with 401', async () => {
      const res = await request(app)
        .post('/api/auth/claim-legacy-data')
        .send({ migrationSecret: TEST_SECRET });

      expect(res.status).toBe(401);
      expect(res.body.success).toBe(false);
    });

    it('rejects requests with missing or incorrect migration secret with 403', async () => {
      const resMissing = await request(app)
        .post('/api/auth/claim-legacy-data')
        .set('Authorization', 'Bearer token_owner')
        .send({});

      expect(resMissing.status).toBe(403);
      expect(resMissing.body.success).toBe(false);
      expect(resMissing.body.message).toContain('migration secret');

      const resWrong = await request(app)
        .post('/api/auth/claim-legacy-data')
        .set('Authorization', 'Bearer token_owner')
        .send({ migrationSecret: 'wrong_password_123' });

      expect(resWrong.status).toBe(403);
      expect(resWrong.body.success).toBe(false);
    });
  });

  describe('2. Legacy Data Migration & Relationship Preservation', () => {
    it('safely assigns unowned legacy records across all 4 tables to authenticated user', async () => {
      const sem = await prisma.semester.create({
        data: {
          name: 'Spring 2026',
          year: 2026,
          term: 'Spring',
          startDate: new Date('2026-01-15T00:00:00.000Z'),
          endDate: new Date('2026-05-30T00:00:00.000Z'),
          isActive: true,
        },
      });

      const course = await prisma.course.create({
        data: {
          courseCode: 'CSE 310',
          courseName: 'Operating Systems',
          credit: 3.0,
          semesterId: sem.id,
        },
      });

      const classInst = await prisma.classInstance.create({
        data: {
          courseId: course.id,
          semesterId: sem.id,
          date: new Date('2026-02-10T00:00:00.000Z'),
          dateString: '2026-02-10',
          dayOfWeek: 'Tuesday',
          startTime: '10:00',
          endTime: '11:30',
          status: 'scheduled',
          attendanceStatus: 'attended',
        },
      });

      const event = await prisma.academicEvent.create({
        data: {
          title: 'Midterm Exam',
          eventType: 'Final_Exam',
          date: new Date('2026-03-20T00:00:00.000Z'),
          dateString: '2026-03-20',
          semesterId: sem.id,
          courseId: course.id,
        },
      });

      expect((await prisma.semester.findUnique({ where: { id: sem.id } }))?.userId).toBeNull();
      expect((await prisma.course.findUnique({ where: { id: course.id } }))?.userId).toBeNull();
      expect((await prisma.classInstance.findUnique({ where: { id: classInst.id } }))?.userId).toBeNull();
      expect((await prisma.academicEvent.findUnique({ where: { id: event.id } }))?.userId).toBeNull();

      const res = await request(app)
        .post('/api/auth/claim-legacy-data')
        .set('Authorization', 'Bearer token_owner')
        .send({ migrationSecret: TEST_SECRET });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.migrated).toEqual({
        semesters: 1,
        courses: 1,
        classInstances: 1,
        academicEvents: 1,
      });
      expect(res.body.totalMigrated).toBe(4);

      const updatedSem = await prisma.semester.findUnique({ where: { id: sem.id } });
      const updatedCourse = await prisma.course.findUnique({ where: { id: course.id } });
      const updatedClass = await prisma.classInstance.findUnique({ where: { id: classInst.id } });
      const updatedEvent = await prisma.academicEvent.findUnique({ where: { id: event.id } });

      expect(updatedSem?.userId).toBe('owner_user_id');
      expect(updatedCourse?.userId).toBe('owner_user_id');
      expect(updatedClass?.userId).toBe('owner_user_id');
      expect(updatedEvent?.userId).toBe('owner_user_id');

      expect(updatedCourse?.semesterId).toBe(sem.id);
      expect(updatedClass?.semesterId).toBe(sem.id);
      expect(updatedClass?.courseId).toBe(course.id);
      expect(updatedEvent?.semesterId).toBe(sem.id);
      expect(updatedEvent?.courseId).toBe(course.id);
    });

    it('does NOT overwrite or touch records already owned by another user', async () => {
      await ensureTestUser('other_user_id', 'other@university.edu', 'Other User');

      const otherUserSem = await prisma.semester.create({
        data: {
          name: 'Fall 2025',
          year: 2025,
          term: 'Fall',
          startDate: new Date('2025-09-01T00:00:00.000Z'),
          endDate: new Date('2025-12-20T00:00:00.000Z'),
          userId: 'other_user_id',
        },
      });

      const legacySem = await prisma.semester.create({
        data: {
          name: 'Spring 2026',
          year: 2026,
          term: 'Spring',
          startDate: new Date('2026-01-15T00:00:00.000Z'),
          endDate: new Date('2026-05-30T00:00:00.000Z'),
        },
      });

      const res = await request(app)
        .post('/api/auth/claim-legacy-data')
        .set('Authorization', 'Bearer token_owner')
        .send({ migrationSecret: TEST_SECRET });

      expect(res.status).toBe(200);
      expect(res.body.migrated.semesters).toBe(1);

      const checkedOtherSem = await prisma.semester.findUnique({ where: { id: otherUserSem.id } });
      expect(checkedOtherSem?.userId).toBe('other_user_id');

      const checkedLegacySem = await prisma.semester.findUnique({ where: { id: legacySem.id } });
      expect(checkedLegacySem?.userId).toBe('owner_user_id');
    });
  });

  describe('3. Idempotency & Permanent Migration Lock', () => {
    it('returns 0 migrated when owner re-runs migration after completion', async () => {
      await prisma.semester.create({
        data: {
          name: 'Spring 2026',
          year: 2026,
          term: 'Spring',
          startDate: new Date('2026-01-15T00:00:00.000Z'),
          endDate: new Date('2026-05-30T00:00:00.000Z'),
        },
      });

      const firstRun = await request(app)
        .post('/api/auth/claim-legacy-data')
        .set('Authorization', 'Bearer token_owner')
        .send({ migrationSecret: TEST_SECRET });

      expect(firstRun.status).toBe(200);
      expect(firstRun.body.migrated.semesters).toBe(1);

      const secondRun = await request(app)
        .post('/api/auth/claim-legacy-data')
        .set('Authorization', 'Bearer token_owner')
        .send({ migrationSecret: TEST_SECRET });

      expect(secondRun.status).toBe(200);
      expect(secondRun.body.success).toBe(true);
      expect(secondRun.body.totalMigrated).toBe(0);
      expect(secondRun.body.message).toContain('already claimed');
    });

    it('rejects attempt by another user to claim after migration lock with 409 Conflict', async () => {
      await prisma.semester.create({
        data: {
          name: 'Spring 2026',
          year: 2026,
          term: 'Spring',
          startDate: new Date('2026-01-15T00:00:00.000Z'),
          endDate: new Date('2026-05-30T00:00:00.000Z'),
        },
      });

      await request(app)
        .post('/api/auth/claim-legacy-data')
        .set('Authorization', 'Bearer token_owner')
        .send({ migrationSecret: TEST_SECRET });

      const otherUserRun = await request(app)
        .post('/api/auth/claim-legacy-data')
        .set('Authorization', 'Bearer token_other_user')
        .send({ migrationSecret: TEST_SECRET });

      expect(otherUserRun.status).toBe(409);
      expect(otherUserRun.body.success).toBe(false);
      expect(otherUserRun.body.message).toContain('already been claimed and locked');
    });

    it('handles empty legacy dataset gracefully', async () => {
      const res = await request(app)
        .post('/api/auth/claim-legacy-data')
        .set('Authorization', 'Bearer token_owner')
        .send({ migrationSecret: TEST_SECRET });

      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.totalMigrated).toBe(0);
      expect(res.body.message).toContain('No legacy data found');
    });
  });
});
