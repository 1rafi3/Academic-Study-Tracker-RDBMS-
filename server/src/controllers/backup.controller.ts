import { Request, Response } from 'express';
import {
  AttendanceStatus,
  ClassStatus,
  DayOfWeek,
  ScheduleType,
  Term,
} from '@prisma/client';
import { prisma } from '../config/db.js';
import { AcademicEventType } from '../types/academic.types.js';
import { toCsv } from '../utils/csvFormatter.js';
import {
  calculateAttendancePercentage,
  classifyAttendanceStatus,
  calculateBunkAllowance,
  calculateRecoveryRequirement,
} from '../utils/analyticsCalculator.js';
import {
  buildUserWhere,
  ensureUserExists,
  formatDateToUTCString,
  isValidUUID,
  normalizeToUTCMidnight,
  toDbEventType,
} from '../utils/queryHelper.js';
import {
  formatAcademicEvent,
  formatClassInstance,
  formatCourse,
  formatSemester,
} from '../utils/serializers.js';

export interface BackupPayload {
  backupVersion: number;
  application: string;
  createdAt: string;
  data: {
    semesters: any[];
    courses: any[];
    classInstances: any[];
    academicEvents: any[];
  };
}

export const exportBackup = async (req: Request, res: Response): Promise<void> => {
  try {
    const userWhere = buildUserWhere(req.userId);
    const [semesters, courses, classInstances, academicEvents] = await Promise.all([
      prisma.semester.findMany({ where: userWhere }),
      prisma.course.findMany({ where: userWhere, include: { schedules: true } }),
      prisma.classInstance.findMany({ where: userWhere }),
      prisma.academicEvent.findMany({ where: userWhere }),
    ]);

    const backupData: BackupPayload = {
      backupVersion: 1,
      application: 'Academic Study Tracker',
      createdAt: new Date().toISOString(),
      data: {
        semesters: semesters.map(formatSemester),
        courses: courses.map(formatCourse),
        classInstances: classInstances.map(formatClassInstance),
        academicEvents: academicEvents.map(formatAcademicEvent),
      },
    };

    res.status(200).json({
      success: true,
      data: backupData,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to export backup';
    res.status(500).json({ success: false, message });
  }
};

export const validateBackup = async (req: Request, res: Response): Promise<void> => {
  try {
    const payload: BackupPayload = req.body;
    const errors: string[] = [];

    if (!payload || typeof payload !== 'object') {
      res.status(400).json({ success: false, message: 'Invalid backup file format' });
      return;
    }

    if (payload.application !== 'Academic Study Tracker') {
      errors.push('Backup file is not from Academic Study Tracker.');
    }

    if (payload.backupVersion !== 1) {
      errors.push(`Unsupported backup version (${payload.backupVersion}). Supported versions: 1.`);
    }

    if (!payload.data || typeof payload.data !== 'object') {
      errors.push('Backup is missing the data payload container.');
    }

    const {
      semesters = [],
      courses = [],
      classInstances = [],
      academicEvents = [],
    } = payload.data || {};

    if (
      !Array.isArray(semesters) ||
      !Array.isArray(courses) ||
      !Array.isArray(classInstances) ||
      !Array.isArray(academicEvents)
    ) {
      errors.push('One or more data collections (semesters, courses, classes, events) are not valid arrays.');
    }

    if (errors.length > 0) {
      res.status(400).json({
        success: false,
        isValid: false,
        errors,
      });
      return;
    }

    const [existingSemesters, existingCourses] = await Promise.all([
      prisma.semester.findMany({ where: buildUserWhere(req.userId) }),
      prisma.course.findMany({ where: buildUserWhere(req.userId) }),
    ]);

    const existingSemesterKeySet = new Set(
      existingSemesters.map((s) => `${s.name}_${s.year}_${s.term}`.toLowerCase())
    );

    let semestersToInsert = 0;
    let semestersToSkip = 0;
    for (const sem of semesters) {
      if (!sem.name || !sem.year || !sem.term) {
        errors.push(`A semester record is missing name, year, or term.`);
        continue;
      }
      const key = `${sem.name}_${sem.year}_${sem.term}`.toLowerCase();
      if (existingSemesterKeySet.has(key)) {
        semestersToSkip++;
      } else {
        semestersToInsert++;
      }
    }

    const existingCourseCodes = new Set(
      existingCourses.map((c) => `${c.courseCode}`.toUpperCase())
    );

    let coursesToInsert = 0;
    let coursesToSkip = 0;
    for (const c of courses) {
      if (!c.courseCode || !c.courseName) {
        errors.push(`A course record is missing courseCode or courseName.`);
        continue;
      }
      if (existingCourseCodes.has(String(c.courseCode).toUpperCase())) {
        coursesToSkip++;
      } else {
        coursesToInsert++;
      }
    }

    res.status(200).json({
      success: true,
      isValid: errors.length === 0,
      errors,
      preview: {
        createdAt: payload.createdAt,
        counts: {
          semesters: { total: semesters.length, toInsert: semestersToInsert, toSkip: semestersToSkip },
          courses: { total: courses.length, toInsert: coursesToInsert, toSkip: coursesToSkip },
          classInstances: { total: classInstances.length },
          academicEvents: { total: academicEvents.length },
        },
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to validate backup';
    res.status(500).json({ success: false, message });
  }
};

export const importBackup = async (req: Request, res: Response): Promise<void> => {
  try {
    const { backup, mode = 'add_missing', targetSemesterId } = req.body;

    if (!backup || !backup.data) {
      res.status(400).json({ success: false, message: 'Invalid backup payload' });
      return;
    }

    const {
      semesters = [],
      courses = [],
      classInstances = [],
      academicEvents = [],
    } = backup.data;

    await ensureUserExists(req.userId, req.user);

    const semesterIdMap = new Map<string, string>();
    const courseIdMap = new Map<string, string>();
    const scheduleIdMap = new Map<string, string>();

    let semestersInserted = 0;
    let semestersSkipped = 0;
    let coursesInserted = 0;
    let coursesSkipped = 0;
    let classesInserted = 0;
    let classesSkipped = 0;
    let eventsInserted = 0;
    let eventsSkipped = 0;

    if (mode === 'replace_semester' && targetSemesterId) {
      if (isValidUUID(String(targetSemesterId))) {
        // Cascade foreign keys automatically remove dependent courses, schedules, classes & events
        await prisma.semester.deleteMany({
          where: buildUserWhere(req.userId, { id: String(targetSemesterId) }),
        });
      }
    }

    // A. Process Semesters
    for (const sem of semesters) {
      const oldId = sem._id ? String(sem._id) : sem.id ? String(sem.id) : null;

      const existing = await prisma.semester.findFirst({
        where: buildUserWhere(req.userId, {
          name: sem.name,
          year: Number(sem.year),
          term: sem.term as Term,
        }),
      });

      if (existing) {
        semestersSkipped++;
        if (oldId) semesterIdMap.set(oldId, existing.id);
      } else {
        const start = sem.startDate ? normalizeToUTCMidnight(sem.startDate) : normalizeToUTCMidnight(new Date());
        const end = sem.endDate ? normalizeToUTCMidnight(sem.endDate) : normalizeToUTCMidnight(new Date());
        const newSem = await prisma.semester.create({
          data: {
            userId: req.userId ?? null,
            name: sem.name,
            year: Number(sem.year),
            term: sem.term as Term,
            startDate: start,
            endDate: end,
            isActive: Boolean(sem.isActive),
            isArchived: Boolean(sem.isArchived),
          },
        });
        semestersInserted++;
        if (oldId) semesterIdMap.set(oldId, newSem.id);
      }
    }

    // B. Process Courses & Schedules
    for (const c of courses) {
      const oldCourseId = c._id ? String(c._id) : c.id ? String(c.id) : null;
      const oldSemesterId =
        typeof c.semesterId === 'object' && c.semesterId
          ? String(c.semesterId._id || c.semesterId.id || '')
          : c.semesterId
          ? String(c.semesterId)
          : '';

      const newSemesterId = oldSemesterId ? semesterIdMap.get(oldSemesterId) : null;
      if (!newSemesterId) {
        coursesSkipped++;
        continue;
      }

      const existingCourse = await prisma.course.findFirst({
        where: buildUserWhere(req.userId, {
          semesterId: newSemesterId,
          courseCode: c.courseCode,
        }),
        include: { schedules: true },
      });

      if (existingCourse) {
        coursesSkipped++;
        if (oldCourseId) courseIdMap.set(oldCourseId, existingCourse.id);

        if (c.schedules && existingCourse.schedules) {
          c.schedules.forEach((oldSched: any, idx: number) => {
            const oldSId = oldSched._id || oldSched.id;
            if (oldSId && existingCourse.schedules[idx]?.id) {
              scheduleIdMap.set(String(oldSId), existingCourse.schedules[idx].id);
            }
          });
        }
      } else {
        const scheduleRows = (c.schedules || []).map((s: any) => ({
          dayOfWeek: s.dayOfWeek as DayOfWeek,
          startTime: s.startTime,
          endTime: s.endTime,
          room: s.room || '',
          type: (s.type || 'Lecture') as ScheduleType,
        }));

        const newCourse = await prisma.course.create({
          data: {
            userId: req.userId ?? null,
            courseCode: c.courseCode,
            courseName: c.courseName,
            credit: c.credit !== undefined ? Number(c.credit) : 3.0,
            instructor: c.instructor || '',
            description: c.description || '',
            color: c.color || '#6366f1',
            semesterId: newSemesterId,
            isArchived: Boolean(c.isArchived),
            schedules: scheduleRows.length > 0 ? { create: scheduleRows } : undefined,
          },
          include: { schedules: true },
        });

        coursesInserted++;
        if (oldCourseId) courseIdMap.set(oldCourseId, newCourse.id);

        (c.schedules || []).forEach((oldSched: any, idx: number) => {
          const oldSId = oldSched._id || oldSched.id;
          if (oldSId && newCourse.schedules[idx]?.id) {
            scheduleIdMap.set(String(oldSId), newCourse.schedules[idx].id);
          }
        });
      }
    }

    // C. Process ClassInstances
    for (const inst of classInstances) {
      const oldCourseId =
        typeof inst.courseId === 'object' && inst.courseId
          ? String(inst.courseId._id || inst.courseId.id || '')
          : inst.courseId
          ? String(inst.courseId)
          : '';
      const oldSemesterId =
        typeof inst.semesterId === 'object' && inst.semesterId
          ? String(inst.semesterId._id || inst.semesterId.id || '')
          : inst.semesterId
          ? String(inst.semesterId)
          : '';
      const oldSchedId = inst.scheduleId ? String(inst.scheduleId) : null;

      const newCourseId = oldCourseId ? courseIdMap.get(oldCourseId) : null;
      const newSemesterId = oldSemesterId ? semesterIdMap.get(oldSemesterId) : null;
      const newSchedId = oldSchedId ? scheduleIdMap.get(oldSchedId) || null : null;

      if (!newCourseId || !newSemesterId) {
        classesSkipped++;
        continue;
      }

      const instDate = inst.date
        ? normalizeToUTCMidnight(inst.date)
        : normalizeToUTCMidnight(inst.dateString);
      const dateStr = inst.dateString || formatDateToUTCString(instDate);

      const existingInstance = await prisma.classInstance.findFirst({
        where: buildUserWhere(req.userId, {
          courseId: newCourseId,
          dateString: dateStr,
          startTime: inst.startTime,
        }),
      });

      if (existingInstance) {
        classesSkipped++;
      } else {
        await prisma.classInstance.create({
          data: {
            userId: req.userId ?? null,
            courseId: newCourseId,
            semesterId: newSemesterId,
            scheduleId: newSchedId,
            date: instDate,
            dateString: dateStr,
            dayOfWeek: inst.dayOfWeek as DayOfWeek,
            startTime: inst.startTime,
            endTime: inst.endTime,
            room: inst.room || '',
            type: (inst.type || 'Lecture') as ScheduleType,
            status: (inst.status || 'scheduled') as ClassStatus,
            cancellationReason: inst.cancellationReason || '',
            holidayName: inst.holidayName || '',
            attendanceStatus: (inst.attendanceStatus || 'unmarked') as AttendanceStatus,
            topic: inst.topic || '',
            notes: inst.notes || '',
            hasHomework: Boolean(inst.hasHomework),
            homeworkDetails: inst.homeworkDetails || '',
          },
        });
        classesInserted++;
      }
    }

    // D. Process AcademicEvents
    for (const ev of academicEvents) {
      const oldSemesterId =
        typeof ev.semesterId === 'object' && ev.semesterId
          ? String(ev.semesterId._id || ev.semesterId.id || '')
          : ev.semesterId
          ? String(ev.semesterId)
          : '';
      const oldCourseId =
        typeof ev.courseId === 'object' && ev.courseId
          ? String(ev.courseId._id || ev.courseId.id || '')
          : ev.courseId
          ? String(ev.courseId)
          : '';

      const newSemesterId = oldSemesterId ? semesterIdMap.get(oldSemesterId) : null;
      const newCourseId = oldCourseId ? courseIdMap.get(oldCourseId) || null : null;

      if (!newSemesterId) {
        eventsSkipped++;
        continue;
      }

      const evDate = ev.date
        ? normalizeToUTCMidnight(ev.date)
        : normalizeToUTCMidnight(ev.dateString);
      const dateStr = ev.dateString || formatDateToUTCString(evDate);

      const existingEvent = await prisma.academicEvent.findFirst({
        where: buildUserWhere(req.userId, {
          semesterId: newSemesterId,
          dateString: dateStr,
          title: ev.title,
        }),
      });

      if (existingEvent) {
        eventsSkipped++;
      } else {
        const evEndDate = ev.endDate
          ? normalizeToUTCMidnight(ev.endDate)
          : ev.endDateString
          ? normalizeToUTCMidnight(ev.endDateString)
          : null;
        const evEndDateStr = evEndDate ? ev.endDateString || formatDateToUTCString(evEndDate) : null;

        await prisma.academicEvent.create({
          data: {
            userId: req.userId ?? null,
            title: ev.title,
            eventType: toDbEventType((ev.eventType || 'Other') as AcademicEventType),
            date: evDate,
            dateString: dateStr,
            endDate: evEndDate,
            endDateString: evEndDateStr,
            semesterId: newSemesterId,
            courseId: newCourseId,
            startTime: ev.startTime || '',
            endTime: ev.endTime || '',
            room: ev.room || '',
            description: ev.description || '',
            obtainedMarks: ev.obtainedMarks !== undefined && ev.obtainedMarks !== null ? Number(ev.obtainedMarks) : null,
            fullMarks: ev.fullMarks !== undefined && ev.fullMarks !== null ? Number(ev.fullMarks) : null,
            personalNotes: ev.personalNotes || '',
            isCompleted: Boolean(ev.isCompleted),
          },
        });
        eventsInserted++;
      }
    }

    res.status(200).json({
      success: true,
      message: 'Backup imported successfully',
      data: {
        semesters: { inserted: semestersInserted, skipped: semestersSkipped },
        courses: { inserted: coursesInserted, skipped: coursesSkipped },
        classInstances: { inserted: classesInserted, skipped: classesSkipped },
        academicEvents: { inserted: eventsInserted, skipped: eventsSkipped },
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to import backup';
    res.status(500).json({ success: false, message });
  }
};

export const exportAttendanceCsv = async (req: Request, res: Response): Promise<void> => {
  try {
    const { semesterId, courseId } = req.query;
    const baseWhere: Record<string, unknown> = {};

    if (semesterId && isValidUUID(String(semesterId))) {
      baseWhere.semesterId = String(semesterId);
    }
    if (courseId && isValidUUID(String(courseId))) {
      baseWhere.courseId = String(courseId);
    }

    const classes = await prisma.classInstance.findMany({
      where: buildUserWhere(req.userId, baseWhere),
      include: {
        course: { select: { courseCode: true, courseName: true } },
        semester: { select: { name: true, year: true, term: true } },
      },
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    });

    const headers = [
      'Date',
      'Day',
      'Start Time',
      'End Time',
      'Course Code',
      'Course Name',
      'Class Status',
      'Attendance Status',
      'Topic',
      'Notes',
      'Has Homework',
      'Homework Details',
    ];

    const rows = classes.map((cls) => [
      cls.dateString,
      cls.dayOfWeek,
      cls.startTime,
      cls.endTime,
      cls.course?.courseCode || 'N/A',
      cls.course?.courseName || 'N/A',
      cls.status || 'scheduled',
      cls.attendanceStatus || 'unmarked',
      cls.topic || '',
      cls.notes || '',
      cls.hasHomework ? 'Yes' : 'No',
      cls.homeworkDetails || '',
    ]);

    const csvContent = toCsv(headers, rows);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="attendance_export.csv"');
    res.status(200).send(csvContent);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to export attendance CSV';
    res.status(500).json({ success: false, message });
  }
};

export const exportCoursesCsv = async (req: Request, res: Response): Promise<void> => {
  try {
    const { semesterId } = req.query;
    const baseWhere: Record<string, unknown> = {};

    if (semesterId && isValidUUID(String(semesterId))) {
      baseWhere.semesterId = String(semesterId);
    }

    const courses = await prisma.course.findMany({
      where: buildUserWhere(req.userId, baseWhere),
      include: {
        semester: { select: { name: true, year: true, term: true } },
        schedules: { orderBy: { startTime: 'asc' } },
      },
      orderBy: { courseCode: 'asc' },
    });

    const headers = [
      'Semester',
      'Course Code',
      'Course Name',
      'Credit',
      'Instructor',
      'Color',
      'Weekly Schedules',
    ];

    const rows = courses.map((c) => {
      const schedSummary = (c.schedules || [])
        .map((s) => `${s.dayOfWeek} ${s.startTime}-${s.endTime}`)
        .join('; ');
      return [
        c.semester?.name || 'N/A',
        c.courseCode,
        c.courseName,
        Number(c.credit),
        c.instructor || '',
        c.color || '#6366f1',
        schedSummary,
      ];
    });

    const csvContent = toCsv(headers, rows);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="courses_export.csv"');
    res.status(200).send(csvContent);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to export courses CSV';
    res.status(500).json({ success: false, message });
  }
};

export const exportEventsCsv = async (req: Request, res: Response): Promise<void> => {
  try {
    const { semesterId } = req.query;
    const baseWhere: Record<string, unknown> = {};

    if (semesterId && isValidUUID(String(semesterId))) {
      baseWhere.semesterId = String(semesterId);
    }

    const events = await prisma.academicEvent.findMany({
      where: buildUserWhere(req.userId, baseWhere),
      include: {
        course: { select: { id: true, courseCode: true, courseName: true } },
        semester: { select: { id: true, name: true, year: true, term: true } },
      },
      orderBy: [{ date: 'asc' }, { startTime: 'asc' }],
    });

    const formattedEvents = events.map(formatAcademicEvent);

    const headers = [
      'Date',
      'Event Type',
      'Title',
      'Semester',
      'Course Code',
      'Course Name',
      'Start Time',
      'End Time',
      'Room',
      'Description',
    ];

    const rows = formattedEvents.map((ev, idx) => {
      const raw = events[idx];
      return [
        ev.dateString,
        ev.eventType,
        ev.title,
        raw.semester?.name || 'N/A',
        raw.course?.courseCode || 'General',
        raw.course?.courseName || 'All Academic',
        ev.startTime || '',
        ev.endTime || '',
        ev.room || '',
        ev.description || '',
      ];
    });

    const csvContent = toCsv(headers, rows);

    res.setHeader('Content-Type', 'text/csv');
    res.setHeader('Content-Disposition', 'attachment; filename="academic_events_export.csv"');
    res.status(200).send(csvContent);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to export academic events CSV';
    res.status(500).json({ success: false, message });
  }
};

export const getSemesterSummary = async (req: Request, res: Response): Promise<void> => {
  try {
    const semesterId = req.params.semesterId as string;
    const target = req.query.target ? parseFloat(String(req.query.target)) : 75;

    if (!isValidUUID(semesterId)) {
      res.status(400).json({ success: false, message: 'Invalid semester ID format' });
      return;
    }

    const semester = await prisma.semester.findFirst({
      where: buildUserWhere(req.userId, { id: semesterId }),
    });

    if (!semester) {
      res.status(404).json({ success: false, message: 'Semester not found' });
      return;
    }

    const [courses, classInstances, events] = await Promise.all([
      prisma.course.findMany({
        where: buildUserWhere(req.userId, { semesterId, isArchived: false }),
        include: { schedules: true },
      }),
      prisma.classInstance.findMany({
        where: buildUserWhere(req.userId, { semesterId }),
      }),
      prisma.academicEvent.findMany({
        where: buildUserWhere(req.userId, { semesterId }),
        include: {
          course: { select: { id: true, courseCode: true, courseName: true } },
        },
        orderBy: { date: 'asc' },
      }),
    ]);

    const courseStatsMap = new Map<string, any>();
    for (const c of courses) {
      courseStatsMap.set(c.id, {
        courseId: c.id,
        courseCode: c.courseCode,
        courseName: c.courseName,
        credit: Number(c.credit),
        instructor: c.instructor || '',
        color: c.color || '#6366f1',
        total: 0,
        attended: 0,
        missed: 0,
        cancelled: 0,
        holiday: 0,
        unmarked: 0,
        decided: 0,
        percentage: 0,
        topicsCovered: [] as string[],
        lecturesWithNotes: 0,
        homeworkAssigned: 0,
      });
    }

    for (const inst of classInstances) {
      const stat = courseStatsMap.get(inst.courseId);
      if (!stat) continue;

      stat.total++;
      if (inst.status === 'cancelled') stat.cancelled++;
      else if (inst.status === 'holiday') stat.holiday++;
      else {
        if (inst.attendanceStatus === 'attended') stat.attended++;
        else if (inst.attendanceStatus === 'missed') stat.missed++;
        else stat.unmarked++;
      }

      if (inst.topic && inst.topic.trim()) {
        stat.topicsCovered.push(inst.topic.trim());
      }
      if (inst.notes && inst.notes.trim()) {
        stat.lecturesWithNotes++;
      }
      if (inst.hasHomework) {
        stat.homeworkAssigned++;
      }
    }

    let overallAttended = 0;
    let overallMissed = 0;
    let overallTotal = 0;
    let totalLecturesWithNotes = 0;
    let totalHomework = 0;

    const courseSummaries = Array.from(courseStatsMap.values()).map((stat) => {
      stat.decided = stat.attended + stat.missed;
      stat.percentage = calculateAttendancePercentage(stat.attended, stat.missed);
      stat.status = classifyAttendanceStatus(stat.percentage, target, stat.decided > 0);
      stat.canBunk = calculateBunkAllowance(stat.attended, stat.missed, target);
      stat.needToAttend = calculateRecoveryRequirement(stat.attended, stat.missed, target);

      overallAttended += stat.attended;
      overallMissed += stat.missed;
      overallTotal += stat.total;
      totalLecturesWithNotes += stat.lecturesWithNotes;
      totalHomework += stat.homeworkAssigned;

      return stat;
    });

    const overallDecided = overallAttended + overallMissed;
    const overallPercentage = calculateAttendancePercentage(overallAttended, overallMissed);

    res.status(200).json({
      success: true,
      data: {
        semester: formatSemester(semester),
        targetPercentage: target,
        overall: {
          totalClasses: overallTotal,
          attended: overallAttended,
          missed: overallMissed,
          decided: overallDecided,
          percentage: overallPercentage,
          status: classifyAttendanceStatus(overallPercentage, target, overallDecided > 0),
          canBunk: calculateBunkAllowance(overallAttended, overallMissed, target),
          needToAttend: calculateRecoveryRequirement(overallAttended, overallMissed, target),
          lecturesWithNotes: totalLecturesWithNotes,
          homeworkCount: totalHomework,
        },
        courses: courseSummaries.sort((a, b) => a.courseCode.localeCompare(b.courseCode)),
        events: events.map(formatAcademicEvent),
      },
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to generate semester summary';
    res.status(500).json({ success: false, message });
  }
};
