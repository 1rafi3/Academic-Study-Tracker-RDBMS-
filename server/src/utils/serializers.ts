import type {
  Semester,
  Course,
  CourseSchedule,
  ClassInstance,
  AcademicEvent,
  CourseAssessmentStructure,
  AssessmentComponent,
  StudyResource,
} from '@prisma/client';
import { fromDbEventType, fromDbResourceCategory } from './queryHelper.js';

export const formatSchedule = (s: CourseSchedule) => ({
  _id: s.id,
  id: s.id,
  courseId: s.courseId,
  dayOfWeek: s.dayOfWeek,
  startTime: s.startTime,
  endTime: s.endTime,
  room: s.room ?? '',
  type: s.type,
  createdAt: s.createdAt,
  updatedAt: s.updatedAt,
});

export const formatSemester = (sem: Semester) => ({
  _id: sem.id,
  id: sem.id,
  userId: sem.userId,
  name: sem.name,
  year: sem.year,
  term: sem.term,
  startDate: sem.startDate,
  endDate: sem.endDate,
  isActive: sem.isActive,
  isArchived: sem.isArchived,
  createdAt: sem.createdAt,
  updatedAt: sem.updatedAt,
});

export const formatSemesterMini = (sem: {
  id: string;
  name: string;
  year: number;
  term: string;
  isActive?: boolean;
}) => ({
  _id: sem.id,
  id: sem.id,
  name: sem.name,
  year: sem.year,
  term: sem.term,
  ...(sem.isActive !== undefined ? { isActive: sem.isActive } : {}),
});

export const formatCourseMini = (c: {
  id: string;
  courseCode: string;
  courseName: string;
  color?: string;
  instructor?: string;
  credit?: unknown;
}) => ({
  _id: c.id,
  id: c.id,
  courseCode: c.courseCode,
  courseName: c.courseName,
  ...(c.color !== undefined ? { color: c.color } : {}),
  ...(c.instructor !== undefined ? { instructor: c.instructor } : {}),
  ...(c.credit !== undefined ? { credit: Number(c.credit) } : {}),
});

export type CourseWithRelations = Course & {
  schedules?: CourseSchedule[];
  semester?: {
    id: string;
    name: string;
    year: number;
    term: string;
    isActive?: boolean;
  } | null;
};

export const formatCourse = (c: CourseWithRelations) => ({
  _id: c.id,
  id: c.id,
  userId: c.userId,
  courseCode: c.courseCode,
  courseName: c.courseName,
  credit: Number(c.credit),
  instructor: c.instructor ?? '',
  description: c.description ?? '',
  color: c.color ?? '#6366f1',
  semesterId: c.semester ? formatSemesterMini(c.semester) : c.semesterId,
  schedules: (c.schedules || []).map(formatSchedule),
  isArchived: c.isArchived,
  createdAt: c.createdAt,
  updatedAt: c.updatedAt,
});

export type ClassInstanceWithRelations = ClassInstance & {
  course?: {
    id: string;
    courseCode: string;
    courseName: string;
    color?: string;
    instructor?: string;
    credit?: unknown;
  } | null;
  semester?: {
    id: string;
    name: string;
    year: number;
    term: string;
    isActive?: boolean;
  } | null;
};

export const formatClassInstance = (inst: ClassInstanceWithRelations) => ({
  _id: inst.id,
  id: inst.id,
  userId: inst.userId,
  courseId: inst.course ? formatCourseMini(inst.course) : inst.courseId,
  semesterId: inst.semester ? formatSemesterMini(inst.semester) : inst.semesterId,
  scheduleId: inst.scheduleId ?? null,
  date: inst.date,
  dateString: inst.dateString,
  dayOfWeek: inst.dayOfWeek,
  startTime: inst.startTime,
  endTime: inst.endTime,
  room: inst.room ?? '',
  type: inst.type,
  status: inst.status,
  cancellationReason: inst.cancellationReason ?? '',
  holidayName: inst.holidayName ?? '',
  attendanceStatus: inst.attendanceStatus,
  topic: inst.topic ?? '',
  notes: inst.notes ?? '',
  hasHomework: inst.hasHomework,
  homeworkDetails: inst.homeworkDetails ?? '',
  createdAt: inst.createdAt,
  updatedAt: inst.updatedAt,
});

