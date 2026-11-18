import { describe, it, expect, beforeAll, afterAll, beforeEach, afterEach } from 'vitest';
import request from 'supertest';
import fs from 'fs';
import path from 'path';
import app from '../app.js';
import { prisma } from '../config/db.js';
import { UPLOAD_ROOT } from '../controllers/resource.controller.js';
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

afterEach(() => {
  process.env.TEST_AUTH_BYPASS = 'true';
});

describe('=== Study Resource Vault API Tests (Dual-Mode Local + Google Drive + Links) ===', () => {
  let semesterId: string;
  let courseId: string;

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
        courseCode: 'CSE 224',
        courseName: 'Database Management System',
        credit: 3,
        color: '#6366f1',
        semesterId: sem.id,
      },
    });
    courseId = course.id;
  });

  it('uploads a local PDF resource, streams it back via authenticated endpoint, and deletes file on cleanup', async () => {
    const samplePdfBytes = Buffer.from('%PDF-1.4\n1 0 obj\n<< /Type /Catalog >>\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF');

    const uploadRes = await request(app)
      .post('/api/resources')
      .field('title', 'DBMS Combined Lecture Notes')
      .field('category', 'Combined Notes')
      .field('semesterId', semesterId)
      .field('courseId', courseId)
      .field('sharedBy', 'Tanvir')
      .field('isPinned', 'true')
      .attach('file', samplePdfBytes, {
        filename: 'dbms-combined.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    expect(uploadRes.body.success).toBe(true);
    expect(uploadRes.body.data.storageProvider).toBe('local');
    expect(uploadRes.body.data.fileName).toBe('dbms-combined.pdf');
    expect(uploadRes.body.data.mimeType).toBe('application/pdf');
    expect(uploadRes.body.data.fileSize).toBe(samplePdfBytes.length);
    expect(uploadRes.body.data.isPinned).toBe(true);
    expect(uploadRes.body.data.sharedBy).toBe('Tanvir');
    // Must never leak raw server filesystem path
    expect(uploadRes.body.data.storagePath).toBeUndefined();

    const resourceId = uploadRes.body.data._id as string;
    const dbRow = await prisma.studyResource.findUnique({ where: { id: resourceId } });
    expect(dbRow).not.toBeNull();
    const diskPath = path.resolve(UPLOAD_ROOT, dbRow!.storagePath);
    expect(fs.existsSync(diskPath)).toBe(true);

    // Download / preview file via authenticated route
    const fileRes = await request(app)
      .get(`/api/resources/${resourceId}/file`)
      .expect(200);

    expect(fileRes.headers['content-type']).toContain('application/pdf');
    expect(fileRes.headers['content-disposition']).toContain('inline');
    expect(Buffer.compare(fileRes.body, samplePdfBytes)).toBe(0);

    // Delete resource & ensure physical file on disk is cleaned up
    await request(app).delete(`/api/resources/${resourceId}`).expect(200);
    expect(fs.existsSync(diskPath)).toBe(false);
  });

  it('rejects dangerous file types (.html) cleanly', async () => {
    const htmlPayload = Buffer.from('<script>alert("xss")</script>');

    const res = await request(app)
      .post('/api/resources')
      .field('title', 'Unsafe HTML Upload')
      .field('semesterId', semesterId)
      .attach('file', htmlPayload, {
        filename: 'payload.html',
        contentType: 'text/html',
      })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('Unsupported or unsafe file type');
  });

  it('saves Google Drive auto-uploaded metadata and external links, and filters by course, general, category & search', async () => {
    // 1. Course-specific Google Drive resource
    const driveRes = await request(app)
      .post('/api/resources')
      .send({
        title: 'MPI 8086 Complete PDF',
        category: 'Lecture Slides',
        storageProvider: 'google_drive',
        semesterId,
        courseId,
        fileName: 'mpi-8086.pdf',
        mimeType: 'application/pdf',
        fileSize: 8500000,
        driveFileId: '1AbCdEfGhIjKlMnOpQrStUvWxYz',
        sharedBy: 'Nafis',
        isPinned: false,
      })
      .expect(201);

    expect(driveRes.body.data.storageProvider).toBe('google_drive');
    expect(driveRes.body.data.driveFileId).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz');
    expect(driveRes.body.data.externalUrl).toContain('1AbCdEfGhIjKlMnOpQrStUvWxYz');

    // 2. General (no course) Question Bank external link
    const linkRes = await request(app)
      .post('/api/resources')
      .send({
        title: 'All Courses Past Final Question Bank',
        category: 'Question Bank',
        storageProvider: 'external_link',
        semesterId,
        courseId: null,
        externalUrl: 'https://drive.google.com/drive/folders/sample-folder',
        isPinned: true,
      })
      .expect(201);

    expect(linkRes.body.data.courseId).toBeNull();
    expect(linkRes.body.data.isPinned).toBe(true);

    // Filter general resources
    const genList = await request(app).get('/api/resources?courseId=general').expect(200);
    expect(genList.body.count).toBe(1);
    expect(genList.body.data[0].title).toContain('Past Final Question Bank');

    // Filter course-specific resources
    const courseList = await request(app).get(`/api/resources?courseId=${courseId}`).expect(200);
    expect(courseList.body.count).toBe(1);
    expect(courseList.body.data[0].title).toBe('MPI 8086 Complete PDF');

    // Filter pinnedOnly
    const pinnedList = await request(app).get('/api/resources?pinnedOnly=true').expect(200);
    expect(pinnedList.body.count).toBe(1);

    // Search by friend name
    const searchList = await request(app).get('/api/resources?search=Nafis').expect(200);
    expect(searchList.body.count).toBe(1);
    expect(searchList.body.data[0].driveFileId).toBe('1AbCdEfGhIjKlMnOpQrStUvWxYz');

    // Toggle pin via PATCH
    const patchRes = await request(app)
      .patch(`/api/resources/${driveRes.body.data._id}`)
      .send({ isPinned: true })
      .expect(200);
    expect(patchRes.body.data.isPinned).toBe(true);
  });

  it('rejects javascript: or invalid URLs on external_link', async () => {
    const res = await request(app)
      .post('/api/resources')
      .send({
        title: 'Bad XSS URL',
        category: 'Other',
        storageProvider: 'external_link',
        externalUrl: 'javascript:alert(1)',
      })
      .expect(400);

    expect(res.body.success).toBe(false);
    expect(res.body.message).toContain('https://');
  });

  it('isolates resources across users and prevents cross-user download/update/delete', async () => {
    process.env.TEST_AUTH_BYPASS = 'false';

    const regA = await request(app).post('/api/auth/local-register').send({
      email: 'owner_a@academic.edu',
      password: 'PasswordA123!',
      name: 'Owner A',
    });
    const regB = await request(app).post('/api/auth/local-register').send({
      email: 'user_b@academic.edu',
      password: 'PasswordB123!',
      name: 'User B',
    });

    const tokenA = regA.body.data.token as string;
    const tokenB = regB.body.data.token as string;

    const uploadA = await request(app)
      .post('/api/resources')
      .set('Authorization', `Bearer ${tokenA}`)
      .field('title', 'Private Exam Notes')
      .attach('file', Buffer.from('%PDF-1.4\nPrivate'), {
        filename: 'private.pdf',
        contentType: 'application/pdf',
      })
      .expect(201);

    const resId = uploadA.body.data._id as string;

    // User B cannot list, download, update, or delete User A's file
    const listB = await request(app)
      .get('/api/resources')
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(200);
    expect(listB.body.count).toBe(0);

    await request(app)
      .get(`/api/resources/${resId}/file`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    await request(app)
      .patch(`/api/resources/${resId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .send({ title: 'Hacked' })
      .expect(404);

    await request(app)
      .delete(`/api/resources/${resId}`)
      .set('Authorization', `Bearer ${tokenB}`)
      .expect(404);

    // Owner A deletes cleanly
    await request(app)
      .delete(`/api/resources/${resId}`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(200);

    await request(app)
      .get(`/api/resources/${fakeUUID()}/file`)
      .set('Authorization', `Bearer ${tokenA}`)
      .expect(404);
  });
});
