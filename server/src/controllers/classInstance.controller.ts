import { Request, Response } from 'express';
import {
  AttendanceStatus,
  ClassStatus,
  DayOfWeek,
  ScheduleType,
} from '@prisma/client';
import { prisma } from '../config/db.js';
import {
  DAYS_OF_WEEK,
  ATTENDANCE_STATUSES,
  CLASS_STATUSES,
  CourseAttendanceStats,
  OverallAttendanceStats,
} from '../types/academic.types.js';
import { getBangladeshHoliday } from '../utils/bangladeshHolidays.js';
import {
  buildUserWhere,
  ensureUserExists,
  formatDateToUTCString,
  isValidUUID,
  normalizeToUTCMidnight,
} from '../utils/queryHelper.js';
import { formatClassInstance } from '../utils/serializers.js';

export { formatDateToUTCString, normalizeToUTCMidnight };

export const generateClassInstances = async (req: Request, res: Response): Promise<void> => {
  try {
    const { semesterId, courseId } = req.body;

    if (!semesterId) {
      res.status(400).json({
        success: false,
        message: 'semesterId is required to generate class instances',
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

    const semester = await prisma.semester.findFirst({
      where: buildUserWhere(req.userId, { id: semesterId }),
    });

    if (!semester) {
      res.status(404).json({
        success: false,
        message: 'Semester not found or does not belong to you',
      });
      return;
    }

    const courseWhere: Record<string, unknown> = {
      semesterId,
      isArchived: false,
    };

    if (courseId) {
      if (!isValidUUID(courseId)) {
        res.status(400).json({
          success: false,
          message: 'Invalid course ID format',
        });
        return;
      }
      courseWhere.id = courseId;
    }

    const courses = await prisma.course.findMany({
      where: buildUserWhere(req.userId, courseWhere),
      include: { schedules: true },
    });

    if (courses.length === 0) {
      res.status(200).json({
        success: true,
        message: 'No courses with schedules found for this semester',
        data: {
          totalGenerated: 0,
          created: 0,
          skipped: 0,
          semesterId,
        },
      });
      return;
    }

    await ensureUserExists(req.userId, req.user);

    const start = normalizeToUTCMidnight(semester.startDate);
    const end = normalizeToUTCMidnight(semester.endDate);

    const candidateRows: Array<{
      userId: string | null;
      courseId: string;
      semesterId: string;
      scheduleId: string;
      date: Date;
      dateString: string;
      dayOfWeek: DayOfWeek;
      startTime: string;
      endTime: string;
      room: string;
      type: ScheduleType;
      status: ClassStatus;
      cancellationReason: string;
      holidayName: string;
      attendanceStatus: AttendanceStatus;
      topic: string;
      notes: string;
      hasHomework: boolean;
      homeworkDetails: string;
    }> = [];

    const current = new Date(start);
    while (current.getTime() <= end.getTime()) {
      const dayIndex = current.getUTCDay();
      const dayOfWeek = DAYS_OF_WEEK[dayIndex] as DayOfWeek;
      const dateString = formatDateToUTCString(current);
      const instanceDate = new Date(current);

      const holiday = getBangladeshHoliday(dateString);
      const initialStatus: ClassStatus = holiday ? 'holiday' : 'scheduled';
      const holidayName = holiday ? holiday.name : '';

      for (const course of courses) {
        if (!course.schedules || course.schedules.length === 0) continue;

        for (const schedule of course.schedules) {
          if (schedule.dayOfWeek === dayOfWeek) {
            candidateRows.push({
              userId: req.userId ?? null,
              courseId: course.id,
              semesterId: semester.id,
              scheduleId: schedule.id,
              date: instanceDate,
              dateString,
              dayOfWeek,
              startTime: schedule.startTime,
              endTime: schedule.endTime,
              room: schedule.room || '',
              type: schedule.type || 'Lecture',
              status: initialStatus,
              cancellationReason: '',
              holidayName,
              attendanceStatus: 'unmarked',
              topic: '',
              notes: '',
              hasHomework: false,
              homeworkDetails: '',
            });
          }
        }
      }

      current.setUTCDate(current.getUTCDate() + 1);
    }

    let createdCount = 0;
    if (candidateRows.length > 0) {
      const result = await prisma.classInstance.createMany({
        data: candidateRows,
        skipDuplicates: true,
      });
      createdCount = result.count;
    }

    const candidateCount = candidateRows.length;
    const skippedCount = candidateCount - createdCount;

    res.status(200).json({
      success: true,
      message: `Generated class instances. ${createdCount} created, ${skippedCount} already existed.`,
      data: {
        totalCandidates: candidateCount,
        created: createdCount,
        skipped: skippedCount,
        semesterId,
        semesterName: semester.name,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to generate class instances';
    res.status(500).json({ success: false, message });
  }
};

export const syncScheduleInstances = async (req: Request, res: Response): Promise<void> => {
  try {
    const { semesterId, courseId, effectiveDate } = req.body;

    if (!semesterId) {
      res.status(400).json({ success: false, message: 'semesterId is required' });
      return;
    }

    if (!isValidUUID(semesterId)) {
      res.status(400).json({ success: false, message: 'Invalid semester ID format' });
      return;
    }

    const semester = await prisma.semester.findFirst({
      where: buildUserWhere(req.userId, { id: semesterId }),
    });

    if (!semester) {
      res.status(404).json({
        success: false,
        message: 'Semester not found or does not belong to you',
      });
      return;
    }

    let effectiveUTC: Date;
    if (
      effectiveDate &&
      typeof effectiveDate === 'string' &&
      /^\d{4}-\d{2}-\d{2}$/.test(effectiveDate)
    ) {
      const [y, m, d] = effectiveDate.split('-').map(Number);
      effectiveUTC = new Date(Date.UTC(y, m - 1, d, 0, 0, 0, 0));
    } else {
      const now = new Date();
      effectiveUTC = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0, 0)
      );
    }

    const semStart = normalizeToUTCMidnight(semester.startDate);
    const semEnd = normalizeToUTCMidnight(semester.endDate);
    const syncStart = effectiveUTC.getTime() < semStart.getTime() ? semStart : effectiveUTC;

    const courseWhere: Record<string, unknown> = {
      semesterId,
      isArchived: false,
    };

    if (courseId) {
      if (!isValidUUID(courseId)) {
        res.status(400).json({ success: false, message: 'Invalid course ID format' });
        return;
      }
      courseWhere.id = courseId;
    }

    const courses = await prisma.course.findMany({
      where: buildUserWhere(req.userId, courseWhere),
      include: { schedules: true },
    });

    if (courses.length === 0) {
      res.status(200).json({
        success: true,
        message: 'No courses found to sync',
        data: { preservedCount: 0, removedObsoleteCount: 0, createdCount: 0 },
      });
      return;
    }

    await ensureUserExists(req.userId, req.user);

    const courseScheduleMap = new Map<string, Set<string>>();
    for (const course of courses) {
      const activeSlots = new Set<string>();
      for (const s of course.schedules) {
        activeSlots.add(`${s.dayOfWeek}_${s.startTime}`);
      }
      courseScheduleMap.set(course.id, activeSlots);
    }

    const { preservedCount, removedObsoleteCount, createdCount } = await prisma.$transaction(
      async (tx) => {
        // 1. DATA PRESERVATION COUNT
        const preserved = await tx.classInstance.count({
          where: {
            AND: [
              buildUserWhere(req.userId, {
                semesterId: semester.id,
                ...(courseId ? { courseId: String(courseId) } : {}),
              }),
              {
                OR: [
                  { date: { lt: syncStart } },
                  { attendanceStatus: { not: 'unmarked' } },
                  {
                    AND: [{ NOT: { notes: null } }, { NOT: { notes: '' } }],
                  },
                  { NOT: { topic: '' } },
                  { hasHomework: true },
                ],
              },
            ],
          },
        });

        // 2. PRUNE ONLY OBSOLETE FUTURE UNMARKED PLACEHOLDERS
        const candidatePlaceholders = await tx.classInstance.findMany({
          where: {
            AND: [
              buildUserWhere(req.userId, {
                semesterId: semester.id,
                ...(courseId ? { courseId: String(courseId) } : {}),
                date: { gte: syncStart },
                attendanceStatus: 'unmarked',
                topic: '',
                hasHomework: false,
              }),
              {
                OR: [{ notes: null }, { notes: '' }],
              },
            ],
          },
        });

        const idsToDelete: string[] = [];
        for (const inst of candidatePlaceholders) {
          const activeSlots = courseScheduleMap.get(inst.courseId);
          const slotKey = `${inst.dayOfWeek}_${inst.startTime}`;
          if (!activeSlots || !activeSlots.has(slotKey)) {
            idsToDelete.push(inst.id);
          }
        }

        let removed = 0;
        if (idsToDelete.length > 0) {
          const delResult = await tx.classInstance.deleteMany({
            where: { id: { in: idsToDelete } },
          });
          removed = delResult.count;
        }

        // 3. GENERATE NEW FUTURE SLOTS FROM syncStart TO semEnd
        const rowsToCreate: Array<{
          userId: string | null;
          courseId: string;
          semesterId: string;
          scheduleId: string;
          date: Date;
          dateString: string;
          dayOfWeek: DayOfWeek;
          startTime: string;
          endTime: string;
          room: string;
          type: ScheduleType;
          status: ClassStatus;
          cancellationReason: string;
          holidayName: string;
          attendanceStatus: AttendanceStatus;
          topic: string;
          notes: string;
          hasHomework: boolean;
          homeworkDetails: string;
        }> = [];

        const current = new Date(syncStart);
        while (current.getTime() <= semEnd.getTime()) {
          const dayIndex = current.getUTCDay();
          const dayOfWeek = DAYS_OF_WEEK[dayIndex] as DayOfWeek;
          const dateString = formatDateToUTCString(current);
          const instanceDate = new Date(current);

          const holiday = getBangladeshHoliday(dateString);
          const initialStatus: ClassStatus = holiday ? 'holiday' : 'scheduled';
          const holidayName = holiday ? holiday.name : '';

          for (const course of courses) {
            for (const schedule of course.schedules) {
              if (schedule.dayOfWeek === dayOfWeek) {
                rowsToCreate.push({
                  userId: req.userId ?? null,
                  courseId: course.id,
                  semesterId: semester.id,
                  scheduleId: schedule.id,
                  date: instanceDate,
                  dateString,
                  dayOfWeek,
                  startTime: schedule.startTime,
                  endTime: schedule.endTime,
                  room: schedule.room || '',
                  type: schedule.type || 'Lecture',
                  status: initialStatus,
                  cancellationReason: '',
                  holidayName,
                  attendanceStatus: 'unmarked',
                  topic: '',
                  notes: '',
                  hasHomework: false,
                  homeworkDetails: '',
                });
              }
            }
          }

          current.setUTCDate(current.getUTCDate() + 1);
        }

        let created = 0;
        if (rowsToCreate.length > 0) {
          const insertRes = await tx.classInstance.createMany({
            data: rowsToCreate,
            skipDuplicates: true,
          });
          created = insertRes.count;
        }

        return {
          preservedCount: preserved,
          removedObsoleteCount: removed,
          createdCount: created,
        };
      },
      { timeout: 15000 }
    );

    res.status(200).json({
      success: true,
      message: `Routine synced from ${formatDateToUTCString(syncStart)}. ${createdCount} new classes scheduled, ${removedObsoleteCount} obsolete placeholders removed, ${preservedCount} past/active classes preserved.`,
      data: {
        effectiveDate: formatDateToUTCString(syncStart),
        preservedCount,
        removedObsoleteCount,
        createdCount,
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to sync routine schedule';
    res.status(500).json({ success: false, message });
  }
};

export const getClassInstances = async (req: Request, res: Response): Promise<void> => {
  try {
    const { semesterId, courseId, date, startDate, endDate, status, limit } = req.query;
    const baseWhere: Record<string, unknown> = {};

    if (semesterId) {
      if (!isValidUUID(String(semesterId))) {
        res.status(400).json({ success: false, message: 'Invalid semester ID format' });
        return;
      }
      baseWhere.semesterId = String(semesterId);
    }

    if (courseId) {
      if (!isValidUUID(String(courseId))) {
        res.status(400).json({ success: false, message: 'Invalid course ID format' });
        return;
      }
      baseWhere.courseId = String(courseId);
    }

    if (status) {
      const statusStr = String(status);
      if ((CLASS_STATUSES as string[]).includes(statusStr)) {
        baseWhere.status = statusStr as ClassStatus;
      } else if ((ATTENDANCE_STATUSES as string[]).includes(statusStr)) {
        baseWhere.attendanceStatus = statusStr as AttendanceStatus;
      } else {
        res.status(400).json({
          success: false,
          message: `Invalid status. Allowed attendance statuses: ${ATTENDANCE_STATUSES.join(', ')}. Allowed class statuses: ${CLASS_STATUSES.join(', ')}`,
        });
        return;
      }
    }

    if (date) {
      baseWhere.date = normalizeToUTCMidnight(String(date));
    } else if (startDate || endDate) {
      const dateRange: Record<string, Date> = {};
      if (startDate) dateRange.gte = normalizeToUTCMidnight(String(startDate));
      if (endDate) dateRange.lte = normalizeToUTCMidnight(String(endDate));
      baseWhere.date = dateRange;
    }

    let take: number | undefined;
    if (limit) {
      const parsedLimit = parseInt(String(limit), 10);
      if (!isNaN(parsedLimit) && parsedLimit > 0) {
        take = parsedLimit;
      }
    }

    const instances = await prisma.classInstance.findMany({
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
      ...(take !== undefined ? { take } : {}),
    });

    const formatted = instances.map(formatClassInstance);

    res.status(200).json({
      success: true,
      count: formatted.length,
      data: formatted,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch class instances';
    res.status(500).json({ success: false, message });
  }
};

export const getClassInstanceById = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;

    if (!isValidUUID(id)) {
      res.status(400).json({ success: false, message: 'Invalid class instance ID format' });
      return;
    }

    const instance = await prisma.classInstance.findFirst({
      where: buildUserWhere(req.userId, { id }),
      include: {
        course: {
          select: {
            id: true,
            courseCode: true,
            courseName: true,
            color: true,
            instructor: true,
            credit: true,
          },
        },
        semester: {
          select: { id: true, name: true, year: true, term: true, isActive: true },
        },
      },
    });

    if (!instance) {
      res.status(404).json({ success: false, message: 'Class instance not found' });
      return;
    }

    res.status(200).json({
      success: true,
      data: formatClassInstance(instance),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to fetch class instance';
    res.status(500).json({ success: false, message });
  }
};

export const updateAttendance = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const { status } = req.body;

    if (!isValidUUID(id)) {
      res.status(400).json({ success: false, message: 'Invalid class instance ID format' });
      return;
    }

    if (!status || !ATTENDANCE_STATUSES.includes(status as AttendanceStatus)) {
      res.status(400).json({
        success: false,
        message: `Invalid attendance status. Allowed values: ${ATTENDANCE_STATUSES.join(', ')}`,
      });
      return;
    }

    const existing = await prisma.classInstance.findFirst({
      where: buildUserWhere(req.userId, { id }),
    });

    if (!existing) {
      res.status(404).json({ success: false, message: 'Class instance not found' });
      return;
    }

    const updated = await prisma.classInstance.update({
      where: { id },
      data: { attendanceStatus: status as AttendanceStatus },
      include: {
        course: {
          select: { id: true, courseCode: true, courseName: true, color: true, instructor: true },
        },
      },
    });

    res.status(200).json({
      success: true,
      message: `Attendance updated to ${status}`,
      data: formatClassInstance(updated),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update attendance';
    res.status(500).json({ success: false, message });
  }
};

export const getAttendanceStats = async (req: Request, res: Response): Promise<void> => {
  try {
    const { semesterId, courseId } = req.query;

    if (!semesterId && !courseId) {
      res.status(400).json({
        success: false,
        message: 'Either semesterId or courseId is required to calculate statistics',
      });
      return;
    }

    const baseWhere: Record<string, unknown> = {};
    if (semesterId) {
      if (!isValidUUID(String(semesterId))) {
        res.status(400).json({ success: false, message: 'Invalid semester ID format' });
        return;
      }
      baseWhere.semesterId = String(semesterId);
    }

    if (courseId) {
      if (!isValidUUID(String(courseId))) {
        res.status(400).json({ success: false, message: 'Invalid course ID format' });
        return;
      }
      baseWhere.courseId = String(courseId);
    }

    const grouped = await prisma.classInstance.groupBy({
      by: ['courseId', 'attendanceStatus', 'status'],
      where: buildUserWhere(req.userId, baseWhere),
      _count: { _all: true },
    });

    const matchedCourseIds = Array.from(new Set(grouped.map((g) => g.courseId)));

    const courses =
      matchedCourseIds.length > 0
        ? await prisma.course.findMany({
            where: buildUserWhere(req.userId, { id: { in: matchedCourseIds } }),
          })
        : [];

    const courseMap = new Map(courses.map((c) => [c.id, c]));
    const courseStatsMap = new Map<string, CourseAttendanceStats>();

    for (const item of grouped) {
      const cId = item.courseId;
      const attStatus = item.attendanceStatus;
      const clsStatus = item.status || 'scheduled';
      const count = item._count._all;

      if (!courseStatsMap.has(cId)) {
        const c = courseMap.get(cId);
        courseStatsMap.set(cId, {
          courseId: cId,
          courseCode: c?.courseCode || 'Unknown',
          courseName: c?.courseName || 'Unknown Course',
          color: c?.color || '#6366f1',
          total: 0,
          attended: 0,
          missed: 0,
          unmarked: 0,
          decided: 0,
          percentage: 0,
        });
      }

      const stat = courseStatsMap.get(cId)!;
      stat.total += count;

      if (clsStatus === 'scheduled') {
        if (attStatus === 'attended') stat.attended += count;
        if (attStatus === 'missed') stat.missed += count;
        if (attStatus === 'unmarked') stat.unmarked += count;
      }
    }

    const courseStatsList: CourseAttendanceStats[] = [];
    let overallTotal = 0;
    let overallAttended = 0;
    let overallMissed = 0;
    let overallUnmarked = 0;

    for (const stat of courseStatsMap.values()) {
      stat.decided = stat.attended + stat.missed;
      stat.percentage =
        stat.decided === 0
          ? 0
          : Math.round((stat.attended / stat.decided) * 10000) / 100;

      overallTotal += stat.total;
      overallAttended += stat.attended;
      overallMissed += stat.missed;
      overallUnmarked += stat.unmarked;
      courseStatsList.push(stat);
    }

    const overallDecided = overallAttended + overallMissed;
    const overallPercentage =
      overallDecided === 0
        ? 0
        : Math.round((overallAttended / overallDecided) * 10000) / 100;

    const statsResponse: OverallAttendanceStats = {
      total: overallTotal,
      attended: overallAttended,
      missed: overallMissed,
      unmarked: overallUnmarked,
      decided: overallDecided,
      percentage: overallPercentage,
      courses: courseStatsList.sort((a, b) => a.courseCode.localeCompare(b.courseCode)),
    };

    res.status(200).json({
      success: true,
      data: statsResponse,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to calculate attendance statistics';
    res.status(500).json({ success: false, message });
  }
};

export const deleteClassInstance = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;

    if (!isValidUUID(id)) {
      res.status(400).json({ success: false, message: 'Invalid class instance ID format' });
      return;
    }

    const existing = await prisma.classInstance.findFirst({
      where: buildUserWhere(req.userId, { id }),
    });

    if (!existing) {
      res.status(404).json({ success: false, message: 'Class instance not found' });
      return;
    }

    const deleted = await prisma.classInstance.delete({
      where: { id },
    });

    res.status(200).json({
      success: true,
      message: 'Class instance deleted successfully',
      data: formatClassInstance(deleted),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete class instance';
    res.status(500).json({ success: false, message });
  }
};

export const updateClassNotes = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const { topic, notes, hasHomework, homeworkDetails } = req.body;

    if (!isValidUUID(id)) {
      res.status(400).json({ success: false, message: 'Invalid class instance ID format' });
      return;
    }

    const existing = await prisma.classInstance.findFirst({
      where: buildUserWhere(req.userId, { id }),
    });

    if (!existing) {
      res.status(404).json({ success: false, message: 'Class instance not found' });
      return;
    }

    const updateFields: Record<string, unknown> = {};
    if (topic !== undefined) updateFields.topic = typeof topic === 'string' ? topic.trim() : '';
    if (notes !== undefined) updateFields.notes = typeof notes === 'string' ? notes : '';
    if (hasHomework !== undefined) updateFields.hasHomework = Boolean(hasHomework);
    if (homeworkDetails !== undefined) {
      updateFields.homeworkDetails =
        typeof homeworkDetails === 'string' ? homeworkDetails.trim() : '';
    }

    const updated = await prisma.classInstance.update({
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
      message: 'Class notes updated successfully',
      data: formatClassInstance(updated),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update class notes';
    res.status(500).json({ success: false, message });
  }
};

export const updateClassStatus = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    const { status, cancellationReason, holidayName } = req.body;

    if (!isValidUUID(id)) {
      res.status(400).json({ success: false, message: 'Invalid class instance ID format' });
      return;
    }

    if (!status || !CLASS_STATUSES.includes(status as ClassStatus)) {
      res.status(400).json({
        success: false,
        message: `Invalid class status. Allowed: ${CLASS_STATUSES.join(', ')}`,
      });
      return;
    }

    const existing = await prisma.classInstance.findFirst({
      where: buildUserWhere(req.userId, { id }),
    });

    if (!existing) {
      res.status(404).json({ success: false, message: 'Class instance not found' });
      return;
    }

    const updateFields: Record<string, unknown> = {
      status: status as ClassStatus,
    };

    if (cancellationReason !== undefined) {
      updateFields.cancellationReason =
        typeof cancellationReason === 'string' ? cancellationReason.trim() : '';
    } else if (status === 'scheduled') {
      updateFields.cancellationReason = '';
    }

    if (holidayName !== undefined) {
      updateFields.holidayName = typeof holidayName === 'string' ? holidayName.trim() : '';
    }

    const updated = await prisma.classInstance.update({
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
      message: `Class status updated to ${status}`,
      data: formatClassInstance(updated),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update class status';
    res.status(500).json({ success: false, message });
  }
};