export type AcademicEventWithRelations = AcademicEvent & {
  course?: {
    id: string;
    courseCode: string;
    courseName: string;
    color?: string;
    instructor?: string;
  } | null;
  semester?: {
    id: string;
    name: string;
    year: number;
    term: string;
    isActive?: boolean;
  } | null;
};

export const formatAcademicEvent = (ev: AcademicEventWithRelations) => ({
  _id: ev.id,
  id: ev.id,
  userId: ev.userId,
  title: ev.title,
  eventType: fromDbEventType(ev.eventType),
  date: ev.date,
  dateString: ev.dateString,
  endDate: ev.endDate ?? null,
  endDateString: ev.endDateString ?? null,
  semesterId: ev.semester ? formatSemesterMini(ev.semester) : ev.semesterId,
  courseId: ev.course ? formatCourseMini(ev.course) : ev.courseId ?? null,
  startTime: ev.startTime ?? '',
  endTime: ev.endTime ?? '',
  room: ev.room ?? '',
  description: ev.description ?? '',
  obtainedMarks: ev.obtainedMarks !== null && ev.obtainedMarks !== undefined ? Number(ev.obtainedMarks) : null,
  fullMarks: ev.fullMarks !== null && ev.fullMarks !== undefined ? Number(ev.fullMarks) : null,
  personalNotes: ev.personalNotes ?? '',
  isCompleted: Boolean(ev.isCompleted),
  createdAt: ev.createdAt,
  updatedAt: ev.updatedAt,
});

export type AssessmentStructureWithRelations = CourseAssessmentStructure & {
  course?: {
    id: string;
    courseCode: string;
    courseName: string;
    color?: string;
    instructor?: string;
    credit?: unknown;
  } | null;
  components?: AssessmentComponent[];
};

export const formatAssessmentComponent = (comp: AssessmentComponent) => ({
  _id: comp.id,
  id: comp.id,
  name: comp.name,
  allocatedMarks: Number(comp.allocatedMarks),
  isOptional: Boolean(comp.isOptional),
  order: comp.order,
});

export const formatAssessmentStructure = (structure: AssessmentStructureWithRelations) => ({
  _id: structure.id,
  id: structure.id,
  userId: structure.userId,
  courseId: structure.course ? formatCourseMini(structure.course) : structure.courseId,
  semesterId: structure.semesterId,
  components: (structure.components || []).map(formatAssessmentComponent),
  createdAt: structure.createdAt,
  updatedAt: structure.updatedAt,
});

export type StudyResourceWithRelations = StudyResource & {
  course?: {
    id: string;
    courseCode: string;
    courseName: string;
    color?: string;
    instructor?: string;
  } | null;
  semester?: {
    id: string;
    name: string;
    year: number;
    term: string;
    isActive?: boolean;
  } | null;
};

export const formatStudyResource = (resItem: StudyResourceWithRelations) => ({
  _id: resItem.id,
  id: resItem.id,
  userId: resItem.userId,
  semesterId: resItem.semester ? formatSemesterMini(resItem.semester) : resItem.semesterId ?? null,
  courseId: resItem.course ? formatCourseMini(resItem.course) : resItem.courseId ?? null,
  title: resItem.title,
  category: fromDbResourceCategory(resItem.category),
  storageProvider: resItem.storageProvider,
  fileName: resItem.fileName ?? '',
  mimeType: resItem.mimeType ?? '',
  fileSize: Number(resItem.fileSize ?? 0),
  driveFileId: resItem.driveFileId ?? null,
  externalUrl: resItem.externalUrl ?? null,
  sharedBy: resItem.sharedBy ?? '',
  description: resItem.description ?? '',
  isPinned: Boolean(resItem.isPinned),
  createdAt: resItem.createdAt,
  updatedAt: resItem.updatedAt,
});
