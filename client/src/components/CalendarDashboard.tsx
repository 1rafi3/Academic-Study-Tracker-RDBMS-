import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  classInstanceApi,
  semesterApi,
  courseApi,
  academicEventApi,
  holidayApi,
  authApi,
} from '../api/academicApi.js';
import type {
  ISemester,
  ICourse,
  IClassInstance,
  IAcademicEvent,
  IBangladeshHoliday,
  AttendanceStatus,
  ClassStatus,
} from '../types/academic.js';
import { getCourseShortName } from '../utils/courseUtils.js';
import { ClassNotesModal } from './ClassNotesModal.js';
import { AcademicEventModal } from './AcademicEventModal.js';
import { useUITheme } from '../context/UIThemeContext.js';
import { BangladeshFlagIcon } from './icons/BangladeshFlagIcon.js';
import {
  Calendar as CalendarIcon,
  ChevronLeft,
  ChevronRight,
  CheckCircle2,
  XCircle,
  Clock,
  MapPin,
  User,
  Filter,
  Layers,
  Sparkles,
  ArrowRight,
  BookOpen,
  CheckSquare,
  Edit3,
  Tag,
  Plus,
  Trash2,
  RotateCcw,
  ShieldCheck,
  KeyRound,
  Loader2,
} from 'lucide-react';

interface Props {
  selectedSemesterId: string | null;
  onSelectSemester: (id: string | null) => void;
  onNavigateToSetup: () => void;
  onNavigateToGenerator: () => void;
}

const MONTH_NAMES = [
  'January',
  'February',
  'March',
  'April',
  'May',
  'June',
  'July',
  'August',
  'September',
  'October',
  'November',
  'December',
];

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const EVENT_SHORT_TYPES: Record<string, string> = {
  'Class Test': 'CT',
  Quiz: 'Quiz',
  Assignment: 'Assign',
  Viva: 'Viva',
  'Final Exam': 'Final',
  Presentation: 'Pres',
  'Project Submission': 'Proj',
  Other: 'Event',
};

const formatHolidayCellLabel = (name: string): string => {
  return name
    .replace(/\s*\([^)]*\)/g, '')
    .replace(/^Eid-ul-/i, 'Eid ')
    .trim();
};

const getEventAccentHex = (eventType: string, courseColor?: string): string => {
  if (courseColor) return courseColor;
  switch (eventType) {
    case 'Final Exam':
      return '#f43f5e';
    case 'Class Test':
    case 'Quiz':
      return '#8b5cf6';
    case 'Assignment':
    case 'Project Submission':
      return '#3b82f6';
    case 'Viva':
      return '#ec4899';
    case 'Presentation':
      return '#6366f1';
    default:
      return '#8b5cf6';
  }
};

const formatShortEventTitle = (title: string): string => {
  const shortened = title
    .replace(/\s*\([^)]*\)/g, '')
    .replace(
      /^(?:Department(?:al)?(?:\s+of\s+[A-Za-z]+)?(?:\s+Software)?|University|Annual|Intra-?Department(?:al)?)\s+/i,
      ''
    )
    .trim();
  return shortened || title;
};

const formatCellEventLabel = (ev: IAcademicEvent, course: ICourse | null): string => {
  const shortType = EVENT_SHORT_TYPES[ev.eventType] || ev.eventType;
  if (course) {
    const code = getCourseShortName(course);
    if (ev.eventType === 'Other') {
      const cleanedTitle = formatShortEventTitle(
        ev.title.replace(new RegExp(`^${code}\\s*[-–:]?\\s*`, 'i'), '').trim()
      );
      return cleanedTitle ? `${code} • ${cleanedTitle}` : code;
    }
    return `${code} • ${shortType}`;
  }
  return formatShortEventTitle(ev.title);
};

interface CalendarHoverPopover {
  kind: 'event' | 'holiday' | 'classes';
  x: number;
  y: number;
  placeBelow: boolean;
  title: string;
  badge?: string;
  courseCode?: string;
  accentHex?: string;
  time?: string;
  room?: string;
  detail?: string;
  lines?: Array<{ label: string; colorClass: string }>;
}

// Helper to format Date to YYYY-MM-DD safely
const toDateString = (year: number, monthIndex: number, day: number): string => {
  const m = String(monthIndex + 1).padStart(2, '0');
  const d = String(day).padStart(2, '0');
  return `${year}-${m}-${d}`;
};

// Helper to get Today's Date String in local environment
const getTodayDateString = (): string => {
  const today = new Date();
  return toDateString(today.getFullYear(), today.getMonth(), today.getDate());
};

