import { Request, Response } from 'express';
import { DayOfWeek, ScheduleType } from '@prisma/client';
import { prisma } from '../config/db.js';
import { DAYS_OF_WEEK } from '../types/academic.types.js';
import {
  buildUserWhere,
  ensureUserExists,
  isPrismaUniqueError,
  isValidUUID,
} from '../utils/queryHelper.js';
import { formatCourse } from '../utils/serializers.js';

const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
const VALID_SCHEDULE_TYPES: ScheduleType[] = ['Lecture', 'Lab', 'Tutorial', 'Seminar', 'Other'];

function generateCourseCode(name: string): string {
  if (!name) return 'COURSE';
  const clean = String(name).replace(/\([^)]*\)/g, '').trim();
  const tokens = clean.split(/[\s/-]+/).filter(Boolean);
  const stopWords = new Set(['of', 'in', 'to', 'for', 'the', 'a', 'an', 'on', 'with', 'by']);
  let abbr = '';
  for (const token of tokens) {
    const lower = token.toLowerCase();
    if (lower === 'and' || token === '&') {
      abbr += '&';
      continue;
    }
    if (stopWords.has(lower) && tokens.length > 2) continue;
    const ch = token.charAt(0).toUpperCase();
    if (/[A-Z0-9]/.test(ch)) abbr += ch;
  }
  return abbr || clean.slice(0, 4).toUpperCase();
}

function validateScheduleSlots(schedules: any[]): string | null {
  for (const s of schedules) {
    if (!s || !s.dayOfWeek || !DAYS_OF_WEEK.includes(s.dayOfWeek)) {
      return `Invalid day of week in schedule. Allowed: ${DAYS_OF_WEEK.join(', ')}`;
    }
    if (!s.startTime || !s.endTime || !timeRegex.test(s.startTime) || !timeRegex.test(s.endTime)) {
      return 'Schedule startTime and endTime must be in HH:mm format';
    }
    if (s.startTime >= s.endTime) {
      return 'End time must be after start time';
    }
    if (s.type && !VALID_SCHEDULE_TYPES.includes(s.type)) {
      return `Invalid schedule type. Allowed: ${VALID_SCHEDULE_TYPES.join(', ')}`;
    }
  }
  return null;
}

export const createCourse = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      courseCode,
      courseName,
      credit,
      instructor,
      description,
      color,
      semesterId,
      schedules,
      isArchived,
    } = req.body;

    if (!courseName || !semesterId) {
      res.status(400).json({
        success: false,
        message: 'Course name and semester ID are required.',
      });
      return;
    }

    if (!isValidUUID(semesterId)) {
      res.status(400).json({
        success: false,
        message: 'Invalid semester ID format',
      });
      return;
    }

    const semesterExists = await prisma.semester.findFirst({
      where: buildUserWhere(req.userId, { id: semesterId }),
    });

    if (!semesterExists) {
      res.status(400).json({
        success: false,
        message: 'Referenced semester does not exist or does not belong to you',
      });
      return;
    }

    if (Array.isArray(schedules) && schedules.length > 0) {
      const schedErr = validateScheduleSlots(schedules);
      if (schedErr) {
        res.status(400).json({
          success: false,
          message: schedErr,
        });
        return;
      }
    }

    await ensureUserExists(req.userId, req.user);

    const finalCode =
      courseCode && String(courseCode).trim()
        ? String(courseCode).trim().toUpperCase()
        : generateCourseCode(String(courseName));

    const parsedCredit =
      credit !== undefined && credit !== '' && !isNaN(Number(credit)) ? Number(credit) : 3.0;

    if (parsedCredit < 0 || parsedCredit > 10) {
      res.status(400).json({
        success: false,
        message: 'Credit must be between 0 and 10',
      });
      return;
    }

    const scheduleRows = Array.isArray(schedules)
      ? schedules.map((s) => ({
          dayOfWeek: s.dayOfWeek as DayOfWeek,
          startTime: String(s.startTime).trim(),
          endTime: String(s.endTime).trim(),
          room: s.room ? String(s.room).trim() : '',
          type: (s.type || 'Lecture') as ScheduleType,
        }))
      : [];

    const course = await prisma.course.create({
      data: {
        userId: req.userId ?? null,
        courseCode: finalCode,
        courseName: String(courseName).trim(),
        credit: parsedCredit,
        instructor: instructor ? String(instructor).trim() : '',
        description: description ? String(description).trim() : '',
        color: color || '#6366f1',
        semesterId,
        isArchived: Boolean(isArchived),
        schedules: scheduleRows.length > 0 ? { create: scheduleRows } : undefined,
      },
      include: {
        schedules: true,
      },
    });

    res.status(201).json({
      success: true,
      message: 'Course created successfully',
      data: formatCourse(course),
    });
  } catch (error: unknown) {
    if (isPrismaUniqueError(error)) {
      res.status(400).json({
        success: false,
        message: 'A course with this course code already exists in this semester.',
      });
      return;
    }

    const message = error instanceof Error ? error.message : 'Failed to create course';
    res.status(500).json({ success: false, message });
  }
};

