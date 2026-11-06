import { Request, Response } from 'express';
import crypto from 'crypto';
import { prisma } from '../config/db.js';
import { ensureUserExists } from '../utils/queryHelper.js';
import {
  hashPassword,
  signLocalAuthToken,
  verifyPassword,
} from '../utils/localAuth.js';

export interface MigrationSummaryResponse {
  success: boolean;
  message: string;
  migrated: {
    semesters: number;
    courses: number;
    classInstances: number;
    academicEvents: number;
  };
  totalMigrated: number;
}

const DEMO_ACCOUNT_META: Record<
  string,
  { track: string; focus: string; badgeColor: string }
> = {
  'rafi@academic.edu': {
    track: 'CSE 3rd Year — Database Track',
    focus: '4 Courses • DBMS Safe (87.5%) & OOP Recovery Demo',
    badgeColor: '#6366f1',
  },
  'nusrat@academic.edu': {
    track: 'CSE AI & SE — Morning Batch',
    focus: '4 Courses • AI (90% Safe) & Networks (77.8% Warning)',
    badgeColor: '#8b5cf6',
  },
  'tanvir@academic.edu': {
    track: 'EEE Hardware Track — Recovery Case',
    focus: '3 Courses • Low Attendance (Danger Zone) & Cancelled Labs',
    badgeColor: '#f59e0b',
  },
  'farhana@academic.edu': {
    track: 'BBA Finance & Business Analytics',
    focus: '3 Courses • Accounting, Marketing & Statistics Schedule',
    badgeColor: '#10b981',
  },
};

