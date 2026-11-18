import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import app from '../app.js';
import { prisma } from '../config/db.js';
import { hashPassword } from '../utils/localAuth.js';
import { setupTestDB, teardownTestDB, resetTestDB } from './testHelper.js';

beforeAll(async () => {
  await setupTestDB();
});

afterAll(async () => {
  await teardownTestDB();
});

beforeEach(async () => {
  process.env.TEST_AUTH_BYPASS = 'false';
  await resetTestDB();
});

afterEach(() => {
  process.env.TEST_AUTH_BYPASS = 'true';
});

describe('=== Local MySQL RDBMS Authentication & Demo Accounts ===', () => {
  describe('POST /api/auth/local-register', () => {
    it('registers a new MySQL student with salted scrypt hash and returns a signed JWT without leaking passwordHash', async () => {
      const res = await request(app).post('/api/auth/local-register').send({
        email: '  Student.One@Academic.EDU  ',
        password: 'StrongPassword123!',
        name: 'Student One',
      });

      expect(res.status).toBe(201);
      expect(res.body.success).toBe(true);
      expect(res.body.data.token).toBeTruthy();
      expect(res.body.data.user.email).toBe('student.one@academic.edu');
      expect(res.body.data.user.authProvider).toBe('mysql-rdbms');
      expect(res.body.data.user.passwordHash).toBeUndefined();

      const stored = await prisma.user.findUnique({
        where: { email: 'student.one@academic.edu' },
      });
      expect(stored).not.toBeNull();
      expect(stored!.passwordHash).toMatch(/^[a-f0-9]{32}:[a-f0-9]{128}$/);
      expect(JSON.stringify(res.body)).not.toContain(stored!.passwordHash!);
    });

    it('rejects duplicate emails (409) and invalid inputs (400)', async () => {
      await request(app).post('/api/auth/local-register').send({
        email: 'dup@academic.edu',
        password: 'ValidPassword123',
        name: 'First',
      });

      const dupRes = await request(app).post('/api/auth/local-register').send({
        email: 'DUP@academic.edu',
        password: 'ValidPassword123',
        name: 'Second',
      });
      expect(dupRes.status).toBe(409);

      const shortPassRes = await request(app).post('/api/auth/local-register').send({
        email: 'new@academic.edu',
        password: 'short',
      });
      expect(shortPassRes.status).toBe(400);

      const badEmailRes = await request(app).post('/api/auth/local-register').send({
        email: 'not-an-email',
        password: 'ValidPassword123',
      });
      expect(badEmailRes.status).toBe(400);
    });
  });

  describe('POST /api/auth/local-login', () => {
    it('authenticates seeded MySQL users and rejects wrong passwords or missing hashes', async () => {
      await prisma.user.create({
        data: {
          email: 'rafi@academic.edu',
          name: 'Rafi Demo',
          passwordHash: hashPassword('DemoPass123!'),
        },
      });
      await prisma.user.create({
        data: {
          email: 'appwrite_only@academic.edu',
          name: 'Appwrite Only',
          passwordHash: null,
        },
      });

      const okRes = await request(app).post('/api/auth/local-login').send({
        email: 'RAFI@academic.edu',
        password: 'DemoPass123!',
      });
      expect(okRes.status).toBe(200);
      expect(okRes.body.success).toBe(true);
      expect(okRes.body.data.token).toBeTruthy();
      expect(okRes.body.data.user.email).toBe('rafi@academic.edu');
      expect(okRes.body.data.user.passwordHash).toBeUndefined();

      const badPassRes = await request(app).post('/api/auth/local-login').send({
        email: 'rafi@academic.edu',
        password: 'WrongPassword!',
      });
      expect(badPassRes.status).toBe(401);

      const noHashRes = await request(app).post('/api/auth/local-login').send({
        email: 'appwrite_only@academic.edu',
        password: 'DemoPass123!',
      });
      expect(noHashRes.status).toBe(401);
    });
  });

  describe('requireAuth & multi-tenant scoping with local JWT', () => {
    it('isolates semesters between two locally registered students and rejects tampered tokens', async () => {
      const regA = await request(app).post('/api/auth/local-register').send({
        email: 'alice@academic.edu',
        password: 'PasswordA123!',
        name: 'Alice',
      });
      const regB = await request(app).post('/api/auth/local-register').send({
        email: 'bob@academic.edu',
        password: 'PasswordB123!',
        name: 'Bob',
      });

      const tokenA = regA.body.data.token as string;
      const tokenB = regB.body.data.token as string;

      const createA = await request(app)
        .post('/api/semesters')
        .set('Authorization', `Bearer ${tokenA}`)
        .send({
          name: 'Fall 2026 Alice',
          year: 2026,
          term: 'Fall',
          startDate: '2026-09-01',
          endDate: '2026-12-31',
          isActive: true,
        });
      expect(createA.status).toBe(201);
      const semAId = createA.body.data._id;

      const listB = await request(app)
        .get('/api/semesters')
        .set('Authorization', `Bearer ${tokenB}`);
      expect(listB.status).toBe(200);
      expect(listB.body.data).toHaveLength(0);

      const getAAsB = await request(app)
        .get(`/api/semesters/${semAId}`)
        .set('Authorization', `Bearer ${tokenB}`);
      expect(getAAsB.status).toBe(404);

      // Tamper signature on tokenA
      const parts = tokenA.split('.');
      const tampered = `${parts[0]}.${parts[1]}.tamperedsig`;
      const tamperedRes = await request(app)
        .get('/api/semesters')
        .set('Authorization', `Bearer ${tampered}`);
      expect(tamperedRes.status).toBe(401);
    });
  });

  describe('GET /api/auth/demo-accounts', () => {
    it('returns configured demo student profiles with entity counts and never leaks passwordHash', async () => {
      const user = await prisma.user.create({
        data: {
          email: 'rafi@academic.edu',
          name: 'MD Sheik Rafiwol Karim Rafi',
          passwordHash: hashPassword('DemoPass123!'),
        },
      });
      const sem = await prisma.semester.create({
        data: {
          userId: user.id,
          name: 'Fall 2026',
          year: 2026,
          term: 'Fall',
          startDate: new Date('2026-09-01'),
          endDate: new Date('2026-12-31'),
          isActive: true,
        },
      });
      await prisma.course.create({
        data: {
          userId: user.id,
          semesterId: sem.id,
          courseCode: 'CSE 224',
          courseName: 'DBMS',
          credit: 3,
          color: '#6366f1',
        },
      });

      const res = await request(app).get('/api/auth/demo-accounts');
      expect(res.status).toBe(200);
      expect(res.body.success).toBe(true);
      expect(res.body.count).toBe(1);
      expect(res.body.data[0].email).toBe('rafi@academic.edu');
      expect(res.body.data[0].counts).toEqual({
        semesters: 1,
        courses: 1,
        classInstances: 0,
        academicEvents: 0,
      });
      expect(JSON.stringify(res.body)).not.toContain('passwordHash');
      expect(res.body.data[0].passwordHash).toBeUndefined();
    });
  });
});
