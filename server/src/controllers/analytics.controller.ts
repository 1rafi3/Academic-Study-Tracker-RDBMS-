import { Request, Response } from 'express';
import { prisma } from '../config/db.js';
import {
  AttendanceAnalyticsResponse,
  CourseAnalyticsData,
  OverallAnalyticsSummary,
} from '../types/academic.types.js';
import {
  calculateAttendancePercentage,
  classifyAttendanceStatus,
  calculateBunkAllowance,
  calculateRecoveryRequirement,
} from '../utils/analyticsCalculator.js';
import { buildUserWhere, isValidUUID } from '../utils/queryHelper.js';

export const getAttendanceAnalytics = async (req: Request, res: Response): Promise<void> => {
  try {
    const { semesterId, courseId, target } = req.query;

    let targetPercentage = 75;
    if (target !== undefined) {
      const parsed = parseFloat(String(target));
      if (!isNaN(parsed) && parsed >= 1 && parsed <= 100) {
        targetPercentage = Math.round(parsed * 100) / 100;
      }
    }

    const baseWhere: Record<string, unknown> = {};
    let targetSemesterId: string | null = null;

    if (semesterId) {
      if (!isValidUUID(String(semesterId))) {
        res.status(400).json({ success: false, message: 'Invalid semester ID format' });
        return;
      }
      targetSemesterId = String(semesterId);
      baseWhere.semesterId = targetSemesterId;
    } else if (!courseId) {
      const activeSem = await prisma.semester.findFirst({
        where: buildUserWhere(req.userId, { isActive: true }),
      });
      if (activeSem) {
        targetSemesterId = activeSem.id;
        baseWhere.semesterId = activeSem.id;
      }
    }

    if (courseId) {
      if (!isValidUUID(String(courseId))) {
        res.status(400).json({ success: false, message: 'Invalid course ID format' });
        return;
      }
      baseWhere.courseId = String(courseId);
    }

    const scopedWhere = buildUserWhere(req.userId, baseWhere);

    // 1. SQL GROUP BY on class_instances
    const grouped = await prisma.classInstance.groupBy({
      by: ['courseId', 'attendanceStatus', 'status'],
      where: scopedWhere,
      _count: { _all: true },
    });

    // 2. Fetch courses for metadata
    let courseIdsToQuery: string[] = [];
    if (courseId) {
      courseIdsToQuery = [String(courseId)];
    } else if (targetSemesterId) {
      const semCourses = await prisma.course.findMany({
        where: buildUserWhere(req.userId, { semesterId: targetSemesterId, isArchived: false }),
        select: { id: true },
      });
      courseIdsToQuery = semCourses.map((c) => c.id);
    } else {
      courseIdsToQuery = Array.from(new Set(grouped.map((g) => g.courseId)));
    }

    const courses =
      courseIdsToQuery.length > 0
        ? await prisma.course.findMany({
            where: buildUserWhere(req.userId, { id: { in: courseIdsToQuery } }),
          })
        : [];
    const courseMap = new Map(courses.map((c) => [c.id, c]));

    // 3. Future scheduled unmarked classes count
    const today = new Date();
    const todayUTC = new Date(
      Date.UTC(today.getFullYear(), today.getMonth(), today.getDate(), 0, 0, 0, 0)
    );

    const futureGrouped = await prisma.classInstance.groupBy({
      by: ['courseId'],
      where: {
        ...scopedWhere,
        date: { gte: todayUTC },
        status: 'scheduled',
        attendanceStatus: 'unmarked',
      },
      _count: { _all: true },
    });

    const futureClassesMap = new Map<string, number>();
    for (const item of futureGrouped) {
      futureClassesMap.set(item.courseId, item._count._all);
    }

    // 4. Build per-course analytics
    const courseDataMap = new Map<string, CourseAnalyticsData>();

    for (const course of courses) {
      courseDataMap.set(course.id, {
        courseId: course.id,
        courseCode: course.courseCode,
        courseName: course.courseName,
        color: course.color || '#6366f1',
        total: 0,
        attended: 0,
        missed: 0,
        unmarked: 0,
        cancelled: 0,
        holiday: 0,
        decided: 0,
        percentage: 0,
        targetPercentage,
        differenceFromTarget: 0,
        status: 'NO_DATA',
        canBunk: 0,
        needToAttend: 0,
        futureScheduledCount: futureClassesMap.get(course.id) || 0,
      });
    }

    for (const item of grouped) {
      const cId = item.courseId;
      const attendanceStatus = item.attendanceStatus;
      const classStatus = item.status || 'scheduled';
      const count = item._count._all;

      if (!courseDataMap.has(cId)) {
        const c = courseMap.get(cId);
        courseDataMap.set(cId, {
          courseId: cId,
          courseCode: c?.courseCode || 'Unknown',
          courseName: c?.courseName || 'Unknown Course',
          color: c?.color || '#6366f1',
          total: 0,
          attended: 0,
          missed: 0,
          unmarked: 0,
          cancelled: 0,
          holiday: 0,
          decided: 0,
          percentage: 0,
          targetPercentage,
          differenceFromTarget: 0,
          status: 'NO_DATA',
          canBunk: 0,
          needToAttend: 0,
          futureScheduledCount: futureClassesMap.get(cId) || 0,
        });
      }

      const data = courseDataMap.get(cId)!;
      data.total += count;

      if (classStatus === 'cancelled') {
        data.cancelled += count;
      } else if (classStatus === 'holiday') {
        data.holiday += count;
      } else {
        if (attendanceStatus === 'attended') data.attended += count;
        else if (attendanceStatus === 'missed') data.missed += count;
        else data.unmarked += count;
      }
    }

    const courseList: CourseAnalyticsData[] = [];
    let overallTotal = 0;
    let overallAttended = 0;
    let overallMissed = 0;
    let overallUnmarked = 0;
    let overallCancelled = 0;
    let overallHoliday = 0;

    for (const data of courseDataMap.values()) {
      data.decided = data.attended + data.missed;
      data.percentage = calculateAttendancePercentage(data.attended, data.missed);
      data.differenceFromTarget =
        data.decided > 0
          ? Math.round((data.percentage - targetPercentage) * 100) / 100
          : 0;

      data.status = classifyAttendanceStatus(data.percentage, targetPercentage, data.decided > 0);
      data.canBunk = calculateBunkAllowance(data.attended, data.missed, targetPercentage);
      data.needToAttend = calculateRecoveryRequirement(data.attended, data.missed, targetPercentage);

      overallTotal += data.total;
      overallAttended += data.attended;
      overallMissed += data.missed;
      overallUnmarked += data.unmarked;
      overallCancelled += data.cancelled;
      overallHoliday += data.holiday;

      courseList.push(data);
    }

    const overallDecided = overallAttended + overallMissed;
    const overallPercentage = calculateAttendancePercentage(overallAttended, overallMissed);
    const overallDifference =
      overallDecided > 0
        ? Math.round((overallPercentage - targetPercentage) * 100) / 100
        : 0;

    const overallSummary: OverallAnalyticsSummary = {
      total: overallTotal,
      attended: overallAttended,
      missed: overallMissed,
      unmarked: overallUnmarked,
      cancelled: overallCancelled,
      holiday: overallHoliday,
      decided: overallDecided,
      percentage: overallPercentage,
      targetPercentage,
      differenceFromTarget: overallDifference,
      status: classifyAttendanceStatus(overallPercentage, targetPercentage, overallDecided > 0),
      canBunk: calculateBunkAllowance(overallAttended, overallMissed, targetPercentage),
      needToAttend: calculateRecoveryRequirement(overallAttended, overallMissed, targetPercentage),
    };

    const responseData: AttendanceAnalyticsResponse = {
      targetPercentage,
      overall: overallSummary,
      courses: courseList.sort((a, b) => a.courseCode.localeCompare(b.courseCode)),
    };

    res.status(200).json({
      success: true,
      data: responseData,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to retrieve attendance analytics';
    res.status(500).json({ success: false, message });
  }
};
