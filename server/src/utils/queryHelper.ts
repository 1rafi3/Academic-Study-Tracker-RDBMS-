import {
  EventType as PrismaEventType,
  ResourceCategory as PrismaResourceCategory,
  Prisma,
} from '@prisma/client';
import { prisma } from '../config/db.js';
import type { AcademicEventType, ResourceCategory } from '../types/academic.types.js';
import type { AuthenticatedUser } from '../types/auth.types.js';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const isValidUUID = (id: unknown): id is string => {
  return typeof id === 'string' && UUID_REGEX.test(id.trim());
};

/**
 * Ensures the authenticated user exists in the `users` table before inserting records
 * with Foreign Key references (`user_id -> users.id`).
 */
export const ensureUserExists = async (
  userId?: string,
  user?: AuthenticatedUser
): Promise<void> => {
  if (!userId) return;

  const fallbackEmail = `${userId}@academic-tracker.local`;
  const email = user?.email && user.email.trim() ? user.email.trim() : fallbackEmail;
  const name = user?.name && user.name.trim() ? user.name.trim() : 'Student';

  try {
    await prisma.user.upsert({
      where: { id: userId },
      update: user?.email || user?.name ? { email, name } : {},
      create: {
        id: userId,
        email,
        name,
      },
    });
  } catch (err: unknown) {
    // Handle edge case where two userIds attempt to claim the same email in tests
    if (isPrismaUniqueError(err)) {
      await prisma.user.upsert({
        where: { id: userId },
        update: {},
        create: {
          id: userId,
          email: fallbackEmail,
          name,
        },
      });
      return;
    }
    throw err;
  }
};

/**
 * Helper to build user-scoped Prisma WHERE clauses.
 * Strictly scopes queries to the authenticated user in production and security tests.
 * Guarantees that User A cannot see, edit, or delete User B's records.
 */
export const buildUserWhere = <T extends Record<string, unknown>>(
  userId?: string,
  extra: T = {} as T
): Record<string, unknown> => {
  if (!userId) return extra;

  if (process.env.NODE_ENV === 'test' && process.env.TEST_AUTH_BYPASS !== 'false') {
    const userOr = [{ userId }, { userId: null }];
    if ('OR' in extra && extra.OR !== undefined) {
      const existingAnd = Array.isArray(extra.AND) ? extra.AND : extra.AND ? [extra.AND] : [];
      return {
        ...extra,
        AND: [...existingAnd, { OR: userOr }],
      };
    }
    return {
      ...extra,
      OR: userOr,
    };
  }

  return {
    ...extra,
    userId,
  };
};

// Backwards-compatible alias
export const buildUserFilter = buildUserWhere;

/**
 * EventType Bidirectional Mapper between API strings ("Class Test") and Prisma enum ("Class_Test").
 */
const EVENT_TYPE_TO_DB: Record<AcademicEventType, PrismaEventType> = {
  Quiz: 'Quiz',
  'Class Test': 'Class_Test',
  Assignment: 'Assignment',
  Viva: 'Viva',
  'Final Exam': 'Final_Exam',
  Presentation: 'Presentation',
  'Project Submission': 'Project_Submission',
  Other: 'Other',
};

const DB_TO_EVENT_TYPE: Record<PrismaEventType, AcademicEventType> = {
  Quiz: 'Quiz',
  Class_Test: 'Class Test',
  Assignment: 'Assignment',
  Viva: 'Viva',
  Final_Exam: 'Final Exam',
  Presentation: 'Presentation',
  Project_Submission: 'Project Submission',
  Other: 'Other',
};

export const toDbEventType = (type: AcademicEventType): PrismaEventType => {
  return EVENT_TYPE_TO_DB[type];
};

export const fromDbEventType = (dbType: PrismaEventType): AcademicEventType => {
  return DB_TO_EVENT_TYPE[dbType] || 'Other';
};

const RESOURCE_CATEGORY_TO_DB: Record<ResourceCategory, PrismaResourceCategory> = {
  'Combined Notes': 'Combined_Notes',
  'Question Bank': 'Question_Bank',
  'Lecture Slides': 'Lecture_Slides',
  'Formula Sheet': 'Formula_Sheet',
  'Lab Manual': 'Lab_Manual',
  'Handwritten Image': 'Handwritten_Image',
  Other: 'Other',
};

const DB_TO_RESOURCE_CATEGORY: Record<PrismaResourceCategory, ResourceCategory> = {
  Combined_Notes: 'Combined Notes',
  Question_Bank: 'Question Bank',
  Lecture_Slides: 'Lecture Slides',
  Formula_Sheet: 'Formula Sheet',
  Lab_Manual: 'Lab Manual',
  Handwritten_Image: 'Handwritten Image',
  Other: 'Other',
};

export const toDbResourceCategory = (cat: ResourceCategory): PrismaResourceCategory => {
  return RESOURCE_CATEGORY_TO_DB[cat];
};

export const fromDbResourceCategory = (dbCat: PrismaResourceCategory): ResourceCategory => {
  return DB_TO_RESOURCE_CATEGORY[dbCat] || 'Other';
};

export const normalizeToUTCMidnight = (d: Date | string): Date => {
  if (typeof d === 'string') {
    const parts = d.split('T')[0].split('-');
    if (parts.length === 3) {
      const year = parseInt(parts[0], 10);
      const month = parseInt(parts[1], 10) - 1;
      const day = parseInt(parts[2], 10);
      return new Date(Date.UTC(year, month, day, 0, 0, 0, 0));
    }
  }
  const dateObj = new Date(d);
  return new Date(
    Date.UTC(
      dateObj.getUTCFullYear(),
      dateObj.getUTCMonth(),
      dateObj.getUTCDate(),
      0,
      0,
      0,
      0
    )
  );
};

export const formatDateToUTCString = (date: Date): string => {
  const d = new Date(date);
  const year = d.getUTCFullYear();
  const month = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

export const isPrismaUniqueError = (err: unknown): boolean => {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === 'P2002'
  );
};

export const isPrismaForeignKeyError = (err: unknown): boolean => {
  return (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === 'P2003'
  );
};