const safeCompare = (a?: string, b?: string): boolean => {
  if (!a || !b) return false;
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * POST /api/auth/local-login
 * Authenticates a user stored in MySQL `users` table via salted scrypt password verification.
 */
export const localLogin = async (req: Request, res: Response): Promise<void> => {
  try {
    const emailRaw = req.body?.email;
    const passwordRaw = req.body?.password;

    if (!emailRaw || typeof emailRaw !== 'string' || !passwordRaw || typeof passwordRaw !== 'string') {
      res.status(400).json({
        success: false,
        message: 'Email and password are required.',
      });
      return;
    }

    const email = emailRaw.trim().toLowerCase();
    const user = await prisma.user.findUnique({
      where: { email },
    });

    if (!user || !user.passwordHash || !verifyPassword(passwordRaw, user.passwordHash)) {
      res.status(401).json({
        success: false,
        message: 'Invalid email or password.',
      });
      return;
    }

    const token = signLocalAuthToken({
      userId: user.id,
      email: user.email,
      name: user.name,
    });

    res.status(200).json({
      success: true,
      message: 'Signed in successfully with MySQL RDBMS authentication.',
      data: {
        token,
        user: {
          $id: user.id,
          id: user.id,
          email: user.email,
          name: user.name,
          emailVerification: true,
          authProvider: 'mysql-rdbms',
        },
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Local authentication failed';
    res.status(500).json({
      success: false,
      message,
    });
  }
};

/**
 * POST /api/auth/local-register
 * Registers a new student account directly into MySQL `users` table with salted scrypt password hash.
 */
export const localRegister = async (req: Request, res: Response): Promise<void> => {
  try {
    const emailRaw = req.body?.email;
    const passwordRaw = req.body?.password;
    const nameRaw = req.body?.name;

    if (!emailRaw || typeof emailRaw !== 'string' || !emailRaw.includes('@')) {
      res.status(400).json({
        success: false,
        message: 'Valid email address is required.',
      });
      return;
    }

    if (!passwordRaw || typeof passwordRaw !== 'string' || passwordRaw.length < 8) {
      res.status(400).json({
        success: false,
        message: 'Password must be at least 8 characters long.',
      });
      return;
    }

    const email = emailRaw.trim().toLowerCase();
    const name = typeof nameRaw === 'string' && nameRaw.trim() ? nameRaw.trim() : email.split('@')[0];

    const existing = await prisma.user.findUnique({
      where: { email },
    });

    if (existing) {
      res.status(409).json({
        success: false,
        message: 'An account with this email address already exists.',
      });
      return;
    }

    const user = await prisma.user.create({
      data: {
        email,
        name,
        passwordHash: hashPassword(passwordRaw),
      },
    });

    const token = signLocalAuthToken({
      userId: user.id,
      email: user.email,
      name: user.name,
    });

    res.status(201).json({
      success: true,
      message: 'Account registered in MySQL successfully.',
      data: {
        token,
        user: {
          $id: user.id,
          id: user.id,
          email: user.email,
          name: user.name,
          emailVerification: true,
          authProvider: 'mysql-rdbms',
        },
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Registration failed';
    res.status(500).json({
      success: false,
      message,
    });
  }
};

/**
 * GET /api/auth/demo-accounts
 * Lists pre-seeded MySQL demo student profiles (never exposes password hashes).
 */
export const getDemoAccounts = async (_req: Request, res: Response): Promise<void> => {
  try {
    const demoEmails = Object.keys(DEMO_ACCOUNT_META);
    const users = await prisma.user.findMany({
      where: {
        email: { in: demoEmails },
        NOT: { passwordHash: null },
      },
      select: {
        id: true,
        email: true,
        name: true,
        _count: {
          select: {
            semesters: true,
            courses: true,
            classInstances: true,
            academicEvents: true,
          },
        },
      },
      orderBy: { email: 'asc' },
    });

    // Sort in predefined presentation order
    const ordered = demoEmails
      .map((em) => users.find((u) => u.email.toLowerCase() === em))
      .filter((u): u is NonNullable<typeof u> => Boolean(u))
      .map((u) => {
        const meta = DEMO_ACCOUNT_META[u.email.toLowerCase()];
        return {
          id: u.id,
          email: u.email,
          name: u.name,
          track: meta?.track || 'University Student',
          focus: meta?.focus || '',
          badgeColor: meta?.badgeColor || '#6366f1',
          counts: u._count,
        };
      });

    res.status(200).json({
      success: true,
      count: ordered.length,
      data: ordered,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to load demo accounts';
    res.status(500).json({
      success: false,
      message,
    });
  }
};

export const claimLegacyData = async (req: Request, res: Response): Promise<void> => {
  try {
    const userId = req.userId;

    if (!userId) {
      res.status(401).json({
        success: false,
        message: 'Authentication required. No authenticated user identity found.',
      });
      return;
    }

    const existingLock = await prisma.migrationLog.findUnique({
      where: { migrationKey: 'legacy_data_migration' },
    });

    if (existingLock) {
      if (existingLock.claimedBy === userId) {
        res.status(200).json({
          success: true,
          message: 'You have already claimed legacy academic data. Your account is up to date.',
          migrated: {
            semesters: 0,
            courses: 0,
            classInstances: 0,
            academicEvents: 0,
          },
          totalMigrated: 0,
        });
        return;
      }

      res.status(409).json({
        success: false,
        message: 'Legacy academic data has already been claimed and locked by another account.',
      });
      return;
    }

    const configuredSecret = process.env.LEGACY_MIGRATION_SECRET;
    if (configuredSecret) {
      const providedSecret = req.body?.migrationSecret;
      if (!safeCompare(providedSecret, configuredSecret)) {
        res.status(403).json({
          success: false,
          message: 'Invalid or missing migration secret. Unauthorized migration attempt.',
        });
        return;
      }
    }

    await ensureUserExists(userId, req.user);

    const migrationResult = await prisma.$transaction(async (tx) => {
      const unownedWhere = { userId: null };

      const [semResult, courseResult, classResult, eventResult] = await Promise.all([
        tx.semester.updateMany({ where: unownedWhere, data: { userId } }),
        tx.course.updateMany({ where: unownedWhere, data: { userId } }),
        tx.classInstance.updateMany({ where: unownedWhere, data: { userId } }),
        tx.academicEvent.updateMany({ where: unownedWhere, data: { userId } }),
      ]);

      const totalMigrated =
        semResult.count + courseResult.count + classResult.count + eventResult.count;

      await tx.migrationLog.create({
        data: {
          migrationKey: 'legacy_data_migration',
          claimedBy: userId,
          semestersMigrated: semResult.count,
          coursesMigrated: courseResult.count,
          classInstancesMigrated: classResult.count,
          academicEventsMigrated: eventResult.count,
          totalMigrated,
        },
      });

      return {
        semesters: semResult.count,
        courses: courseResult.count,
        classInstances: classResult.count,
        academicEvents: eventResult.count,
        totalMigrated,
      };
    });

    res.status(200).json({
      success: true,
      message:
        migrationResult.totalMigrated > 0
          ? 'Legacy data migration completed successfully.'
          : 'No legacy data found. Your account is already up to date.',
      migrated: {
        semesters: migrationResult.semesters,
        courses: migrationResult.courses,
        classInstances: migrationResult.classInstances,
        academicEvents: migrationResult.academicEvents,
      },
      totalMigrated: migrationResult.totalMigrated,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Legacy data migration failed';
    res.status(500).json({
      success: false,
      message,
    });
  }
};

export const getLegacyStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const unownedWhere = { userId: null };

    const [existingLock, semesters, courses, classInstances, academicEvents] = await Promise.all([
      prisma.migrationLog.findUnique({ where: { migrationKey: 'legacy_data_migration' } }),
      prisma.semester.count({ where: unownedWhere }),
      prisma.course.count({ where: unownedWhere }),
      prisma.classInstance.count({ where: unownedWhere }),
      prisma.academicEvent.count({ where: unownedWhere }),
    ]);

    const totalUnclaimed = semesters + courses + classInstances + academicEvents;

    res.status(200).json({
      success: true,
      hasUnclaimedData: totalUnclaimed > 0 && !existingLock,
      isLocked: Boolean(existingLock),
      claimedBy: existingLock?.claimedBy || null,
      unclaimedCounts: {
        semesters,
        courses,
        classInstances,
        academicEvents,
      },
      totalUnclaimed,
    });
  } catch {
    res.status(500).json({
      success: false,
      message: 'Failed to retrieve legacy data status',
    });
  }
};
