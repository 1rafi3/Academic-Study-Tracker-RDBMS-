import { Request, Response } from 'express';
import { prisma } from '../config/db.js';
import { ACADEMIC_EVENT_TYPES, AcademicEventType } from '../types/academic.types.js';
import {
  buildUserWhere,
  ensureUserExists,
  formatDateToUTCString,
  isValidUUID,
  normalizeToUTCMidnight,
  toDbEventType,
} from '../utils/queryHelper.js';
import { formatAcademicEvent } from '../utils/serializers.js';

export const getAcademicEvents = async (req: Request, res: Response): Promise<void> => {
  try {
    const { semesterId, courseId, startDate, endDate, date } = req.query;
    const baseWhere: Record<string, unknown> = {};

    if (semesterId) {
      if (!isValidUUID(String(semesterId))) {
        res.status(400).json({ success: false, message: 'Invalid semester ID format' });
        return;
      }
      baseWhere.semesterId = String(semesterId);
    }

    if (courseId) {
      if (courseId === 'general') {
        baseWhere.courseId = null;
      } else if (isValidUUID(String(courseId))) {
        baseWhere.courseId = String(courseId);
      } else {
        res.status(400).json({ success: false, message: 'Invalid course ID format' });
        return;
      }
    }

    if (date) {
      const targetDate = normalizeToUTCMidnight(String(date));
      baseWhere.OR = [
        { dateString: String(date) },
        { AND: [{ date: { lte: targetDate } }, { endDate: { gte: targetDate } }] },
      ];
    } else if (startDate || endDate) {
      const startD = startDate ? normalizeToUTCMidnight(String(startDate)) : null;
      const endD = endDate ? normalizeToUTCMidnight(String(endDate)) : null;

      if (startD && endD) {
        baseWhere.AND = [
          { date: { lte: endD } },
          {
            OR: [
              { endDate: { gte: startD } },
              { AND: [{ endDate: null }, { date: { gte: startD } }] },
            ],
          },
        ];
      } else if (startD) {
        baseWhere.OR = [
          { date: { gte: startD } },
          { endDate: { gte: startD } },
        ];
      } else if (endD) {
        baseWhere.date = { lte: endD };
      }
    }

    const events = await prisma.academicEvent.findMany({
      where: buildUserWhere(req.userId, baseWhere),
      include: {
        course: {
          select: { id: true, courseCode: true, courseName: true, color: true, instructor: true },
        },
        semester: {
          select: { id: true, name: true, year: true, term: true, isActive: true },
        },
      },
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    });

    const formatted = events.map(formatAcademicEvent);

    res.status(200).json({
      success: true,
      count: formatted.length,
      data: formatted,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to retrieve academic events';
    res.status(500).json({ success: false, message });
  }
};

export const getAcademicEventById = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;

    if (!isValidUUID(id)) {
      res.status(400).json({ success: false, message: 'Invalid academic event ID format' });
      return;
    }

    const event = await prisma.academicEvent.findFirst({
      where: buildUserWhere(req.userId, { id }),
      include: {
        course: {
          select: { id: true, courseCode: true, courseName: true, color: true, instructor: true },
        },
        semester: {
          select: { id: true, name: true, year: true, term: true, isActive: true },
        },
      },
    });

    if (!event) {
      res.status(404).json({ success: false, message: 'Academic event not found' });
      return;
    }

    res.status(200).json({
      success: true,
      data: formatAcademicEvent(event),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to retrieve academic event';
    res.status(500).json({ success: false, message });
  }
};

export const createAcademicEvent = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      title,
      eventType,
      date,
      dateString: reqDateString,
      semesterId,
      courseId,
      startTime,
      endTime,
      room,
      description,
      endDate,
      endDateString: reqEndDateString,
    } = req.body;

    if (!title || typeof title !== 'string' || !title.trim()) {
      res.status(400).json({ success: false, message: 'Event title is required' });
      return;
    }

    if (!eventType || !ACADEMIC_EVENT_TYPES.includes(eventType as AcademicEventType)) {
      res.status(400).json({
        success: false,
        message: `Invalid event type. Allowed types: ${ACADEMIC_EVENT_TYPES.join(', ')}`,
      });
      return;
    }

    if (!semesterId || !isValidUUID(String(semesterId))) {
      res.status(400).json({ success: false, message: 'Valid semester ID is required' });
      return;
    }

    const semester = await prisma.semester.findFirst({
      where: buildUserWhere(req.userId, { id: String(semesterId) }),
    });

    if (!semester) {
      res.status(404).json({
        success: false,
        message: 'Referenced semester does not exist or does not belong to you',
      });
      return;
    }

    let finalCourseId: string | null = null;
    if (courseId) {
      if (!isValidUUID(String(courseId))) {
        res.status(400).json({ success: false, message: 'Invalid course ID format' });
        return;
      }
      const course = await prisma.course.findFirst({
        where: buildUserWhere(req.userId, { id: String(courseId) }),
      });
      if (!course) {
        res.status(404).json({
          success: false,
          message: 'Referenced course does not exist or does not belong to you',
        });
        return;
      }
      finalCourseId = course.id;
    }

    const eventDateInput = date || reqDateString;
    if (!eventDateInput) {
      res.status(400).json({ success: false, message: 'Event date is required' });
      return;
    }

    const eventDate = normalizeToUTCMidnight(eventDateInput);
    const dateString = reqDateString || formatDateToUTCString(eventDate);

    let finalEndDate: Date | null = null;
    let finalEndDateString: string | null = null;
    const endDateInput = endDate || reqEndDateString;
    if (endDateInput) {
      finalEndDate = normalizeToUTCMidnight(endDateInput);
      finalEndDateString = reqEndDateString || formatDateToUTCString(finalEndDate);
      if (finalEndDate < eventDate) {
        res.status(400).json({ success: false, message: 'End date cannot be before start date' });
        return;
      }
    }

    const startStr = typeof startTime === 'string' ? startTime.trim() : '';
    const endStr = typeof endTime === 'string' ? endTime.trim() : '';

    if (startStr && endStr && startStr > endStr) {
      res.status(400).json({ success: false, message: 'Start time cannot be after end time' });
      return;
    }

    await ensureUserExists(req.userId, req.user);

    const createdEvent = await prisma.academicEvent.create({
      data: {
        userId: req.userId ?? null,
        title: title.trim(),
        eventType: toDbEventType(eventType as AcademicEventType),
        date: eventDate,
        dateString,
        endDate: finalEndDate,
        endDateString: finalEndDateString,
        semesterId: semester.id,
        courseId: finalCourseId,
        startTime: startStr,
        endTime: endStr,
        room: typeof room === 'string' ? room.trim() : '',
        description: typeof description === 'string' ? description.trim() : '',
      },
      include: {
        course: {
          select: { id: true, courseCode: true, courseName: true, color: true, instructor: true },
        },
        semester: {
          select: { id: true, name: true, year: true, term: true, isActive: true },
        },
      },
    });

    res.status(201).json({
      success: true,
      message: 'Academic event created successfully',
      data: formatAcademicEvent(createdEvent),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to create academic event';
    res.status(500).json({ success: false, message });
  }
};

export const updateAcademicEvent = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;

    if (!isValidUUID(id)) {
      res.status(400).json({ success: false, message: 'Invalid academic event ID format' });
      return;
    }

    const existing = await prisma.academicEvent.findFirst({
      where: buildUserWhere(req.userId, { id }),
    });

    if (!existing) {
      res.status(404).json({ success: false, message: 'Academic event not found' });
      return;
    }

    const {
      title,
      eventType,
      date,
      dateString: reqDateString,
      courseId,
      startTime,
      endTime,
      room,
      description,
      endDate,
      endDateString: reqEndDateString,
    } = req.body;

    const updateFields: Record<string, unknown> = {};

    if (title !== undefined) {
      if (typeof title !== 'string' || !title.trim()) {
        res.status(400).json({ success: false, message: 'Event title cannot be empty' });
        return;
      }
      updateFields.title = title.trim();
    }

    if (eventType !== undefined) {
      if (!ACADEMIC_EVENT_TYPES.includes(eventType as AcademicEventType)) {
        res.status(400).json({
          success: false,
          message: `Invalid event type. Allowed types: ${ACADEMIC_EVENT_TYPES.join(', ')}`,
        });
        return;
      }
      updateFields.eventType = toDbEventType(eventType as AcademicEventType);
    }

    if (date !== undefined || reqDateString !== undefined) {
      const eventDateInput = date || reqDateString;
      const eventDate = normalizeToUTCMidnight(eventDateInput);
      updateFields.date = eventDate;
      updateFields.dateString = reqDateString || formatDateToUTCString(eventDate);
    }

    if (courseId !== undefined) {
      if (courseId === null || courseId === '') {
        updateFields.courseId = null;
      } else if (isValidUUID(String(courseId))) {
        const course = await prisma.course.findFirst({
          where: buildUserWhere(req.userId, { id: String(courseId) }),
        });
        if (!course) {
          res.status(404).json({
            success: false,
            message: 'Referenced course does not exist or does not belong to you',
          });
          return;
        }
        updateFields.courseId = course.id;
      } else {
        res.status(400).json({ success: false, message: 'Invalid course ID format' });
        return;
      }
    }

    const nextStart =
      startTime !== undefined
        ? typeof startTime === 'string'
          ? startTime.trim()
          : ''
        : existing.startTime;
    const nextEnd =
      endTime !== undefined
        ? typeof endTime === 'string'
          ? endTime.trim()
          : ''
        : existing.endTime;

    if (nextStart && nextEnd && nextStart > nextEnd) {
      res.status(400).json({ success: false, message: 'Start time cannot be after end time' });
      return;
    }

    if (startTime !== undefined) updateFields.startTime = nextStart;
    if (endTime !== undefined) updateFields.endTime = nextEnd;
    if (room !== undefined) updateFields.room = typeof room === 'string' ? room.trim() : '';
    if (description !== undefined) {
      updateFields.description = typeof description === 'string' ? description.trim() : '';
    }

    if (reqEndDateString !== undefined || endDate !== undefined) {
      if (reqEndDateString === null || reqEndDateString === '' || endDate === null) {
        updateFields.endDate = null;
        updateFields.endDateString = null;
      } else {
        const endDateInput = endDate || reqEndDateString;
        const computedEndDate = normalizeToUTCMidnight(endDateInput);
        const startCheckDate = (updateFields.date as Date | undefined) ?? existing.date;
        if (computedEndDate < startCheckDate) {
          res.status(400).json({ success: false, message: 'End date cannot be before start date' });
          return;
        }
        updateFields.endDate = computedEndDate;
        updateFields.endDateString = reqEndDateString || formatDateToUTCString(computedEndDate);
      }
    }

    const updated = await prisma.academicEvent.update({
      where: { id },
      data: updateFields,
      include: {
        course: {
          select: { id: true, courseCode: true, courseName: true, color: true, instructor: true },
        },
        semester: {
          select: { id: true, name: true, year: true, term: true, isActive: true },
        },
      },
    });

    res.status(200).json({
      success: true,
      message: 'Academic event updated successfully',
      data: formatAcademicEvent(updated),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update academic event';
    res.status(500).json({ success: false, message });
  }
};

export const deleteAcademicEvent = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;

    if (!isValidUUID(id)) {
      res.status(400).json({ success: false, message: 'Invalid academic event ID format' });
      return;
    }

    const existing = await prisma.academicEvent.findFirst({
      where: buildUserWhere(req.userId, { id }),
    });

    if (!existing) {
      res.status(404).json({ success: false, message: 'Academic event not found' });
      return;
    }

    const deleted = await prisma.academicEvent.delete({
      where: { id },
    });

    res.status(200).json({
      success: true,
      message: 'Academic event deleted successfully',
      data: formatAcademicEvent(deleted),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete academic event';
    res.status(500).json({ success: false, message });
  }
};

/**
 * PATCH /api/academic-events/:id/result
 * Updates event obtainedMarks, fullMarks, personalNotes, and isCompleted cleanly without touching event details.
 */
export const updateEventResult = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;

    if (!isValidUUID(id)) {
      res.status(400).json({ success: false, message: 'Invalid academic event ID format' });
      return;
    }

    const existing = await prisma.academicEvent.findFirst({
      where: buildUserWhere(req.userId, { id }),
    });

    if (!existing) {
      res.status(404).json({ success: false, message: 'Academic event not found' });
      return;
    }

    const { obtainedMarks, fullMarks, personalNotes, isCompleted } = req.body;
    const updateFields: Record<string, unknown> = {};

    if (fullMarks !== undefined) {
      if (fullMarks === null) {
        updateFields.fullMarks = null;
      } else {
        const fm = Number(fullMarks);
        if (isNaN(fm) || fm < 0) {
          res.status(400).json({ success: false, message: 'Full marks must be a non-negative number' });
          return;
        }
        updateFields.fullMarks = fm;
      }
    }

    if (obtainedMarks !== undefined) {
      if (obtainedMarks === null) {
        updateFields.obtainedMarks = null;
      } else {
        const om = Number(obtainedMarks);
        if (isNaN(om) || om < 0) {
          res.status(400).json({ success: false, message: 'Obtained marks must be a non-negative number' });
          return;
        }

        const resolvedFullMarks =
          updateFields.fullMarks !== undefined
            ? (updateFields.fullMarks as number | null)
            : existing.fullMarks !== null && existing.fullMarks !== undefined
            ? Number(existing.fullMarks)
            : null;

        if (resolvedFullMarks !== null && om > resolvedFullMarks) {
          res.status(400).json({ success: false, message: 'Obtained marks cannot exceed full marks' });
          return;
        }
        updateFields.obtainedMarks = om;
      }
    } else if (updateFields.fullMarks !== undefined && updateFields.fullMarks !== null) {
      const existingObtained =
        existing.obtainedMarks !== null && existing.obtainedMarks !== undefined
          ? Number(existing.obtainedMarks)
          : null;
      if (existingObtained !== null && existingObtained > (updateFields.fullMarks as number)) {
        res.status(400).json({ success: false, message: 'Full marks cannot be less than obtained marks' });
        return;
      }
    }

    if (personalNotes !== undefined) {
      updateFields.personalNotes = typeof personalNotes === 'string' ? personalNotes.trim() : '';
    }

    if (isCompleted !== undefined) {
      updateFields.isCompleted = Boolean(isCompleted);
    }

    if (Object.keys(updateFields).length === 0) {
      res.status(400).json({ success: false, message: 'No valid result fields provided' });
      return;
    }

    const updated = await prisma.academicEvent.update({
      where: { id },
      data: updateFields,
      include: {
        course: {
          select: { id: true, courseCode: true, courseName: true, color: true, instructor: true },
        },
        semester: {
          select: { id: true, name: true, year: true, term: true, isActive: true },
        },
      },
    });

    res.status(200).json({
      success: true,
      message: 'Event result updated successfully',
      data: formatAcademicEvent(updated),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update event result';
    res.status(500).json({ success: false, message });
  }
};
