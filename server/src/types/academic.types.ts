export type DayOfWeek =
  | 'Sunday'
  | 'Monday'
  | 'Tuesday'
  | 'Wednesday'
  | 'Thursday'
  | 'Friday'
  | 'Saturday';

export const DAYS_OF_WEEK: DayOfWeek[] = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

export type AttendanceStatus = 'unmarked' | 'attended' | 'missed';

export const ATTENDANCE_STATUSES: AttendanceStatus[] = [
  'unmarked',
  'attended',
  'missed',
];

export type ScheduleType = 'Lecture' | 'Lab' | 'Tutorial' | 'Seminar' | 'Other';

export interface ISchedule {
  _id?: string;
  id?: string;
  courseId?: string;
  dayOfWeek: DayOfWeek;
  startTime: string; // Format: "HH:mm" (24-hour, e.g., "10:00")
  endTime: string;   // Format: "HH:mm" (24-hour, e.g., "11:30")
  room?: string;
  type?: ScheduleType;
}

export interface ISemester {
  _id?: string;
  id?: string;
  userId?: string | null;
  name: string;      // e.g. "Fall 2026"
  year: number;      // e.g. 2026
  term: 'Fall' | 'Spring' | 'Summer' | 'Winter' | 'Other';
  startDate: Date | string;
  endDate: Date | string;
  isActive: boolean;
  isArchived?: boolean;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface ICourse {
  _id?: string;
  id?: string;
  userId?: string | null;
  courseCode: string; // e.g. "CSE 221"
  courseName: string; // e.g. "Object Oriented Programming"
  credit: number;     // e.g. 3.0
  instructor?: string;
  description?: string | null;
  color?: string;     // e.g. "#6366f1"
  semesterId: string | Partial<ISemester>;
  schedules: ISchedule[];
  isArchived?: boolean;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export type ClassStatus = 'scheduled' | 'cancelled' | 'holiday';

export const CLASS_STATUSES: ClassStatus[] = ['scheduled', 'cancelled', 'holiday'];

export type AcademicEventType =
  | 'Quiz'
  | 'Class Test'
  | 'Assignment'
  | 'Viva'
  | 'Final Exam'
  | 'Presentation'
  | 'Project Submission'
  | 'Other';

export const ACADEMIC_EVENT_TYPES: AcademicEventType[] = [
  'Quiz',
  'Class Test',
  'Assignment',
  'Viva',
  'Final Exam',
  'Presentation',
  'Project Submission',
  'Other',
];

export interface IClassInstance {
  _id?: string;
  id?: string;
  userId?: string | null;
  courseId: string | Partial<ICourse>;
  semesterId: string | Partial<ISemester>;
  scheduleId?: string | null;
  date: Date | string;
  dateString: string;  // "YYYY-MM-DD"
  dayOfWeek: DayOfWeek;
  startTime: string;   // "HH:mm"
  endTime: string;     // "HH:mm"
  room?: string;
  type?: ScheduleType;
  attendanceStatus: AttendanceStatus;
  status?: ClassStatus;
  cancellationReason?: string;
  holidayName?: string;
  topic?: string;
  notes?: string | null;
  hasHomework?: boolean;
  homeworkDetails?: string | null;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface IAcademicEvent {
  _id?: string;
  id?: string;
  userId?: string | null;
  title: string;
  eventType: AcademicEventType;
  date: Date | string;
  dateString: string;  // "YYYY-MM-DD"
  endDate?: Date | string | null;
  endDateString?: string | null;
  semesterId: string | Partial<ISemester>;
  courseId?: string | Partial<ICourse> | null;
  startTime?: string;
  endTime?: string;
  room?: string;
  description?: string | null;
  obtainedMarks?: number | null;
  fullMarks?: number | null;
  personalNotes?: string;
  isCompleted?: boolean;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface IAssessmentComponent {
  _id?: string;
  id?: string;
  name: string;
  allocatedMarks: number;
  isOptional?: boolean;
  order?: number;
}

export interface ICourseAssessmentStructure {
  _id?: string | null;
  id?: string | null;
  userId?: string | null;
  courseId: string | Partial<ICourse>;
  semesterId: string | Partial<ISemester>;
  components: IAssessmentComponent[];
  createdAt?: Date | string | null;
  updatedAt?: Date | string | null;
}

export type ResourceCategory =
  | 'Combined Notes'
  | 'Question Bank'
  | 'Lecture Slides'
  | 'Formula Sheet'
  | 'Lab Manual'
  | 'Handwritten Image'
  | 'Other';

export const RESOURCE_CATEGORIES: ResourceCategory[] = [
  'Combined Notes',
  'Question Bank',
  'Lecture Slides',
  'Formula Sheet',
  'Lab Manual',
  'Handwritten Image',
  'Other',
];

export type StorageProvider = 'local' | 'google_drive' | 'external_link';

export const STORAGE_PROVIDERS: StorageProvider[] = ['local', 'google_drive', 'external_link'];

export interface IStudyResource {
  _id?: string;
  id?: string;
  userId?: string | null;
  semesterId?: string | Partial<ISemester> | null;
  courseId?: string | Partial<ICourse> | null;
  title: string;
  category: ResourceCategory;
  storageProvider: StorageProvider;
  fileName: string;
  mimeType: string;
  fileSize: number;
  driveFileId?: string | null;
  externalUrl?: string | null;
  sharedBy?: string;
  description?: string;
  isPinned: boolean;
  createdAt?: Date | string;
  updatedAt?: Date | string;
}

export interface CourseAttendanceStats {
  courseId: string;
  courseCode: string;
  courseName: string;
  color: string;
  total: number;
  attended: number;
  missed: number;
  unmarked: number;
  decided: number;     // attended + missed
  percentage: number;  // (attended / decided) * 100, 0 if decided == 0
}

export interface OverallAttendanceStats {
  total: number;
  attended: number;
  missed: number;
  unmarked: number;
  decided: number;
  percentage: number;
  courses: CourseAttendanceStats[];
}

export type AttendanceRiskStatus = 'SAFE' | 'WARNING' | 'DANGER' | 'NO_DATA';

export interface CourseAnalyticsData {
  courseId: string;
  courseCode: string;
  courseName: string;
  color: string;
  total: number;
  attended: number;
  missed: number;
  unmarked: number;
  cancelled: number;
  holiday: number;
  decided: number;
  percentage: number;
  targetPercentage: number;
  differenceFromTarget: number;
  status: AttendanceRiskStatus;
  canBunk: number;
  needToAttend: number;
  futureScheduledCount: number;
}

export interface OverallAnalyticsSummary {
  total: number;
  attended: number;
  missed: number;
  unmarked: number;
  cancelled: number;
  holiday: number;
  decided: number;
  percentage: number;
  targetPercentage: number;
  differenceFromTarget: number;
  status: AttendanceRiskStatus;
  canBunk: number;
  needToAttend: number;
}

export interface AttendanceAnalyticsResponse {
  targetPercentage: number;
  overall: OverallAnalyticsSummary;
  courses: CourseAnalyticsData[];
}

export interface ApiResponse<T = unknown> {
  success: boolean;
  message?: string;
  data?: T;
  count?: number;
  errors?: string[];
}