export const getCourses = async (req: Request, res: Response): Promise<void> => {
  try {
    const { semesterId, archived, all } = req.query;
    const baseWhere: Record<string, unknown> = {};

    if (semesterId) {
      if (!isValidUUID(String(semesterId))) {
        res.status(400).json({
          success: false,
          message: 'Invalid semester ID format',
        });
        return;
      }
      baseWhere.semesterId = String(semesterId);
    }

    if (all !== 'true') {
      if (archived === 'true') {
        baseWhere.isArchived = true;
      } else {
        baseWhere.isArchived = false;
      }
    }

    const courses = await prisma.course.findMany({
      where: buildUserWhere(req.userId, baseWhere),
      include: {
        semester: {
          select: { id: true, name: true, year: true, term: true, isActive: true },
        },
        schedules: {
          orderBy: { startTime: 'asc' },
        },
      },
      orderBy: { courseCode: 'asc' },
    });

    const formatted = courses.map(formatCourse);

    res.status(200).json({
      success: true,
      count: formatted.length,
      data: formatted,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch courses';
    res.status(500).json({ success: false, message });
  }
};

export const getCourseById = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;

    if (!isValidUUID(id)) {
      res.status(400).json({
        success: false,
        message: 'Invalid course ID format',
      });
      return;
    }

    const course = await prisma.course.findFirst({
      where: buildUserWhere(req.userId, { id }),
      include: {
        semester: {
          select: { id: true, name: true, year: true, term: true, isActive: true },
        },
        schedules: {
          orderBy: { startTime: 'asc' },
        },
      },
    });

    if (!course) {
      res.status(404).json({
        success: false,
        message: 'Course not found',
      });
      return;
    }

    res.status(200).json({
      success: true,
      data: formatCourse(course),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch course';
    res.status(500).json({ success: false, message });
  }
};

export const updateCourse = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const {
      courseCode,
      courseName,
      credit,
      instructor,
      description,
      color,
      semesterId,
      schedules,
      isArchived,
    } = req.body;

    if (!isValidUUID(id)) {
      res.status(400).json({
        success: false,
        message: 'Invalid course ID format',
      });
      return;
    }

    const existing = await prisma.course.findFirst({
      where: buildUserWhere(req.userId, { id }),
      include: { schedules: true },
    });

    if (!existing) {
      res.status(404).json({
        success: false,
        message: 'Course not found',
      });
      return;
    }

    if (semesterId !== undefined) {
      if (!isValidUUID(semesterId)) {
        res.status(400).json({
          success: false,
          message: 'Invalid semester ID format',
        });
        return;
      }
      const semesterExists = await prisma.semester.findFirst({
        where: buildUserWhere(req.userId, { id: semesterId }),
      });
      if (!semesterExists) {
        res.status(400).json({
          success: false,
          message: 'Referenced semester does not exist or does not belong to you',
        });
        return;
      }
    }

    if (schedules !== undefined && Array.isArray(schedules) && schedules.length > 0) {
      const schedErr = validateScheduleSlots(schedules);
      if (schedErr) {
        res.status(400).json({
          success: false,
          message: schedErr,
        });
        return;
      }
    }

    const updateData: Record<string, unknown> = {};
    if (courseCode !== undefined) {
      const trimmed = String(courseCode).trim();
      updateData.courseCode = trimmed
        ? trimmed.toUpperCase()
        : generateCourseCode(String(courseName || existing.courseName || 'COURSE'));
    }
    if (courseName !== undefined) updateData.courseName = String(courseName).trim();
    if (credit !== undefined && credit !== '' && !isNaN(Number(credit))) {
      updateData.credit = Number(credit);
    }
    if (instructor !== undefined) updateData.instructor = String(instructor).trim();
    if (description !== undefined) updateData.description = String(description).trim();
    if (color !== undefined) updateData.color = color;
    if (semesterId !== undefined) updateData.semesterId = semesterId;
    if (isArchived !== undefined) updateData.isArchived = Boolean(isArchived);

    const updatedCourse = await prisma.$transaction(async (tx) => {
      if (schedules !== undefined && Array.isArray(schedules)) {
        const existingIds = new Set(existing.schedules.map((s) => s.id));
        const retainedIds = new Set<string>();

        for (const s of schedules) {
          const incomingId = s._id || s.id;
          const payload = {
            dayOfWeek: s.dayOfWeek as DayOfWeek,
            startTime: String(s.startTime).trim(),
            endTime: String(s.endTime).trim(),
            room: s.room ? String(s.room).trim() : '',
            type: (s.type || 'Lecture') as ScheduleType,
          };

          if (incomingId && existingIds.has(String(incomingId))) {
            retainedIds.add(String(incomingId));
            await tx.courseSchedule.update({
              where: { id: String(incomingId) },
              data: payload,
            });
          } else {
            await tx.courseSchedule.create({
              data: {
                courseId: id,
                ...payload,
              },
            });
          }
        }

        const toRemove = existing.schedules
          .filter((s) => !retainedIds.has(s.id))
          .map((s) => s.id);
        if (toRemove.length > 0) {
          await tx.courseSchedule.deleteMany({
            where: { id: { in: toRemove }, courseId: id },
          });
        }
      }

      return tx.course.update({
        where: { id },
        data: updateData,
        include: {
          semester: {
            select: { id: true, name: true, year: true, term: true, isActive: true },
          },
          schedules: {
            orderBy: { startTime: 'asc' },
          },
        },
      });
    });

    res.status(200).json({
      success: true,
      message: 'Course updated successfully',
      data: formatCourse(updatedCourse),
    });
  } catch (error: unknown) {
    if (isPrismaUniqueError(error)) {
      res.status(400).json({
        success: false,
        message: 'A course with this course code already exists in this semester.',
      });
      return;
    }

    const message = error instanceof Error ? error.message : 'Failed to update course';
    res.status(500).json({ success: false, message });
  }
};

