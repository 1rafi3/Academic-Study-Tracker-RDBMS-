import { Request, Response } from 'express';
import { DayOfWeek, ScheduleType } from '@prisma/client';
import { prisma } from '../config/db.js';
import { DAYS_OF_WEEK } from '../types/academic.types.js';
import { buildUserWhere, isValidUUID } from '../utils/queryHelper.js';
import { formatSchedule } from '../utils/serializers.js';

const timeRegex = /^([0-1]?[0-9]|2[0-3]):[0-5][0-9]$/;
const VALID_TYPES: ScheduleType[] = ['Lecture', 'Lab', 'Tutorial', 'Seminar', 'Other'];

export const getSchedules = async (req: Request, res: Response): Promise<void> => {
  try {
    const courseId = req.params.courseId as string;

    if (!isValidUUID(courseId)) {
      res.status(400).json({
        success: false,
        message: 'Invalid course ID format',
      });
      return;
    }

    const course = await prisma.course.findFirst({
      where: buildUserWhere(req.userId, { id: courseId }),
      include: {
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

    const formatted = course.schedules.map(formatSchedule);

    res.status(200).json({
      success: true,
      count: formatted.length,
      data: formatted,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch schedules';
    res.status(500).json({ success: false, message });
  }
};

export const addSchedule = async (req: Request, res: Response): Promise<void> => {
  try {
    const courseId = req.params.courseId as string;
    const { dayOfWeek, startTime, endTime, room, type } = req.body;

    if (!isValidUUID(courseId)) {
      res.status(400).json({
        success: false,
        message: 'Invalid course ID format',
      });
      return;
    }

    if (!dayOfWeek || !startTime || !endTime) {
      res.status(400).json({
        success: false,
        message: 'Day of week, start time, and end time are required.',
      });
      return;
    }

    if (!DAYS_OF_WEEK.includes(dayOfWeek as DayOfWeek)) {
      res.status(400).json({
        success: false,
        message: `Invalid day of week. Allowed: ${DAYS_OF_WEEK.join(', ')}`,
      });
      return;
    }

    if (!timeRegex.test(startTime) || !timeRegex.test(endTime)) {
      res.status(400).json({
        success: false,
        message: 'Start time and End time must be in HH:mm format (e.g. 09:30, 14:00)',
      });
      return;
    }

    if (startTime >= endTime) {
      res.status(400).json({
        success: false,
        message: 'End time must be after start time',
      });
      return;
    }

    const scheduleType = (type || 'Lecture') as ScheduleType;
    if (!VALID_TYPES.includes(scheduleType)) {
      res.status(400).json({
        success: false,
        message: `Invalid schedule type. Allowed: ${VALID_TYPES.join(', ')}`,
      });
      return;
    }

    const course = await prisma.course.findFirst({
      where: buildUserWhere(req.userId, { id: courseId }),
    });

    if (!course) {
      res.status(404).json({
        success: false,
        message: 'Course not found',
      });
      return;
    }

    const createdSchedule = await prisma.courseSchedule.create({
      data: {
        courseId: course.id,
        dayOfWeek: dayOfWeek as DayOfWeek,
        startTime: String(startTime).trim(),
        endTime: String(endTime).trim(),
        room: room ? String(room).trim() : '',
        type: scheduleType,
      },
    });

    res.status(201).json({
      success: true,
      message: 'Schedule added successfully',
      data: formatSchedule(createdSchedule),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to add schedule';
    res.status(500).json({ success: false, message });
  }
};

export const updateSchedule = async (req: Request, res: Response): Promise<void> => {
  try {
    const courseId = req.params.courseId as string;
    const scheduleId = req.params.scheduleId as string;
    const { dayOfWeek, startTime, endTime, room, type } = req.body;

    if (!isValidUUID(courseId) || !isValidUUID(scheduleId)) {
      res.status(400).json({
        success: false,
        message: 'Invalid course or schedule ID format',
      });
      return;
    }

    const course = await prisma.course.findFirst({
      where: buildUserWhere(req.userId, { id: courseId }),
    });

    if (!course) {
      res.status(404).json({
        success: false,
        message: 'Course not found',
      });
      return;
    }

    const existingSchedule = await prisma.courseSchedule.findFirst({
      where: { id: scheduleId, courseId: course.id },
    });

    if (!existingSchedule) {
      res.status(404).json({
        success: false,
        message: 'Schedule entry not found in this course',
      });
      return;
    }

    const updateData: Record<string, unknown> = {};

    if (dayOfWeek !== undefined) {
      if (!DAYS_OF_WEEK.includes(dayOfWeek as DayOfWeek)) {
        res.status(400).json({
          success: false,
          message: `Invalid day of week. Allowed: ${DAYS_OF_WEEK.join(', ')}`,
        });
        return;
      }
      updateData.dayOfWeek = dayOfWeek as DayOfWeek;
    }

    const newStart = startTime !== undefined ? String(startTime).trim() : existingSchedule.startTime;
    const newEnd = endTime !== undefined ? String(endTime).trim() : existingSchedule.endTime;

    if (startTime !== undefined) {
      if (!timeRegex.test(newStart)) {
        res.status(400).json({
          success: false,
          message: 'Start time must be in HH:mm format (e.g. 09:30)',
        });
        return;
      }
      updateData.startTime = newStart;
    }

    if (endTime !== undefined) {
      if (!timeRegex.test(newEnd)) {
        res.status(400).json({
          success: false,
          message: 'End time must be in HH:mm format (e.g. 11:00)',
        });
        return;
      }
      updateData.endTime = newEnd;
    }

    if (newStart >= newEnd) {
      res.status(400).json({
        success: false,
        message: 'End time must be after start time',
      });
      return;
    }

    if (room !== undefined) updateData.room = String(room).trim();
    if (type !== undefined) {
      if (!VALID_TYPES.includes(type as ScheduleType)) {
        res.status(400).json({
          success: false,
          message: `Invalid schedule type. Allowed: ${VALID_TYPES.join(', ')}`,
        });
        return;
      }
      updateData.type = type as ScheduleType;
    }

    const updatedSchedule = await prisma.courseSchedule.update({
      where: { id: scheduleId },
      data: updateData,
    });

    res.status(200).json({
      success: true,
      message: 'Schedule updated successfully',
      data: formatSchedule(updatedSchedule),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update schedule';
    res.status(500).json({ success: false, message });
  }
};

export const deleteSchedule = async (req: Request, res: Response): Promise<void> => {
  try {
    const courseId = req.params.courseId as string;
    const scheduleId = req.params.scheduleId as string;

    if (!isValidUUID(courseId) || !isValidUUID(scheduleId)) {
      res.status(400).json({
        success: false,
        message: 'Invalid course or schedule ID format',
      });
      return;
    }

    const course = await prisma.course.findFirst({
      where: buildUserWhere(req.userId, { id: courseId }),
    });

    if (!course) {
      res.status(404).json({
        success: false,
        message: 'Course not found',
      });
      return;
    }

    const schedule = await prisma.courseSchedule.findFirst({
      where: { id: scheduleId, courseId: course.id },
    });

    if (!schedule) {
      res.status(404).json({
        success: false,
        message: 'Schedule entry not found in this course',
      });
      return;
    }

    // ON DELETE SET NULL preserves existing historical class instances
    await prisma.courseSchedule.delete({
      where: { id: scheduleId },
    });

    res.status(200).json({
      success: true,
      message: 'Schedule removed successfully',
      data: { _id: scheduleId, id: scheduleId },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete schedule';
    res.status(500).json({ success: false, message });
  }
};