export const CalendarDashboard: React.FC<Props> = ({
  selectedSemesterId,
  onSelectSemester,
  onNavigateToSetup,
  onNavigateToGenerator,
}) => {
  const { uiTheme } = useUITheme();
  const isBento = uiTheme === 'bento-glass';
  const queryClient = useQueryClient();
  const todayString = useMemo(() => getTodayDateString(), []);

  // Filter & Navigation State
  const [selectedCourseId, setSelectedCourseId] = useState<string>('all');

  // Current view month/year
  const todayDate = new Date();
  const [viewYear, setViewYear] = useState<number>(todayDate.getFullYear());
  const [viewMonth, setViewMonth] = useState<number>(todayDate.getMonth()); // 0-indexed

  // Selected calendar date (default to today)
  const [selectedDate, setSelectedDate] = useState<string>(todayString);

  // Modals state
  const [editingNotesInstance, setEditingNotesInstance] = useState<IClassInstance | null>(null);
  const [editingEvent, setEditingEvent] = useState<IAcademicEvent | null>(null);
  const [isEventModalOpen, setIsEventModalOpen] = useState(false);

  // Glassmorphic hover tooltip/popover state (fixed portal to avoid cell overflow clipping)
  const [hoverPopover, setHoverPopover] = useState<CalendarHoverPopover | null>(null);

  // Fetch Semesters
  const { data: semesters = [], isLoading: semestersLoading } = useQuery<ISemester[]>({
    queryKey: ['semesters'],
    queryFn: () => semesterApi.getAll(),
  });

  // Check if unassigned legacy records exist from pre-auth
  const { data: legacyStatus } = useQuery({
    queryKey: ['legacy-status'],
    queryFn: () => authApi.getLegacyStatus(),
  });

  const [isQuickClaiming, setIsQuickClaiming] = useState(false);
  const [claimSuccessMessage, setClaimSuccessMessage] = useState<string | null>(null);

  const handleQuickClaim = async () => {
    try {
      const secret =
        import.meta.env.VITE_LEGACY_MIGRATION_SECRET ||
        window.prompt('Enter your migration authorization secret:') ||
        '';
      if (!secret) return;
      setIsQuickClaiming(true);
      const res = await authApi.claimLegacyData(secret);
      setClaimSuccessMessage(res.message);
      await queryClient.invalidateQueries({ queryKey: ['semesters'] });
      await queryClient.invalidateQueries({ queryKey: ['legacy-status'] });
      await queryClient.invalidateQueries({ queryKey: ['courses'] });
      await queryClient.invalidateQueries({ queryKey: ['class-instances'] });
    } catch (err) {
      console.error('Failed to link legacy data:', err);
    } finally {
      setIsQuickClaiming(false);
    }
  };

  const activeSemester = useMemo(() => {
    if (selectedSemesterId) {
      return semesters.find((s) => s._id === selectedSemesterId) || null;
    }
    return semesters.find((s) => s.isActive) || semesters[0] || null;
  }, [semesters, selectedSemesterId]);

  // Keep selected semester in sync if not set
  React.useEffect(() => {
    if (!selectedSemesterId && activeSemester) {
      onSelectSemester(activeSemester._id);
    }
  }, [selectedSemesterId, activeSemester, onSelectSemester]);

  // Automatically sync Calendar month & default selected date without UTC midnight drift
  React.useEffect(() => {
    if (activeSemester?.startDate && activeSemester?.endDate) {
      const startStr = activeSemester.startDate.split('T')[0];
      const endStr = activeSemester.endDate.split('T')[0];
      const todayLocal = getTodayDateString();
      const todayMonthKey = todayLocal.slice(0, 7);
      const todayObj = new Date();

      if (
        (todayLocal >= startStr && todayLocal <= endStr) ||
        activeSemester.isActive ||
        todayMonthKey === endStr.slice(0, 7)
      ) {
        setViewYear(todayObj.getFullYear());
        setViewMonth(todayObj.getMonth());
        setSelectedDate(todayLocal);
      } else {
        const [sYear, sMonth] = startStr.split('-').map(Number);
        setViewYear(sYear || todayObj.getFullYear());
        setViewMonth((sMonth ? sMonth - 1 : todayObj.getMonth()));
        setSelectedDate(startStr);
      }
    }
  }, [activeSemester?._id, activeSemester?.startDate, activeSemester?.endDate, activeSemester?.isActive]);

  // Effective semester ID for parallel fetching (doesn't wait for semesters query)
  const effectiveSemesterId = selectedSemesterId || activeSemester?._id;

  // Fetch Courses for filter dropdown
  const { data: courses = [] } = useQuery<ICourse[]>({
    queryKey: ['courses', effectiveSemesterId],
    queryFn: () =>
      effectiveSemesterId ? courseApi.getAll(effectiveSemesterId) : Promise.resolve([]),
    enabled: Boolean(effectiveSemesterId),
  });

  // Calculate start and end date for current view month
  const monthStartDate = useMemo(() => {
    return toDateString(viewYear, viewMonth, 1);
  }, [viewYear, viewMonth]);

  const monthEndDate = useMemo(() => {
    const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    return toDateString(viewYear, viewMonth, daysInMonth);
  }, [viewYear, viewMonth]);

  // 1. Fetch Class Instances for visible month (fires in parallel immediately)
  const {
    data: monthClasses = [],
  } = useQuery<IClassInstance[]>({
    queryKey: [
      'class-instances',
      effectiveSemesterId,
      selectedCourseId,
      monthStartDate,
      monthEndDate,
    ],
    queryFn: () => {
      if (!effectiveSemesterId) return Promise.resolve([]);
      return classInstanceApi.getAll({
        semesterId: effectiveSemesterId,
        courseId: selectedCourseId !== 'all' ? selectedCourseId : undefined,
        startDate: monthStartDate,
        endDate: monthEndDate,
      });
    },
    enabled: Boolean(effectiveSemesterId),
  });

  // 2. Optimized Holiday fetching: Fetch once per year (caches all 12 months in one tiny ~2KB request!)
  const { data: allYearHolidays = [] } = useQuery<IBangladeshHoliday[]>({
    queryKey: ['holidays', 'year', viewYear],
    queryFn: () => holidayApi.getHolidays(viewYear),
  });

  // Derive visible month's holidays locally without extra network calls
  const monthHolidays = useMemo(() => {
    return allYearHolidays.filter((h) => {
      const parts = (h.dateString || '').split('-');
      if (parts.length >= 2) {
        return parseInt(parts[1], 10) - 1 === viewMonth;
      }
      return false;
    });
  }, [allYearHolidays, viewMonth]);

  // 3. Fetch Academic Events for visible month (fires in parallel immediately)
  const { data: monthEvents = [] } = useQuery<IAcademicEvent[]>({
    queryKey: ['academic-events', effectiveSemesterId, monthStartDate, monthEndDate],
    queryFn: () => {
      if (!effectiveSemesterId) return Promise.resolve([]);
      return academicEventApi.getAll({
        semesterId: effectiveSemesterId,
        startDate: monthStartDate,
        endDate: monthEndDate,
      });
    },
    enabled: Boolean(effectiveSemesterId),
  });

  // 14-day window for Upcoming Events
  const twoWeeksLaterString = useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 14);
    return toDateString(d.getFullYear(), d.getMonth(), d.getDate());
  }, []);

  // Fetch upcoming Academic Events (Class Tests, Quizzes, Assignments, Exams)
  const { data: upcomingAcademicEvents = [] } = useQuery<IAcademicEvent[]>({
    queryKey: ['academic-events', 'upcoming', effectiveSemesterId, todayString, twoWeeksLaterString],
    queryFn: () => {
      if (!effectiveSemesterId) return Promise.resolve([]);
      return academicEventApi.getAll({
        semesterId: effectiveSemesterId,
        startDate: todayString,
        endDate: twoWeeksLaterString,
      });
    },
    enabled: Boolean(effectiveSemesterId),
  });

  // Unified list of upcoming events and holidays sorted chronologically
  const upcomingItems = useMemo(() => {
    interface UpcomingItem {
      id: string;
      type: 'event' | 'holiday';
      title: string;
      subType: string;
      dateString: string;
      endDateString?: string;
      courseCode?: string;
      courseColor?: string;
      time?: string;
      room?: string;
      description?: string;
    }

    const items: UpcomingItem[] = [];

    // 1. Add Academic Events (CT, Quiz, Assignment, Exam, etc.)
    for (const ev of upcomingAcademicEvents) {
      const course = typeof ev.courseId === 'object' && ev.courseId ? ev.courseId : null;
      items.push({
        id: `ev-${ev._id}`,
        type: 'event',
        title: ev.title,
        subType: ev.eventType,
        dateString: ev.dateString,
        endDateString: ev.endDateString,
        courseCode: course ? getCourseShortName(course) : undefined,
        courseColor: course?.color || '#8b5cf6',
        time: ev.startTime ? (ev.endTime ? `${ev.startTime} – ${ev.endTime}` : ev.startTime) : undefined,
        room: ev.room,
        description: ev.description,
      });
    }

    // 2. Add Bangladesh Public Holidays in range
    for (const h of allYearHolidays) {
      if (h.dateString >= todayString && h.dateString <= twoWeeksLaterString) {
        items.push({
          id: `hol-${h.dateString}-${h.name}`,
          type: 'holiday',
          title: h.name,
          subType: 'Public Holiday',
          dateString: h.dateString,
          description: h.nameBangla || undefined,
        });
      }
    }

    // Sort chronologically ascending
    return items.sort((a, b) => {
      if (a.dateString !== b.dateString) {
        return a.dateString.localeCompare(b.dateString);
      }
      if (a.type !== b.type) {
        return a.type === 'holiday' ? -1 : 1;
      }
      return (a.time || '').localeCompare(b.time || '');
    });
  }, [upcomingAcademicEvents, allYearHolidays, todayString, twoWeeksLaterString]);

  // Map dates to classes for fast lookup
  const dateClassesMap = useMemo(() => {
    const map = new Map<string, IClassInstance[]>();
    for (const cls of monthClasses) {
      const existing = map.get(cls.dateString) || [];
      existing.push(cls);
      map.set(cls.dateString, existing);
    }
    return map;
  }, [monthClasses]);

  // Map dates to holidays
  const dateHolidaysMap = useMemo(() => {
    const map = new Map<string, IBangladeshHoliday>();
    for (const h of monthHolidays) {
      map.set(h.dateString, h);
    }
    return map;
  }, [monthHolidays]);

  // Map dates to academic events (with multi-day event expansion)
  const dateEventsMap = useMemo(() => {
    const map = new Map<string, IAcademicEvent[]>();
    for (const ev of monthEvents) {
      // If event has endDateString and it's different from dateString, expand across all dates
      if (ev.endDateString && ev.endDateString > ev.dateString) {
        const startParts = ev.dateString.split('-').map(Number);
        const endParts = ev.endDateString.split('-').map(Number);
        const startD = new Date(startParts[0], startParts[1] - 1, startParts[2]);
        const endD = new Date(endParts[0], endParts[1] - 1, endParts[2]);
        for (let d = new Date(startD); d <= endD; d.setDate(d.getDate() + 1)) {
          const ds = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
          const existing = map.get(ds) || [];
          existing.push(ev);
          map.set(ds, existing);
        }
      } else {
        const existing = map.get(ev.dateString) || [];
        existing.push(ev);
        map.set(ev.dateString, existing);
      }
    }
    return map;
  }, [monthEvents]);

  // Monthly matrix builder
  const calendarDays = useMemo(() => {
    const firstDayOfWeek = new Date(viewYear, viewMonth, 1).getDay(); // 0 = Sun
    const totalDaysInCurrentMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
    const totalDaysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

    const days: Array<{
      day: number;
      dateString: string;
      isCurrentMonth: boolean;
      isToday: boolean;
      classes: IClassInstance[];
      holiday?: IBangladeshHoliday;
      events: IAcademicEvent[];
    }> = [];

    // 1. Previous month trailing days
    for (let i = firstDayOfWeek - 1; i >= 0; i--) {
      const day = totalDaysInPrevMonth - i;
      const prevMonthIndex = viewMonth === 0 ? 11 : viewMonth - 1;
      const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
      const dateStr = toDateString(prevYear, prevMonthIndex, day);
      days.push({
        day,
        dateString: dateStr,
        isCurrentMonth: false,
        isToday: dateStr === todayString,
        classes: dateClassesMap.get(dateStr) || [],
        holiday: dateHolidaysMap.get(dateStr),
        events: dateEventsMap.get(dateStr) || [],
      });
    }

    // 2. Current month days
    for (let d = 1; d <= totalDaysInCurrentMonth; d++) {
      const dateStr = toDateString(viewYear, viewMonth, d);
      days.push({
        day: d,
        dateString: dateStr,
        isCurrentMonth: true,
        isToday: dateStr === todayString,
        classes: dateClassesMap.get(dateStr) || [],
        holiday: dateHolidaysMap.get(dateStr),
        events: dateEventsMap.get(dateStr) || [],
      });
    }

    // 3. Next month leading days (fill up to 35 or 42 grid cells)
    const remainingCells = 42 - days.length;
    if (remainingCells > 0 && remainingCells < 7) {
      for (let nextDay = 1; nextDay <= remainingCells; nextDay++) {
        const nextMonthIndex = viewMonth === 11 ? 0 : viewMonth + 1;
        const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
        const dateStr = toDateString(nextYear, nextMonthIndex, nextDay);
        days.push({
          day: nextDay,
          dateString: dateStr,
          isCurrentMonth: false,
          isToday: dateStr === todayString,
          classes: dateClassesMap.get(dateStr) || [],
          holiday: dateHolidaysMap.get(dateStr),
          events: dateEventsMap.get(dateStr) || [],
        });
      }
    }

    return days;
  }, [viewYear, viewMonth, todayString, dateClassesMap, dateHolidaysMap, dateEventsMap]);

  // Selected Day Items
  const selectedDayClasses = useMemo(() => {
    return dateClassesMap.get(selectedDate) || [];
  }, [dateClassesMap, selectedDate]);

  const selectedDayHoliday = useMemo(() => {
    return dateHolidaysMap.get(selectedDate);
  }, [dateHolidaysMap, selectedDate]);

  const selectedDayEvents = useMemo(() => {
    return dateEventsMap.get(selectedDate) || [];
  }, [dateEventsMap, selectedDate]);

  // Formatted date strings for Day Inspector
  const selectedDateFormatted = useMemo(() => {
    if (!selectedDate) return '';
    const [y, m, d] = selectedDate.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString('en-US', {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    });
  }, [selectedDate]);

  const selectedDateShortDayLabel = useMemo(() => {
    if (!selectedDate) return 'this day';
    const [y, m, d] = selectedDate.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString('en-US', {
      month: 'short',
      day: 'numeric',
    });
  }, [selectedDate]);

  // Relative badge
  const selectedDateRelativeLabel = useMemo(() => {
    if (selectedDate === todayString) return 'Today';
    const [y, m, d] = selectedDate.split('-').map(Number);
    const [ty, tm, td] = todayString.split('-').map(Number);
    const selectedTime = new Date(y, m - 1, d).getTime();
    const todayTime = new Date(ty, tm - 1, td).getTime();
    const diffDays = Math.round((selectedTime - todayTime) / (1000 * 60 * 60 * 24));

    if (diffDays === 1) return 'Tomorrow';
    if (diffDays === -1) return 'Yesterday';
    return null;
  }, [selectedDate, todayString]);

  // Month Statistics
  const monthStats = useMemo(() => {
    let total = monthClasses.length;
    let scheduledTotal = 0;
    let attended = 0;
    let missed = 0;
    let unmarked = 0;
    let cancelled = 0;
    let holiday = 0;

    for (const cls of monthClasses) {
      if (cls.status === 'cancelled') {
        cancelled++;
      } else if (cls.status === 'holiday') {
        holiday++;
      } else {
        scheduledTotal++;
        if (cls.attendanceStatus === 'attended') attended++;
        else if (cls.attendanceStatus === 'missed') missed++;
        else unmarked++;
      }
    }

    const decided = attended + missed;
    const rate = decided === 0 ? 0 : Math.round((attended / decided) * 100);

    return { total, scheduledTotal, attended, missed, unmarked, cancelled, holiday, rate };
  }, [monthClasses]);

  // Mutations with Optimistic UI Updates for Instant (0ms) Responsiveness
  const attendanceMutation = useMutation({
    mutationFn: ({ id, status }: { id: string; status: AttendanceStatus }) =>
      classInstanceApi.updateAttendance(id, status),
    onMutate: async ({ id, status }) => {
      // Cancel outgoing refetches for class-instances so they don't overwrite the optimistic state
      await queryClient.cancelQueries({ queryKey: ['class-instances'] });

      // Snapshot the previous class instances cache across all queries
      const previousQueries = queryClient.getQueriesData<IClassInstance[]>({
        queryKey: ['class-instances'],
      });

      // Optimistically update all matching cache entries immediately (0ms visual delay)
      queryClient.setQueriesData<IClassInstance[]>(
        { queryKey: ['class-instances'] },
        (old) => {
          if (!old || !Array.isArray(old)) return old;
          return old.map((item) =>
            item._id === id ? { ...item, attendanceStatus: status } : item
          );
        }
      );

      return { previousQueries };
    },
    onSuccess: (updatedInstance) => {
      // Direct cache update with the authoritative server-returned instance (avoids full GET refetch)
      if (updatedInstance?._id) {
        queryClient.setQueriesData<IClassInstance[]>(
          { queryKey: ['class-instances'] },
          (old) => {
            if (!old || !Array.isArray(old)) return old;
            return old.map((item) =>
              item._id === updatedInstance._id ? { ...item, ...updatedInstance } : item
            );
          }
        );
      }
      // Sync analytics queries in the background without blocking the UI
      queryClient.invalidateQueries({ queryKey: ['attendance-analytics'] });
      queryClient.invalidateQueries({ queryKey: ['attendance-stats'] });
    },
    onError: (_err, _variables, context) => {
      // Roll back to previous snapshot if mutation fails
      if (context?.previousQueries) {
        for (const [key, data] of context.previousQueries) {
          queryClient.setQueryData(key, data);
        }
      }
    },
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, status, cancellationReason }: { id: string; status: ClassStatus; cancellationReason?: string }) =>
      classInstanceApi.updateStatus(id, { status, cancellationReason }),
    onMutate: async ({ id, status, cancellationReason }) => {
      await queryClient.cancelQueries({ queryKey: ['class-instances'] });

      const previousQueries = queryClient.getQueriesData<IClassInstance[]>({
        queryKey: ['class-instances'],
      });

      queryClient.setQueriesData<IClassInstance[]>(
        { queryKey: ['class-instances'] },
        (old) => {
          if (!old || !Array.isArray(old)) return old;
          return old.map((item) =>
            item._id === id ? { ...item, status, cancellationReason } : item
          );
        }
      );

      return { previousQueries };
    },
    onSuccess: (updatedInstance) => {
      if (updatedInstance?._id) {
        queryClient.setQueriesData<IClassInstance[]>(
          { queryKey: ['class-instances'] },
          (old) => {
            if (!old || !Array.isArray(old)) return old;
            return old.map((item) =>
              item._id === updatedInstance._id ? { ...item, ...updatedInstance } : item
            );
          }
        );
      }
      queryClient.invalidateQueries({ queryKey: ['attendance-analytics'] });
      queryClient.invalidateQueries({ queryKey: ['attendance-stats'] });
    },
    onError: (_err, _variables, context) => {
      if (context?.previousQueries) {
        for (const [key, data] of context.previousQueries) {
          queryClient.setQueryData(key, data);
        }
      }
    },
  });

  const deleteEventMutation = useMutation({
    mutationFn: (id: string) => academicEventApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['academic-events'] });
    },
  });

  // Navigation handlers
  const handlePrevMonth = () => {
    setHoverPopover(null);
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((prev) => prev - 1);
    } else {
      setViewMonth((prev) => prev - 1);
    }
  };

  const handleNextMonth = () => {
    setHoverPopover(null);
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((prev) => prev + 1);
    } else {
      setViewMonth((prev) => prev + 1);
    }
  };

  const handleJumpToToday = () => {
    setHoverPopover(null);
    const today = new Date();
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDate(todayString);
  };

  useEffect(() => {
    const clearHover = () => setHoverPopover(null);
    window.addEventListener('scroll', clearHover, { capture: true, passive: true });
    return () => window.removeEventListener('scroll', clearHover, { capture: true });
  }, []);

  // Keyboard navigation: Left/Right/Up/Down arrows move selected date, 'T' jumps to Today
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (isEventModalOpen || Boolean(editingNotesInstance)) return;
      if (document.querySelector('[role="dialog"]')) return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 't' || e.key === 'T') {
        e.preventDefault();
        setHoverPopover(null);
        const today = new Date();
        setViewYear(today.getFullYear());
        setViewMonth(today.getMonth());
        setSelectedDate(todayString);
        return;
      }

      const deltaMap: Record<string, number> = {
        ArrowLeft: -1,
        ArrowRight: 1,
        ArrowUp: -7,
        ArrowDown: 7,
      };
      const delta = deltaMap[e.key];
      if (!delta) return;

      e.preventDefault();
      setHoverPopover(null);
      const [y, m, d] = (selectedDate || todayString).split('-').map(Number);
      const nextDate = new Date(y, m - 1, d + delta);
      const nextStr = toDateString(nextDate.getFullYear(), nextDate.getMonth(), nextDate.getDate());
      setSelectedDate(nextStr);
      setViewYear(nextDate.getFullYear());
      setViewMonth(nextDate.getMonth());
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [selectedDate, todayString, isEventModalOpen, editingNotesInstance]);

  return (
    <div className="space-y-3 sm:space-y-3.5">
      {/* Claim Success Feedback Notification */}
      {claimSuccessMessage && (
        <div className="p-3.5 rounded-2xl bg-emerald-950/70 border border-emerald-800/80 flex items-center justify-between gap-3 text-xs text-emerald-200 animate-in fade-in">
          <div className="flex items-center gap-2 font-semibold">
            <CheckCircle2 className="w-4 h-4 text-emerald-400" />
            <span>{claimSuccessMessage}</span>
          </div>
          <button
            type="button"
            onClick={() => setClaimSuccessMessage(null)}
            className="text-emerald-400 hover:text-emerald-200 font-bold cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Legacy Data Notification Banner for Owner */}
      {legacyStatus?.hasUnclaimedData && semesters.length === 0 && (
        <div className="p-4 rounded-2xl bg-amber-950/60 border border-amber-800/80 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-200 shadow-lg animate-in fade-in">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-amber-900/60 text-amber-400 border border-amber-700/60">
              <ShieldCheck className="w-5 h-5" />
            </div>
            <div>
              <p className="font-bold text-amber-100 text-sm">
                Pre-authentication academic records found ({legacyStatus.totalUnclaimed} items: {legacyStatus.unclaimedCounts.semesters} Semesters, {legacyStatus.unclaimedCounts.courses} Courses)
              </p>
              <p className="text-amber-300/80 text-xs">
                You have existing semesters and courses created before authentication was enabled. Link them directly to this account to restore full access.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={handleQuickClaim}
            disabled={isQuickClaiming}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 active:bg-amber-700 text-white font-bold text-xs shadow-md shadow-amber-600/20 transition cursor-pointer disabled:opacity-50"
          >
            {isQuickClaiming ? (
              <>
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>Linking Your Records...</span>
              </>
            ) : (
              <>
                <KeyRound className="w-3.5 h-3.5" />
                <span>Link Data to My Account</span>
              </>
            )}
          </button>
        </div>
      )}

      {/* New User Calendar Greeting Banner */}
      {!legacyStatus?.hasUnclaimedData && semesters.length === 0 && !semestersLoading && (
        <div className="p-4 rounded-2xl bg-slate-900/80 border border-indigo-900/40 flex flex-wrap items-center justify-between gap-3 text-xs text-slate-300 shadow-md">
          <div className="flex items-center gap-3">
            <div className="p-2.5 rounded-xl bg-indigo-950 border border-indigo-700/50 text-indigo-400">
              <CalendarIcon className="w-5 h-5" />
            </div>
            <div>
              <p className="font-bold text-slate-100 text-sm">
                Welcome! Your Academic Calendar is Ready
              </p>
              <p className="text-slate-400 text-xs">
                Bangladesh national holidays are marked on the calendar below. Create your semester in <strong className="text-indigo-300">Academic Setup</strong> to add courses and schedule classes.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onNavigateToSetup}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Setup Semester
          </button>
        </div>
      )}

      {/* Unified Top Command Toolbar (Filters + Month Stats + Month Navigator + Single Primary Action) */}
      <div className={`px-3.5 py-2.5 rounded-2xl border shadow-md flex flex-wrap items-center justify-between gap-2.5 sm:gap-3 ${
        isBento ? 'bento-card' : 'bg-slate-900/95 border-slate-800'
      }`}>
        {/* Left: Filters + Compact Month Metrics */}
        <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
          {/* Semester Selector */}
          {semesters.length > 0 ? (
            <div className="flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
              <select
                value={activeSemester?._id || ''}
                onChange={(e) => onSelectSemester(e.target.value || null)}
                aria-label="Select semester"
                className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 text-xs font-semibold focus:outline-hidden focus:border-indigo-500 transition cursor-pointer"
              >
                {semesters.map((sem) => (
                  <option key={sem._id} value={sem._id}>
                    {sem.name} {sem.isActive ? '• Active' : ''}
                  </option>
                ))}
              </select>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <span className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 text-xs font-medium flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-400" />
                No Semester Configured
              </span>
              <button
                type="button"
                onClick={onNavigateToSetup}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-indigo-600/90 hover:bg-indigo-500 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Setup Semester
              </button>
            </div>
          )}

          {/* Course Filter */}
          {courses.length > 0 && (
            <div className="flex items-center gap-1.5">
              <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0" />
              <select
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                aria-label="Filter by course"
                className="px-2.5 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 text-xs focus:outline-hidden focus:border-indigo-500 transition cursor-pointer"
              >
                <option value="all">All Courses</option>
                {courses.map((c) => (
                  <option key={c._id} value={c._id}>
                    {getCourseShortName(c)} &ndash; {c.courseName}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Subtle Unified Month Summary Metric Pill */}
          <div className="hidden xl:flex items-center gap-2 text-[11px] px-2.5 py-1 rounded-xl bg-slate-950/70 border border-slate-800/80 tabular-nums">
            <span className="text-slate-400">
              <strong className="text-indigo-300 font-semibold">{monthStats.total}</strong> classes
            </span>
            {monthStats.total > 0 && (
              <>
                <span className="text-slate-600">&bull;</span>
                <span className="text-emerald-400 font-semibold">{monthStats.rate}%</span>
              </>
            )}
            {monthStats.holiday > 0 && (
              <>
                <span className="text-slate-600">&bull;</span>
                <span className="text-amber-400 font-medium">{monthStats.holiday} Hol</span>
              </>
            )}
            {monthStats.cancelled > 0 && (
              <>
                <span className="text-slate-600">&bull;</span>
                <span className="text-rose-400 font-medium">{monthStats.cancelled} Canc</span>
              </>
            )}
          </div>
        </div>

        {/* Right: Single Primary Month Navigator, Today Shortcut & Primary + Add Event CTA */}
        <div className="flex items-center gap-2 ml-auto">
          <div
            className={`flex items-center rounded-xl border p-0.5 ${
              isBento ? 'bg-slate-900/75 border-slate-700/60' : 'bg-slate-950 border-slate-800'
            }`}
          >
            <button
              type="button"
              onClick={handlePrevMonth}
              title="Previous Month"
              aria-label="Previous Month"
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition ui-tactile cursor-pointer"
            >
              <ChevronLeft className="w-3.5 h-3.5" />
            </button>
            <span className="px-2.5 text-xs font-bold text-slate-100 min-w-[122px] text-center tabular-nums">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>
            <button
              type="button"
              onClick={handleNextMonth}
              title="Next Month"
              aria-label="Next Month"
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition ui-tactile cursor-pointer"
            >
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <button
            type="button"
            onClick={handleJumpToToday}
            title="Jump to Today (Shortcut: T)"
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold transition ui-tactile cursor-pointer ${
              isBento
                ? 'bg-violet-950/60 hover:bg-violet-900/80 border-violet-700/50 text-violet-300 shadow-2xs'
                : 'bg-indigo-950/80 hover:bg-indigo-900 border-indigo-700/60 text-indigo-300'
            }`}
          >
            <span>Today</span>
            <kbd className="hidden xl:inline-block text-[9px] px-1 py-0.2 rounded bg-black/15 dark:bg-white/10 text-current opacity-75 font-mono">
              T
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => {
              setEditingEvent(null);
              setIsEventModalOpen(true);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-white text-xs font-semibold shadow-xs transition ui-tactile cursor-pointer ${
              isBento
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 shadow-md shadow-indigo-500/20'
                : 'bg-indigo-600/90 hover:bg-indigo-500'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Event
          </button>
        </div>
      </div>

      {/* Main Dashboard Layout: Full-Month Matrix on Left, Crisp Day Inspector on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-[1.65fr_1fr] gap-3.5 sm:gap-4 items-start">
        {/* Left Column: Month Calendar Grid */}
        <div className="min-w-0">
          <div
            className={`p-3 rounded-2xl border shadow-lg space-y-2.5 ${
              isBento ? 'bento-card' : 'bg-slate-900/90 border-slate-800'
            }`}
          >
            {/* Compact Inline Legend Bar Tightly Attached Above the Grid */}
            <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-slate-200/80 dark:border-slate-800/80 text-[11px] text-slate-500 dark:text-slate-400">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" />
                  Attended
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-rose-400" />
                  Missed
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-2 h-2 rounded-full bg-indigo-400" />
                  Unmarked
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <BangladeshFlagIcon className="w-3.5 h-2.5" title="Bangladesh Public Holiday" />
                  Holiday
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="w-1 h-2.5 rounded-xs bg-violet-500" />
                  Event
                </span>
              </div>

              <div className="flex items-center gap-3">
                {monthClasses.length === 0 && activeSemester && (
                  <button
                    type="button"
                    onClick={onNavigateToGenerator}
                    className="inline-flex items-center gap-1 text-indigo-500 dark:text-indigo-400 hover:text-indigo-400 dark:hover:text-indigo-300 font-semibold cursor-pointer transition"
                  >
                    <Sparkles className="w-3 h-3" />
                    Generate classes &rarr;
                  </button>
                )}
                <span className="hidden xl:inline-flex items-center gap-1 text-[10px] text-slate-400 dark:text-slate-500">
                  Arrows to move &bull; <kbd className="font-mono">T</kbd> today
                </span>
              </div>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 gap-1.5 text-center">
              {WEEKDAYS.map((wd, i) => (
                <div
                  key={wd}
                  className={`py-1 text-[10px] font-bold tracking-wider uppercase ${
                    i === 0 || i === 5 ? 'text-indigo-500 dark:text-indigo-400' : 'text-slate-500 dark:text-slate-400'
                  }`}
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* Calendar Days Matrix */}
            <div className="grid grid-cols-7 gap-1">
              {calendarDays.map((cell, idx) => {
                const hasClasses = cell.classes.length > 0;
                const hasHoliday = Boolean(cell.holiday);
                const hasEvents = cell.events.length > 0;
                const isSelected = cell.dateString === selectedDate;
                const isToday = cell.isToday;
                const hasMissedClass = cell.classes.some(
                  (cls) => cls.attendanceStatus === 'missed' && cls.status !== 'cancelled'
                );

                // Count classes by status for clean hover summary
                const statusCounts = cell.classes.reduce(
                  (acc, cls) => {
                    if (cls.status === 'cancelled') acc.cancelled++;
                    else if (cls.status === 'holiday') acc.holiday++;
                    else if (cls.attendanceStatus === 'attended') acc.attended++;
                    else if (cls.attendanceStatus === 'missed') acc.missed++;
                    else acc.unmarked++;
                    return acc;
                  },
                  { attended: 0, missed: 0, unmarked: 0, cancelled: 0, holiday: 0 }
                );

                return (
                  <button
                    key={`${cell.dateString}-${idx}`}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateString)}
                    className={`min-h-[66px] xl:min-h-[72px] p-1 rounded-xl overflow-hidden flex flex-col justify-between text-left transition-[transform,background-color,border-color,box-shadow] duration-150 ease-out active:scale-[0.985] relative cursor-pointer border hover:-translate-y-0.5 ${
                      isBento ? 'shadow-2xs' : ''
                    } ${
                      isSelected && hasMissedClass
                        ? 'bg-rose-100/95 dark:bg-rose-950/80 border-rose-500 shadow-md ring-2 ring-rose-500/50'
                        : isSelected && hasEvents
                        ? 'bg-violet-100/90 dark:bg-violet-950/80 border-violet-500 shadow-md ring-2 ring-violet-500/50'
                        : isSelected
                        ? 'bg-indigo-50 dark:bg-indigo-950/75 border-indigo-500 shadow-md ring-2 ring-indigo-500/45'
                        : hasMissedClass
                        ? 'bg-rose-50/90 dark:bg-rose-950/35 border-rose-300 dark:border-rose-700/70 hover:border-rose-400 dark:hover:border-rose-500/80 hover:bg-rose-100/80 dark:hover:bg-rose-950/55'
                        : hasEvents
                        ? 'bg-violet-50/80 dark:bg-violet-950/35 border-[#ddd6fe] dark:border-violet-800/70 hover:border-violet-400 dark:hover:border-violet-500/80 hover:bg-violet-100/65 dark:hover:bg-violet-950/55'
                        : isToday
                        ? 'bg-indigo-50/70 dark:bg-indigo-950/40 border-indigo-400/70 dark:border-indigo-500/65 hover:border-indigo-500'
                        : hasHoliday
                        ? 'bg-amber-50/75 dark:bg-amber-950/20 border-[#fcd34d]/80 hover:border-[#f59e0b] dark:border-amber-900/50 dark:hover:border-amber-700/60 hover:bg-amber-100/60 dark:hover:bg-amber-950/35'
                        : cell.isCurrentMonth
                        ? isBento
                          ? 'bg-white/90 dark:bg-slate-900/65 border-slate-200/90 dark:border-slate-800/65 hover:border-indigo-400/60 dark:hover:border-violet-500/55 hover:bg-slate-50 dark:hover:bg-slate-800/70'
                          : 'bg-white dark:bg-slate-950/70 border-slate-200 dark:border-slate-800/80 hover:border-slate-300 dark:hover:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-900/60'
                        : 'bg-slate-100/60 dark:bg-slate-950/30 border-slate-200/50 dark:border-slate-900/50 opacity-55 hover:opacity-85'
                    }`}
                  >
                    {/* Cell Header: Date Number (Today glowing circle) + Single Clean Right Micro-Indicator */}
                    <div className="flex items-center justify-between gap-1 min-w-0 w-full">
                      {isToday ? (
                        <span
                          className="w-5.5 h-5.5 rounded-full bg-indigo-600 text-white text-[11px] font-bold tabular-nums flex items-center justify-center shadow-sm shadow-indigo-500/40 ring-2 ring-indigo-400/35 shrink-0"
                          title="Today"
                        >
                          {cell.day}
                        </span>
                      ) : (
                        <span
                          className={`text-xs font-semibold tabular-nums leading-tight truncate ${
                            isSelected && hasMissedClass
                              ? 'text-rose-900 dark:text-rose-200 font-bold'
                              : isSelected && hasEvents
                              ? 'text-[#312e81] dark:text-violet-200 font-bold'
                              : isSelected
                              ? 'text-[#1e1b4b] dark:text-indigo-200 font-bold'
                              : hasMissedClass
                              ? 'text-rose-700 dark:text-rose-400 font-bold'
                              : hasEvents
                              ? 'text-[#1e1b4b] dark:text-violet-300 font-semibold dark:font-bold'
                              : hasHoliday
                              ? 'text-[#78350f] dark:text-amber-300 font-semibold dark:font-bold'
                              : cell.isCurrentMonth
                              ? 'text-slate-800 dark:text-slate-200'
                              : 'text-slate-400 dark:text-slate-600'
                          }`}
                        >
                          {cell.day}
                        </span>
                      )}

                      <div className="flex items-center gap-1 shrink-0">
                        {hasMissedClass && (
                          <span
                            className="w-1.5 h-1.5 rounded-full bg-rose-500 ring-2 ring-rose-500/25"
                            title="Class missed on this day"
                          />
                        )}
                        {hasHoliday && (
                          <BangladeshFlagIcon className="w-3.5 h-2.5" title={cell.holiday?.name} />
                        )}
                        {cell.events.length > 1 && (
                          <span
                            className="text-[9px] px-1 rounded-full bg-violet-500/15 dark:bg-violet-500/25 text-violet-700 dark:text-violet-300 font-bold tabular-nums leading-tight"
                            title={`${cell.events.length} events`}
                          >
                            {cell.events.length}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Middle: Slim Left-Accent Pills (Holiday & Readable Events + Glass Hover Preview) */}
                    <div className="space-y-0.5 w-full min-w-0 overflow-hidden my-auto py-0.5">
                      {hasHoliday && cell.holiday && (
                        <div
                          onMouseEnter={(e) => {
                            const rect = e.currentTarget.getBoundingClientRect();
                            setHoverPopover({
                              kind: 'holiday',
                              x: Math.min(window.innerWidth - 150, Math.max(150, rect.left + rect.width / 2)),
                              y: rect.top < 170 ? rect.bottom + 8 : rect.top - 8,
                              placeBelow: rect.top < 170,
                              title: cell.holiday!.name,
                              badge: 'Public Holiday',
                              accentHex: '#f59e0b',
                              detail: cell.holiday!.nameBangla || 'Bangladesh Public Holiday • No attendance required',
                            });
                          }}
                          onMouseLeave={() => setHoverPopover(null)}
                          className="w-full min-w-0 px-1.5 py-0.5 rounded-r border-l-2 border-amber-500 bg-amber-100/85 dark:bg-amber-950/55 text-[#451a03] dark:text-amber-200 text-[11px] font-medium truncate leading-tight tracking-[-0.02em]"
                        >
                          {formatHolidayCellLabel(cell.holiday.name)}
                        </div>
                      )}

                      {hasEvents && (
                        <div className="space-y-0.5 min-w-0">
                          {cell.events.slice(0, hasHoliday ? 1 : 2).map((ev) => {
                            const evCourse =
                              typeof ev.courseId === 'object' && ev.courseId ? ev.courseId : null;
                            const accentHex = getEventAccentHex(ev.eventType, evCourse?.color);
                            const isMultiDaySpan = Boolean(
                              ev.endDateString && ev.endDateString > ev.dateString
                            );
                            const isStart = ev.dateString === cell.dateString;
                            const isEnd = ev.endDateString === cell.dateString;
                            const shortLabel = formatCellEventLabel(ev, evCourse);
                            const timeLabel = ev.startTime
                              ? ev.endTime
                                ? `${ev.startTime} – ${ev.endTime}`
                                : ev.startTime
                              : undefined;

                            let spanShapeClass = 'rounded-r rounded-l-[2px]';
                            if (isMultiDaySpan) {
                              if (isStart) spanShapeClass = 'rounded-l-[2px] rounded-r-none border-r-dashed';
                              else if (isEnd) spanShapeClass = 'rounded-r rounded-l-none border-l-dashed';
                              else spanShapeClass = 'rounded-none border-x-dashed';
                            }

                            return (
                              <div
                                key={ev._id}
                                onMouseEnter={(e) => {
                                  const rect = e.currentTarget.getBoundingClientRect();
                                  setHoverPopover({
                                    kind: 'event',
                                    x: Math.min(
                                      window.innerWidth - 150,
                                      Math.max(150, rect.left + rect.width / 2)
                                    ),
                                    y: rect.top < 170 ? rect.bottom + 8 : rect.top - 8,
                                    placeBelow: rect.top < 170,
                                    title: ev.title,
                                    badge: ev.eventType,
                                    courseCode: evCourse ? getCourseShortName(evCourse) : undefined,
                                    accentHex,
                                    time: timeLabel,
                                    room: ev.room,
                                    detail: isMultiDaySpan
                                      ? `${ev.dateString} → ${ev.endDateString}${
                                          ev.description ? ` • ${ev.description}` : ''
                                        }`
                                      : ev.description,
                                  });
                                }}
                                onMouseLeave={() => setHoverPopover(null)}
                                style={{ borderLeftColor: accentHex }}
                                className={`w-full min-w-0 px-1.5 py-0.5 text-[11px] font-medium leading-tight tracking-[-0.02em] truncate border border-[#ddd6fe] dark:border-violet-800/45 border-l-[3px] bg-violet-100/85 dark:bg-violet-950/75 text-slate-900 dark:text-slate-100 ${spanShapeClass}`}
                              >
                                {shortLabel}
                              </div>
                            );
                          })}
                          {cell.events.length > (hasHoliday ? 1 : 2) && (
                            <span className="text-[8.5px] text-violet-600 dark:text-violet-400 font-semibold leading-none block pl-1">
                              +{cell.events.length - (hasHoliday ? 1 : 2)} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Bottom-Left: Grouped Status-Accurate Class Attendance Dots with Tooltip */}
                    {hasClasses ? (
                      <div
                        className="flex flex-wrap items-center gap-1 pt-0.5 min-h-[10px]"
                        onMouseEnter={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const parts: string[] = [];
                          if (statusCounts.attended) parts.push(`${statusCounts.attended} Attended`);
                          if (statusCounts.missed) parts.push(`${statusCounts.missed} Missed`);
                          if (statusCounts.unmarked) parts.push(`${statusCounts.unmarked} Unmarked`);
                          if (statusCounts.cancelled) parts.push(`${statusCounts.cancelled} Cancelled`);
                          if (statusCounts.holiday) parts.push(`${statusCounts.holiday} Holiday`);
                          setHoverPopover({
                            kind: 'classes',
                            x: Math.min(window.innerWidth - 150, Math.max(150, rect.left + rect.width / 2)),
                            y: rect.top < 170 ? rect.bottom + 8 : rect.top - 8,
                            placeBelow: rect.top < 170,
                            title: parts.join(' • ') || `${cell.classes.length} Classes`,
                            lines: cell.classes.slice(0, 4).map((c) => {
                              const cr = typeof c.courseId === 'object' ? c.courseId : null;
                              const code = cr ? getCourseShortName(cr) : 'Class';
                              const st =
                                c.status === 'cancelled'
                                  ? 'Cancelled'
                                  : c.status === 'holiday'
                                  ? 'Holiday'
                                  : c.attendanceStatus.charAt(0).toUpperCase() + c.attendanceStatus.slice(1);
                              const colorClass =
                                c.status === 'cancelled'
                                  ? 'text-slate-400'
                                  : c.status === 'holiday'
                                  ? 'text-amber-400'
                                  : c.attendanceStatus === 'attended'
                                  ? 'text-emerald-400'
                                  : c.attendanceStatus === 'missed'
                                  ? 'text-rose-400'
                                  : 'text-indigo-400';
                              return {
                                label: `${code} (${c.startTime}) — ${st}`,
                                colorClass,
                              };
                            }),
                          });
                        }}
                        onMouseLeave={() => setHoverPopover(null)}
                      >
                        {cell.classes.slice(0, 4).map((cls) => {
                          const isCancelled = cls.status === 'cancelled';
                          const isHolidayClass = cls.status === 'holiday';

                          return (
                            <span
                              key={cls._id}
                              className={`w-2 h-2 rounded-full ${
                                isCancelled
                                  ? 'bg-slate-400 dark:bg-slate-500 opacity-55 ring-1 ring-rose-400/50'
                                  : isHolidayClass
                                  ? 'bg-amber-400'
                                  : cls.attendanceStatus === 'attended'
                                  ? 'bg-emerald-500 dark:bg-emerald-400'
                                  : cls.attendanceStatus === 'missed'
                                  ? 'bg-rose-500 dark:bg-rose-400'
                                  : 'bg-indigo-500 dark:bg-indigo-400'
                              }`}
                            />
                          );
                        })}
                        {cell.classes.length > 4 && (
                          <span className="text-[9px] text-slate-500 dark:text-slate-400 font-bold tabular-nums">
                            +{cell.classes.length - 4}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="h-2.5" />
                    )}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right Column: Crisp Day Inspector + Upcoming Events */}
        <div className="min-w-0 space-y-3.5">
          {/* 1. Selected Date Inspector */}
          <div
            className={`p-4 rounded-2xl border shadow-lg ${
              isBento ? 'bento-card' : 'bg-slate-900/80 border-slate-800'
            }`}
          >
            <div key={selectedDate} className="day-inspector-enter space-y-3">
              {/* Crisp Single-Line Header */}
              <div className="flex items-center justify-between gap-2 border-b border-slate-200/80 dark:border-slate-800/80 pb-2.5">
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {selectedDateFormatted}
                    </h3>
                    {selectedDateRelativeLabel && (
                      <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-100 dark:bg-indigo-950 border border-[#c7d2fe] dark:border-indigo-700/60 text-indigo-700 dark:text-indigo-300 font-bold uppercase tracking-wider whitespace-nowrap shrink-0">
                        {selectedDateRelativeLabel}
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-slate-500 dark:text-slate-400 tabular-nums mt-0.5">
                    {selectedDayClasses.length} {selectedDayClasses.length === 1 ? 'class' : 'classes'} &bull;{' '}
                    {selectedDayEvents.length} {selectedDayEvents.length === 1 ? 'event' : 'events'}
                  </p>
                </div>
              </div>

              {/* Bangladesh Public Holiday Banner */}
              {selectedDayHoliday && (
                <div className="p-3 rounded-xl bg-amber-50/85 dark:bg-amber-950/40 border border-[#fcd34d]/80 dark:border-amber-800/60 flex items-start gap-2.5">
                  <BangladeshFlagIcon className="w-4.5 h-3 mt-0.5" title={selectedDayHoliday.name} />
                  <div className="space-y-0.5 min-w-0">
                    <h4 className="text-xs font-bold text-[#78350f] dark:text-amber-300">
                      {selectedDayHoliday.name}
                    </h4>
                    <p className="text-[10px] text-[#92400e] dark:text-amber-200/80">
                      Bangladesh Public Holiday &bull; Regular classes not required for attendance.
                    </p>
                  </div>
                </div>
              )}

              {/* Section A: Academic Events */}
              <div className="space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400" />
                    Academic Events
                    {selectedDayEvents.length > 0 && (
                      <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-violet-100 dark:bg-violet-950 border border-[#ddd6fe] dark:border-violet-800 text-violet-700 dark:text-violet-300 font-mono font-semibold tabular-nums">
                        {selectedDayEvents.length}
                      </span>
                    )}
                  </h4>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingEvent(null);
                      setIsEventModalOpen(true);
                    }}
                    className="text-[11px] px-2 py-0.5 rounded-lg text-indigo-600 dark:text-indigo-400 hover:text-indigo-700 dark:hover:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/60 font-medium transition cursor-pointer whitespace-nowrap"
                  >
                    + Add to {selectedDateShortDayLabel}
                  </button>
                </div>

                {selectedDayEvents.length === 0 ? (
                  <div className="p-2.5 rounded-xl bg-slate-50/70 dark:bg-slate-950/40 border border-dashed border-slate-200 dark:border-slate-800 text-center text-[11px] text-slate-500">
                    No quizzes, exams, or events on this date.
                  </div>
                ) : (
                  selectedDayEvents.map((ev) => {
                    const evCourse = typeof ev.courseId === 'object' && ev.courseId ? ev.courseId : null;
                    const isMultiDay = Boolean(ev.endDateString && ev.endDateString > ev.dateString);
                    const accentHex = getEventAccentHex(ev.eventType, evCourse?.color);

                    return (
                      <div
                        key={ev._id}
                        style={{ borderLeftColor: accentHex }}
                        className="p-3 pl-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-950 border border-slate-200/80 dark:border-slate-800/90 border-l-[3px] shadow-2xs space-y-1.5 relative"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] px-1.5 py-0.5 rounded-md font-bold uppercase tracking-wider bg-violet-100 dark:bg-violet-950 border border-[#ddd6fe] dark:border-violet-800 text-violet-700 dark:text-violet-300">
                                {ev.eventType}
                              </span>
                              {isMultiDay && (
                                <span className="text-[10px] px-1.5 py-0.5 rounded-md font-medium bg-indigo-100 dark:bg-indigo-950/80 border border-[#c7d2fe] dark:border-indigo-700/60 text-indigo-700 dark:text-indigo-300 flex items-center gap-1 font-mono tabular-nums">
                                  <CalendarIcon className="w-3 h-3 text-indigo-500 dark:text-indigo-400" />
                                  {ev.dateString} &rarr; {ev.endDateString}
                                </span>
                              )}
                              {evCourse ? (
                                <span className="font-mono font-bold text-xs text-slate-800 dark:text-slate-200">
                                  {getCourseShortName(evCourse)}
                                </span>
                              ) : (
                                <span className="text-[11px] text-slate-500 dark:text-slate-400 italic">General</span>
                              )}
                            </div>
                            <h5 className="text-xs font-bold text-slate-900 dark:text-slate-100 pt-1">
                              {ev.title}
                            </h5>
                          </div>

                          <div className="flex items-center gap-0.5 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingEvent(ev);
                                setIsEventModalOpen(true);
                              }}
                              className="p-1 rounded-lg hover:bg-slate-200/70 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400 hover:text-slate-800 dark:hover:text-slate-200 transition cursor-pointer"
                              title="Edit Event"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                            </button>
                            <button
                              type="button"
                              onClick={() => deleteEventMutation.mutate(ev._id)}
                              disabled={deleteEventMutation.isPending}
                              className="p-1 rounded-lg hover:bg-rose-100 dark:hover:bg-rose-950/60 text-slate-500 dark:text-slate-400 hover:text-rose-600 dark:hover:text-rose-300 transition cursor-pointer"
                              title="Delete Event"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>

                        {/* Event Details */}
                        {(ev.startTime || ev.room) && (
                          <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                            {ev.startTime && (
                              <span className="flex items-center gap-1">
                                <Clock className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                                {ev.startTime} {ev.endTime ? `– ${ev.endTime}` : ''}
                              </span>
                            )}
                            {ev.room && (
                              <span className="flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                                {ev.room}
                              </span>
                            )}
                          </div>
                        )}

                        {ev.description && (
                          <p className="text-[11px] text-slate-600 dark:text-slate-300/90 whitespace-pre-wrap pt-1 border-t border-slate-200/80 dark:border-slate-900">
                            {ev.description}
                          </p>
                        )}
                      </div>
                    );
                  })
                )}
              </div>

              {/* Section B: Daily Classes */}
              <div className="space-y-2 pt-2.5 border-t border-slate-200/80 dark:border-slate-800">
                <h4 className="text-[11px] font-bold text-slate-600 dark:text-slate-300 uppercase tracking-wider flex items-center justify-between">
                  <span>Classes</span>
                  <span className="text-[10px] text-slate-500 font-normal tabular-nums">
                    {selectedDayClasses.length} scheduled
                  </span>
                </h4>

                {selectedDayClasses.length === 0 ? (
                  <div className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-950/50 border border-dashed border-slate-200 dark:border-slate-800 text-center text-[11px] text-slate-500">
                    No classes scheduled on this date.
                  </div>
                ) : (
                  selectedDayClasses.map((cls) => {
                    const course = typeof cls.courseId === 'object' ? cls.courseId : null;
                    const isAttended = cls.attendanceStatus === 'attended';
                    const isMissed = cls.attendanceStatus === 'missed';
                    const isUnmarked = cls.attendanceStatus === 'unmarked';
                    const isCancelled = cls.status === 'cancelled';
                    const isHoliday = cls.status === 'holiday';

                    return (
                      <div
                        key={cls._id}
                        style={{
                          borderLeftColor: isCancelled
                            ? '#f43f5e'
                            : isHoliday
                            ? '#f59e0b'
                            : course?.color || '#6366f1',
                        }}
                        className={`p-3 pl-3.5 rounded-xl bg-slate-50/80 dark:bg-slate-950 border border-l-[3px] shadow-2xs space-y-2 relative transition ${
                          isCancelled
                            ? 'border-rose-300 dark:border-rose-900/50 opacity-85'
                            : isHoliday
                            ? 'border-amber-300 dark:border-amber-900/50'
                            : 'border-slate-200/80 dark:border-slate-800/90'
                        }`}
                      >
                        {/* Header */}
                        <div className="space-y-1">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5">
                                <span
                                  className={`font-mono font-bold text-xs sm:text-sm ${
                                    isCancelled
                                      ? 'line-through text-slate-400'
                                      : 'text-slate-900 dark:text-slate-100'
                                  }`}
                                >
                                  {course ? getCourseShortName(course) : 'CLASS'}
                                </span>
                                <span className="text-[10px] px-1.5 py-0.2 rounded bg-slate-200/70 dark:bg-slate-900 border border-slate-300/70 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-medium">
                                  {cls.type}
                                </span>
                              </div>
                              <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300 truncate">
                                {course?.courseName || 'Academic Session'}
                              </h4>
                            </div>

                            {/* Lifecycle / Attendance Badge */}
                            <span
                              className={`text-[10px] px-2 py-0.5 rounded-md font-bold uppercase tracking-wider border shrink-0 ${
                                isCancelled
                                  ? 'bg-rose-100 dark:bg-rose-950/80 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                                  : isHoliday
                                  ? 'bg-amber-100 dark:bg-amber-950/80 border-amber-300 dark:border-amber-800 text-amber-700 dark:text-amber-300'
                                  : isAttended
                                  ? 'bg-emerald-100 dark:bg-emerald-950/80 border-emerald-300 dark:border-emerald-800 text-emerald-700 dark:text-emerald-300'
                                  : isMissed
                                  ? 'bg-rose-100 dark:bg-rose-950/80 border-rose-300 dark:border-rose-800 text-rose-700 dark:text-rose-300'
                                  : 'bg-slate-200/70 dark:bg-slate-900 border-slate-300 dark:border-slate-800 text-slate-600 dark:text-slate-400'
                              }`}
                            >
                              {isCancelled
                                ? 'Cancelled'
                                : isHoliday
                                ? 'Holiday'
                                : cls.attendanceStatus}
                            </span>
                          </div>

                          {isCancelled && cls.cancellationReason && (
                            <p className="text-[11px] text-rose-600 dark:text-rose-300/90 italic pt-0.5">
                              Reason: {cls.cancellationReason}
                            </p>
                          )}

                          {isHoliday && cls.holidayName && (
                            <p className="text-[11px] text-amber-700 dark:text-amber-300/90 font-medium pt-0.5">
                              {cls.holidayName}
                            </p>
                          )}

                          {/* Time & Room */}
                          <div className="flex flex-wrap items-center gap-3 pt-0.5 text-[11px] text-slate-600 dark:text-slate-400 tabular-nums">
                            <span className="flex items-center gap-1 font-semibold text-slate-800 dark:text-slate-200">
                              <Clock className="w-3 h-3 text-indigo-500 dark:text-indigo-400" />
                              {cls.startTime} &ndash; {cls.endTime}
                            </span>
                            {cls.room && (
                              <span className="flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                                {cls.room}
                              </span>
                            )}
                            {course?.instructor && (
                              <span className="flex items-center gap-1">
                                <User className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                                {course.instructor}
                              </span>
                            )}
                          </div>

                          {/* Topic / Notes preview */}
                          {(cls.topic || cls.notes || cls.hasHomework) && (
                            <div className="pt-1.5 border-t border-slate-200/70 dark:border-slate-900/80 space-y-1 text-xs">
                              {cls.topic && (
                                <div className="flex items-center gap-1.5 text-indigo-700 dark:text-indigo-300 font-semibold text-[11px]">
                                  <BookOpen className="w-3 h-3 text-indigo-500 dark:text-indigo-400 shrink-0" />
                                  <span className="truncate">Topic: {cls.topic}</span>
                                </div>
                              )}
                              {cls.hasHomework && (
                                <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950/60 border border-[#fcd34d]/80 dark:border-amber-800/60 text-[#78350f] dark:text-amber-300 text-[10px] font-medium">
                                  <CheckSquare className="w-3 h-3 shrink-0" />
                                  Homework Assigned
                                </div>
                              )}
                            </div>
                          )}
                        </div>

                        {/* Compact Action Footer & Segmented Attendance Bar */}
                        <div className="pt-2 border-t border-slate-200/80 dark:border-slate-900 flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => setEditingNotesInstance(cls)}
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-200 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 border border-slate-200 dark:border-slate-800 ui-tactile cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                              {cls.topic || cls.notes ? 'Edit Notes' : '+ Notes'}
                            </button>

                            {isCancelled ? (
                              <button
                                type="button"
                                onClick={() =>
                                  statusMutation.mutate({ id: cls._id, status: 'scheduled' })
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-semibold text-indigo-700 dark:text-indigo-300 bg-indigo-50 dark:bg-indigo-950/80 hover:bg-indigo-100 dark:hover:bg-indigo-900 border border-[#c7d2fe] dark:border-indigo-700/60 ui-tactile cursor-pointer"
                              >
                                <RotateCcw className="w-3 h-3" />
                                Restore
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() =>
                                  statusMutation.mutate({
                                    id: cls._id,
                                    status: 'cancelled',
                                    cancellationReason: 'Class cancelled by instructor',
                                  })
                                }
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-medium text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 bg-white dark:bg-slate-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 border border-slate-200 dark:border-slate-800 ui-tactile cursor-pointer"
                              >
                                <XCircle className="w-3 h-3" />
                                Cancel
                              </button>
                            )}
                          </div>

                          {/* Unified Segmented Attendance Control */}
                          {isCancelled || isHoliday ? (
                            <span className="text-[10px] text-slate-500 italic">
                              Attendance Not Required
                            </span>
                          ) : (
                            <div
                              role="group"
                              aria-label="Attendance controls"
                              className="inline-flex items-center p-0.5 rounded-lg bg-slate-200/70 dark:bg-slate-900 border border-slate-300/80 dark:border-slate-800"
                            >
                              <button
                                type="button"
                                onClick={() =>
                                  attendanceMutation.mutate({ id: cls._id, status: 'attended' })
                                }
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition ui-tactile cursor-pointer ${
                                  isAttended
                                    ? 'bg-emerald-600 text-white shadow-xs'
                                    : 'text-slate-600 dark:text-slate-400 hover:text-emerald-700 dark:hover:text-emerald-300'
                                }`}
                              >
                                <CheckCircle2 className="w-3 h-3" />
                                Attended
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  attendanceMutation.mutate({ id: cls._id, status: 'missed' })
                                }
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] font-semibold transition ui-tactile cursor-pointer ${
                                  isMissed
                                    ? 'bg-rose-600 text-white shadow-xs'
                                    : 'text-slate-600 dark:text-slate-400 hover:text-rose-700 dark:hover:text-rose-300'
                                }`}
                              >
                                <XCircle className="w-3 h-3" />
                                Missed
                              </button>

                              <button
                                type="button"
                                onClick={() =>
                                  attendanceMutation.mutate({ id: cls._id, status: 'unmarked' })
                                }
                                className={`px-2 py-1 rounded-md text-[11px] font-medium transition ui-tactile cursor-pointer ${
                                  isUnmarked
                                    ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-slate-100 shadow-2xs'
                                    : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                                }`}
                              >
                                Reset
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>
          </div>

          {/* 2. Next Upcoming Events Widget */}
          <div
            className={`p-4 rounded-2xl border shadow-lg space-y-2.5 ${
              isBento ? 'bento-card' : 'bg-slate-900/80 border-slate-800'
            }`}
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-3.5 h-3.5 text-violet-500 dark:text-violet-400" />
                <h3 className="text-[11px] font-bold text-slate-700 dark:text-slate-300 uppercase tracking-wider">
                  Next Upcoming Events
                </h3>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                Next 14 Days
              </span>
            </div>

            {upcomingItems.length === 0 ? (
              <div className="p-3 rounded-xl bg-slate-50/70 dark:bg-slate-950/40 border border-dashed border-slate-200 dark:border-slate-800/80 text-center space-y-1.5">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  No upcoming events or holidays in the next 14 days.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingEvent(null);
                    setIsEventModalOpen(true);
                  }}
                  className="text-[11px] font-semibold text-indigo-600 dark:text-indigo-400 hover:text-indigo-500 dark:hover:text-indigo-300 transition cursor-pointer"
                >
                  + Add Class Test, Quiz or Exam
                </button>
              </div>
            ) : (
              <div className="space-y-1.5 max-h-[300px] overflow-y-auto pr-1 pb-4 [mask-image:linear-gradient(to_bottom,black_84%,transparent_100%)] [-webkit-mask-image:linear-gradient(to_bottom,black_84%,transparent_100%)]">
                {upcomingItems.map((item) => {
                  const isSelected = item.dateString === selectedDate;
                  const isHoliday = item.type === 'holiday';

                  let badgeClasses =
                    'bg-violet-100 dark:bg-violet-950/80 border-[#ddd6fe] dark:border-violet-800 text-violet-700 dark:text-violet-300';
                  if (isHoliday) {
                    badgeClasses =
                      'bg-amber-100 dark:bg-amber-950/80 border-[#fde68a] dark:border-amber-800 text-[#78350f] dark:text-amber-300';
                  } else if (item.subType === 'Class Test' || item.subType === 'Quiz') {
                    badgeClasses =
                      'bg-purple-100 dark:bg-purple-950/80 border-[#e9d5ff] dark:border-purple-700 text-purple-700 dark:text-purple-300';
                  } else if (item.subType === 'Final Exam') {
                    badgeClasses =
                      'bg-rose-100 dark:bg-rose-950/80 border-[#fecdd3] dark:border-rose-800 text-rose-700 dark:text-rose-300';
                  } else if (
                    item.subType === 'Assignment' ||
                    item.subType === 'Project Submission'
                  ) {
                    badgeClasses =
                      'bg-blue-100 dark:bg-blue-950/80 border-[#bfdbfe] dark:border-blue-800 text-blue-700 dark:text-blue-300';
                  }

                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        setSelectedDate(item.dateString);
                        const [y, m] = item.dateString.split('-').map(Number);
                        setViewYear(y);
                        setViewMonth(m - 1);
                      }}
                      className={`p-2.5 rounded-xl border transition flex items-start justify-between gap-2.5 cursor-pointer group ${
                        isSelected
                          ? 'bg-indigo-50/90 dark:bg-indigo-950/60 border-indigo-400 dark:border-indigo-500 shadow-xs text-slate-900 dark:text-slate-100'
                          : 'bg-slate-50/80 dark:bg-slate-950 hover:bg-slate-100 dark:hover:bg-slate-900 border-slate-200/80 dark:border-slate-800/80 text-slate-700 dark:text-slate-300'
                      }`}
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider border ${badgeClasses}`}
                          >
                            {isHoliday ? (
                              <span className="inline-flex items-center gap-1">
                                <BangladeshFlagIcon
                                  className="w-3 h-2"
                                  title="Bangladesh Public Holiday"
                                />
                                Holiday
                              </span>
                            ) : (
                              item.subType
                            )}
                          </span>
                          {item.courseCode && (
                            <span
                              className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200"
                              style={
                                item.courseColor
                                  ? { borderColor: `${item.courseColor}55`, color: item.courseColor }
                                  : undefined
                              }
                            >
                              {item.courseCode}
                            </span>
                          )}
                          <span className="text-[10px] text-slate-500 font-mono tabular-nums">
                            {item.endDateString && item.endDateString > item.dateString
                              ? `${item.dateString} → ${item.endDateString}`
                              : item.dateString}
                          </span>
                        </div>
                        <h4 className="text-xs font-semibold text-slate-900 dark:text-slate-200 group-hover:text-indigo-600 dark:group-hover:text-indigo-300 transition truncate">
                          {item.title}
                        </h4>
                        {(item.time || item.room || item.description) && (
                          <div className="flex flex-wrap items-center gap-2.5 text-[10px] text-slate-500 dark:text-slate-400 tabular-nums">
                            {item.time && (
                              <span className="flex items-center gap-1 font-mono">
                                <Clock className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                                {item.time}
                              </span>
                            )}
                            {item.room && (
                              <span className="flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-slate-400 dark:text-slate-500" />
                                {item.room}
                              </span>
                            )}
                            {item.description && !item.time && !item.room && (
                              <span className="truncate max-w-[200px] text-slate-500 italic">
                                {item.description}
                              </span>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex items-center self-center shrink-0">
                        <ArrowRight className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 group-hover:text-indigo-500 dark:group-hover:text-indigo-400 group-hover:translate-x-0.5 transition" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Glassmorphic Hover Tooltip/Popover Portal (Never Clipped by Cell Overflow) */}
      {hoverPopover &&
        createPortal(
          <div
            role="tooltip"
            style={{
              left: `${hoverPopover.x}px`,
              top: `${hoverPopover.y}px`,
              transform: `translate(-50%, ${hoverPopover.placeBelow ? '0%' : '-100%'})`,
            }}
            className="fixed z-[95] pointer-events-none w-max max-w-[265px] animate-in fade-in duration-100"
          >
            <div
              style={
                hoverPopover.accentHex
                  ? { borderLeftColor: hoverPopover.accentHex }
                  : undefined
              }
              className={`px-3 py-2 rounded-xl bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border border-slate-200 dark:border-slate-700/80 shadow-xl space-y-1 ${
                hoverPopover.accentHex ? 'border-l-[3px]' : ''
              }`}
            >
              {(hoverPopover.badge || hoverPopover.courseCode) && (
                <div className="flex items-center gap-1.5">
                  {hoverPopover.badge && (
                    <span className="text-[9px] px-1.5 py-0.2 rounded font-bold uppercase tracking-wider bg-violet-100 dark:bg-violet-950/90 text-violet-700 dark:text-violet-300 border border-[#ddd6fe] dark:border-violet-800/70">
                      {hoverPopover.badge}
                    </span>
                  )}
                  {hoverPopover.courseCode && (
                    <span className="text-[10px] font-mono font-bold text-slate-700 dark:text-slate-200">
                      {hoverPopover.courseCode}
                    </span>
                  )}
                </div>
              )}

              <p className="text-xs font-semibold text-slate-900 dark:text-slate-100 leading-snug">
                {hoverPopover.title}
              </p>

              {(hoverPopover.time || hoverPopover.room) && (
                <div className="flex flex-wrap items-center gap-2.5 text-[10px] text-slate-600 dark:text-slate-300 tabular-nums">
                  {hoverPopover.time && (
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-2.5 h-2.5 text-indigo-500 dark:text-indigo-400" />
                      {hoverPopover.time}
                    </span>
                  )}
                  {hoverPopover.room && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-2.5 h-2.5 text-indigo-500 dark:text-indigo-400" />
                      {hoverPopover.room}
                    </span>
                  )}
                </div>
              )}

              {hoverPopover.detail && (
                <p className="text-[10px] text-slate-600 dark:text-slate-400 leading-snug line-clamp-2">
                  {hoverPopover.detail}
                </p>
              )}

              {hoverPopover.lines && hoverPopover.lines.length > 0 && (
                <div className="pt-0.5 space-y-0.5 border-t border-slate-200/80 dark:border-slate-800">
                  {hoverPopover.lines.map((line, i) => (
                    <p key={i} className={`text-[10px] font-medium tabular-nums ${line.colorClass}`}>
                      {line.label}
                    </p>
                  ))}
                </div>
              )}
            </div>
          </div>,
          document.body
        )}

      {/* Class Notes Modal */}
      <ClassNotesModal
        instance={editingNotesInstance}
        isOpen={Boolean(editingNotesInstance)}
        onClose={() => setEditingNotesInstance(null)}
      />

      {/* Academic Event Modal */}
      <AcademicEventModal
        event={editingEvent}
        isOpen={isEventModalOpen}
        onClose={() => {
          setIsEventModalOpen(false);
          setEditingEvent(null);
        }}
        defaultDate={selectedDate}
        semesterId={activeSemester?._id || ''}
        courses={courses}
      />
    </div>
  );
};