export const deleteCourse = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const { force } = req.query;

    if (!isValidUUID(id)) {
      res.status(400).json({
        success: false,
        message: 'Invalid course ID format',
      });
      return;
    }

    const course = await prisma.course.findFirst({
      where: buildUserWhere(req.userId, { id }),
      include: { schedules: true },
    });

    if (!course) {
      res.status(404).json({
        success: false,
        message: 'Course not found',
      });
      return;
    }

    const classCount = await prisma.classInstance.count({
      where: buildUserWhere(req.userId, { courseId: id }),
    });

    if (classCount > 0 && force !== 'true') {
      const archivedCourse = await prisma.course.update({
        where: { id },
        data: { isArchived: true },
        include: {
          semester: {
            select: { id: true, name: true, year: true, term: true, isActive: true },
          },
          schedules: true,
        },
      });

      res.status(200).json({
        success: true,
        message: `Course has ${classCount} historical class occurrence(s). It has been safely archived to preserve attendance history.`,
        data: formatCourse(archivedCourse),
        archived: true,
      });
      return;
    }

    // ON DELETE CASCADE cleans up course_schedules, class_instances, and academic_events
    const deletedCourse = await prisma.course.delete({
      where: { id },
      include: { schedules: true },
    });

    res.status(200).json({
      success: true,
      message: 'Course permanently removed successfully',
      data: formatCourse(deletedCourse),
      archived: false,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete course';
    res.status(500).json({ success: false, message });
  }
};
