import { randomUUID } from 'crypto';
import { prisma, connectDB, disconnectDB } from '../config/db.js';

export const fakeUUID = () => randomUUID();

export const setupTestDB = async () => {
  await connectDB();
};

export const teardownTestDB = async () => {
  await disconnectDB();
};

export const resetTestDB = async () => {
  await prisma.migrationLog.deleteMany({});
  await prisma.studyResource.deleteMany({});
  await prisma.assessmentComponent.deleteMany({});
  await prisma.courseAssessmentStructure.deleteMany({});
  await prisma.academicEvent.deleteMany({});
  await prisma.classInstance.deleteMany({});
  await prisma.courseSchedule.deleteMany({});
  await prisma.course.deleteMany({});
  await prisma.semester.deleteMany({});
  await prisma.user.deleteMany({});
};

export const ensureTestUser = async (userId?: string | null, email?: string, name?: string) => {
  if (!userId) return;
  await prisma.user.upsert({
    where: { id: userId },
    update: {},
    create: {
      id: userId,
      email: email || `${userId}@test.local`,
      name: name || 'Test User',
    },
  });
};
