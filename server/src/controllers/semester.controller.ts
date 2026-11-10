import { Request, Response } from 'express';
import { Term } from '@prisma/client';
import { prisma } from '../config/db.js';
import {
  buildUserWhere,
  ensureUserExists,
  isValidUUID,
  normalizeToUTCMidnight,
} from '../utils/queryHelper.js';
import { formatSemester } from '../utils/serializers.js';

const VALID_TERMS: Term[] = ['Fall', 'Spring', 'Summer', 'Winter', 'Other'];

export const createSemester = async (req: Request, res: Response): Promise<void> => {
  try {
    const { name, year, term, startDate, endDate, isActive, isArchived } = req.body;

    if (!name || !year || !term || !startDate || !endDate) {
      res.status(400).json({
        success: false,
        message: 'Name, year, term, startDate, and endDate are required fields.',
      });
      return;
    }

    if (!VALID_TERMS.includes(term as Term)) {
      res.status(400).json({
        success: false,
        message: `Invalid term. Allowed: ${VALID_TERMS.join(', ')}`,
      });
      return;
    }

    const parsedStart = normalizeToUTCMidnight(startDate);
    const parsedEnd = normalizeToUTCMidnight(endDate);

    if (isNaN(parsedStart.getTime()) || isNaN(parsedEnd.getTime())) {
      res.status(400).json({
        success: false,
        message: 'Invalid startDate or endDate format.',
      });
      return;
    }

    if (parsedStart.getTime() > parsedEnd.getTime()) {
      res.status(400).json({
        success: false,
        message: 'Start date cannot be after end date.',
      });
      return;
    }

    await ensureUserExists(req.userId, req.user);

    const semester = await prisma.$transaction(async (tx) => {
      if (isActive) {
        await tx.semester.updateMany({
          where: buildUserWhere(req.userId, { isActive: true }),
          data: { isActive: false },
        });
      }

      return tx.semester.create({
        data: {
          userId: req.userId ?? null,
          name: String(name).trim(),
          year: Number(year),
          term: term as Term,
          startDate: parsedStart,
          endDate: parsedEnd,
          isActive: Boolean(isActive),
          isArchived: Boolean(isArchived),
        },
      });
    });

    res.status(201).json({
      success: true,
      message: 'Semester created successfully',
      data: formatSemester(semester),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create semester';
    res.status(500).json({ success: false, message });
  }
};

export const getSemesters = async (req: Request, res: Response): Promise<void> => {
  try {
    const { active, archived, all } = req.query;
    const baseWhere: Record<string, unknown> = {};

    if (active === 'true') {
      baseWhere.isActive = true;
    }

    if (all !== 'true') {
      if (archived === 'true') {
        baseWhere.isArchived = true;
      } else {
        baseWhere.isArchived = false;
      }
    }

    const semesters = await prisma.semester.findMany({
      where: buildUserWhere(req.userId, baseWhere),
      orderBy: [{ year: 'desc' }, { startDate: 'desc' }],
    });

    const formatted = semesters.map(formatSemester);

    res.status(200).json({
      success: true,
      count: formatted.length,
      data: formatted,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch semesters';
    res.status(500).json({ success: false, message });
  }
};

export const getSemesterById = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;

    if (!isValidUUID(id)) {
      res.status(400).json({
        success: false,
        message: 'Invalid semester ID format',
      });
      return;
    }

    const semester = await prisma.semester.findFirst({
      where: buildUserWhere(req.userId, { id }),
    });

    if (!semester) {
      res.status(404).json({
        success: false,
        message: 'Semester not found',
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: formatSemester(semester),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch semester';
    res.status(500).json({ success: false, message });
  }
};

export const updateSemester = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const { name, year, term, startDate, endDate, isActive, isArchived } = req.body;

    if (!isValidUUID(id)) {
      res.status(400).json({
        success: false,
        message: 'Invalid semester ID format',
      });
      return;
    }

    const existing = await prisma.semester.findFirst({
      where: buildUserWhere(req.userId, { id }),
    });

    if (!existing) {
      res.status(404).json({
        success: false,
        message: 'Semester not found',
      });
      return;
    }

    if (term !== undefined && !VALID_TERMS.includes(term as Term)) {
      res.status(400).json({
        success: false,
        message: `Invalid term. Allowed: ${VALID_TERMS.join(', ')}`,
      });
      return;
    }

    const effectiveStart =
      startDate !== undefined ? normalizeToUTCMidnight(startDate) : existing.startDate;
    const effectiveEnd =
      endDate !== undefined ? normalizeToUTCMidnight(endDate) : existing.endDate;

    if (effectiveStart.getTime() > effectiveEnd.getTime()) {
      res.status(400).json({
        success: false,
        message: 'Start date cannot be after end date.',
      });
      return;
    }

    const updateData: Record<string, unknown> = {};
    if (name !== undefined) updateData.name = String(name).trim();
    if (year !== undefined) updateData.year = Number(year);
    if (term !== undefined) updateData.term = term as Term;
    if (startDate !== undefined) updateData.startDate = effectiveStart;
    if (endDate !== undefined) updateData.endDate = effectiveEnd;
    if (isActive !== undefined) updateData.isActive = Boolean(isActive);
    if (isArchived !== undefined) updateData.isArchived = Boolean(isArchived);

    const updatedSemester = await prisma.$transaction(async (tx) => {
      if (isActive === true) {
        await tx.semester.updateMany({
          where: buildUserWhere(req.userId, {
            id: { not: id },
            isActive: true,
          }),
          data: { isActive: false },
        });
      }

      return tx.semester.update({
        where: { id },
        data: updateData,
      });
    });

    res.status(200).json({
      success: true,
      message: 'Semester updated successfully',
      data: formatSemester(updatedSemester),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update semester';
    res.status(500).json({ success: false, message });
  }
};

export const deleteSemester = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const { force, archive } = req.query;

    if (!isValidUUID(id)) {
      res.status(400).json({
        success: false,
        message: 'Invalid semester ID format',
      });
      return;
    }

    const semester = await prisma.semester.findFirst({
      where: buildUserWhere(req.userId, { id }),
    });

    if (!semester) {
      res.status(404).json({
        success: false,
        message: 'Semester not found',
      });
      return;
    }

    const [courseCount, classCount] = await Promise.all([
      prisma.course.count({ where: buildUserWhere(req.userId, { semesterId: id }) }),
      prisma.classInstance.count({ where: buildUserWhere(req.userId, { semesterId: id }) }),
    ]);

    if (archive === 'true' || (courseCount > 0 && force !== 'true')) {
      const archivedSemester = await prisma.semester.update({
        where: { id },
        data: { isArchived: true, isActive: false },
      });

      res.status(200).json({
        success: true,
        message: `Semester contains ${courseCount} course(s) and ${classCount} class instance(s). It has been safely archived to preserve historical data.`,
        data: formatSemester(archivedSemester),
        archived: true,
      });
      return;
    }

    // Referential integrity: ON DELETE CASCADE cleanly deletes dependent courses, schedules, class instances, and events
    const deletedSemester = await prisma.semester.delete({
      where: { id },
    });

    res.status(200).json({
      success: true,
      message: 'Semester deleted successfully',
      data: formatSemester(deletedSemester),
      archived: false,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete semester';
    res.status(500).json({ success: false, message });
  }
};
