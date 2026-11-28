import React, { useState, useMemo } from 'react';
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

  // Automatically jump viewYear/viewMonth to the semester date range when viewing previous or future semesters
  React.useEffect(() => {
    if (activeSemester?.startDate && activeSemester?.endDate) {
      const start = new Date(activeSemester.startDate);
      const end = new Date(activeSemester.endDate);
      const today = new Date();

      if (today >= start && today <= end) {
        setViewYear(today.getFullYear());
        setViewMonth(today.getMonth());
        setSelectedDate(getTodayDateString());
      } else {
        setViewYear(start.getFullYear());
        setViewMonth(start.getMonth());
        setSelectedDate(activeSemester.startDate.split('T')[0]);
      }
    }
  }, [activeSemester?._id, activeSemester?.startDate, activeSemester?.endDate]);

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

  // Formatted date string for selected date
  const selectedDateFormatted = useMemo(() => {
    if (!selectedDate) return '';
    const [y, m, d] = selectedDate.split('-').map(Number);
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString('en-US', {
      weekday: 'long',
      month: 'long',
      day: 'numeric',
      year: 'numeric',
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
    if (viewMonth === 0) {
      setViewMonth(11);
      setViewYear((prev) => prev - 1);
    } else {
      setViewMonth((prev) => prev - 1);
    }
  };

  const handleNextMonth = () => {
    if (viewMonth === 11) {
      setViewMonth(0);
      setViewYear((prev) => prev + 1);
    } else {
      setViewMonth((prev) => prev + 1);
    }
  };

  const handleJumpToToday = () => {
    const today = new Date();
    setViewYear(today.getFullYear());
    setViewMonth(today.getMonth());
    setSelectedDate(todayString);
  };

  return (
    <div className="space-y-4 sm:space-y-5">
      {/* Claim Success Feedback Notification */}
      {claimSuccessMessage && (
        <div className="p-4 rounded-2xl bg-emerald-950/70 border border-emerald-800/80 flex items-center justify-between gap-3 text-xs text-emerald-200 animate-in fade-in">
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

      {/* Top Filter Bar: Semester Switcher, Course Filter & Month Controls */}
      <div className={`p-3 sm:p-4 rounded-2xl border shadow-md flex flex-wrap items-center justify-between gap-3 sm:gap-4 ${
        isBento ? 'bento-card' : 'bg-slate-900/90 border-slate-800 backdrop-blur-md'
      }`}>
        {/* Left: Filters */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Semester Selector */}
          {semesters.length > 0 ? (
            <div className="flex items-center gap-2">
              <Layers className="w-4 h-4 text-indigo-400 shrink-0" />
              <select
                value={activeSemester?._id || ''}
                onChange={(e) => onSelectSemester(e.target.value || null)}
                className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 text-xs font-semibold focus:outline-hidden focus:border-indigo-500 transition cursor-pointer"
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
              <span className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-400 text-xs font-medium flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-indigo-400" />
                No Semester Configured
              </span>
              <button
                type="button"
                onClick={onNavigateToSetup}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600/90 hover:bg-indigo-500 text-white text-xs font-semibold shadow-xs transition cursor-pointer"
              >
                <Plus className="w-3.5 h-3.5" />
                Setup Semester
              </button>
            </div>
          )}

          {/* Course Filter (only shown if active semester has courses) */}
          {courses.length > 0 && (
            <div className="flex items-center gap-2">
              <Filter className="w-4 h-4 text-slate-400 shrink-0" />
              <select
                value={selectedCourseId}
                onChange={(e) => setSelectedCourseId(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-slate-950 border border-slate-800 text-slate-200 text-xs focus:outline-hidden focus:border-indigo-500 transition cursor-pointer"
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
        </div>

        {/* Right: Month Controls, Jump to Today, & Add Event Action */}
        <div className="flex items-center gap-2">
          {/* Add Academic Event button */}
          <button
            onClick={() => {
              setEditingEvent(null);
              setIsEventModalOpen(true);
            }}
            className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-white text-xs font-semibold shadow-xs transition cursor-pointer ${
              isBento
                ? 'bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 shadow-md shadow-indigo-500/20'
                : 'bg-indigo-600/90 hover:bg-indigo-500'
            }`}
          >
            <Plus className="w-3.5 h-3.5" />
            Add Event
          </button>

          <div className={`flex items-center rounded-xl border p-0.5 ${
            isBento
              ? 'bg-slate-900/60 border-slate-700/60 backdrop-blur-md'
              : 'bg-slate-950 border-slate-800'
          }`}>
            <button
              onClick={handlePrevMonth}
              title="Previous Month"
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <span className="px-3 text-xs font-bold text-slate-200 min-w-[130px] text-center">
              {MONTH_NAMES[viewMonth]} {viewYear}
            </span>
            <button
              onClick={handleNextMonth}
              title="Next Month"
              className="p-1.5 rounded-lg hover:bg-slate-800 text-slate-400 hover:text-slate-200 transition cursor-pointer"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </div>

          <button
            onClick={handleJumpToToday}
            className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition cursor-pointer ${
              isBento
                ? 'bg-violet-950/60 hover:bg-violet-900/80 border-violet-700/50 text-violet-300 shadow-2xs'
                : 'bg-indigo-950/80 hover:bg-indigo-900 border-indigo-700/60 text-indigo-300'
            }`}
          >
            Today
          </button>
        </div>
      </div>

      {/* Main Dashboard Layout: Calendar on Left, Day Details & Widgets on Right */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 sm:gap-5">
        {/* Left Column (7 cols): Month Calendar Grid */}
        <div className="lg:col-span-7 space-y-4">
          <div className={`p-5 rounded-2xl border shadow-lg space-y-4 ${
            isBento ? 'bento-card' : 'bg-slate-900/80 border-slate-800 backdrop-blur-md'
          }`}>
            {/* Calendar Header with Quick Summary */}
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-800/80 pb-3">
              <div>
                <h3 className="text-base font-bold text-slate-100 flex items-center gap-2">
                  <CalendarIcon className="w-4 h-4 text-indigo-400" />
                  {MONTH_NAMES[viewMonth]} {viewYear}
                </h3>
                <p className="text-[11px] text-slate-400">
                  Click any date to inspect classes, holidays, and academic events.
                </p>
              </div>

              {/* Month Quick Metric Pill */}
              <div className={`flex flex-wrap items-center gap-2 text-[11px] px-3 py-1 rounded-xl border ${
                isBento
                  ? 'bg-slate-950/80 border-slate-700/60 backdrop-blur-md shadow-2xs'
                  : 'bg-slate-950 border-slate-800'
              }`}>
                <span className="text-slate-400">Classes:</span>
                <span className="font-bold text-indigo-300">{monthStats.total}</span>
                {monthStats.total > 0 && (
                  <>
                    <span className="text-slate-600">&bull;</span>
                    <span className="text-emerald-400 font-semibold">{monthStats.rate}% Attended</span>
                  </>
                )}
                {monthStats.holiday > 0 && (
                  <>
                    <span className="text-slate-600">&bull;</span>
                    <span className="text-amber-400 font-medium">{monthStats.holiday} Holiday</span>
                  </>
                )}
                {monthStats.cancelled > 0 && (
                  <>
                    <span className="text-slate-600">&bull;</span>
                    <span className="text-rose-400 font-medium">{monthStats.cancelled} Cancelled</span>
                  </>
                )}
              </div>
            </div>

            {/* Weekday Header */}
            <div className="grid grid-cols-7 gap-1 text-center">
              {WEEKDAYS.map((wd, i) => (
                <div
                  key={wd}
                  className={`py-1.5 text-[11px] font-bold tracking-wider uppercase ${
                    i === 0 || i === 5 ? 'text-indigo-400' : 'text-slate-400'
                  }`}
                >
                  {wd}
                </div>
              ))}
            </div>

            {/* Calendar Days Matrix */}
            <div className="grid grid-cols-7 gap-1.5">
              {calendarDays.map((cell, idx) => {
                const hasClasses = cell.classes.length > 0;
                const hasHoliday = Boolean(cell.holiday);
                const hasEvents = cell.events.length > 0;
                const isSelected = cell.dateString === selectedDate;
                const isToday = cell.isToday;
                const hasMissedClass = cell.classes.some(
                  (cls) => cls.attendanceStatus === 'missed' && cls.status !== 'cancelled'
                );

                return (
                  <button
                    key={`${cell.dateString}-${idx}`}
                    type="button"
                    onClick={() => setSelectedDate(cell.dateString)}
                    className={`min-h-[76px] sm:min-h-[86px] p-2 rounded-xl flex flex-col justify-between text-left transition relative cursor-pointer border ${
                      isBento ? 'hover:scale-[1.02] shadow-2xs backdrop-blur-md' : ''
                    } ${
                      isSelected && hasMissedClass
                        ? 'bg-rose-950/90 dark:bg-rose-950/90 bg-rose-100 border-rose-500 shadow-md ring-2 ring-rose-500/60'
                        : isSelected && hasEvents
                        ? 'bg-violet-950/90 border-violet-500 shadow-md ring-2 ring-violet-500/60'
                        : isSelected
                        ? 'bg-indigo-950/80 border-indigo-500 shadow-md ring-2 ring-indigo-500/40'
                        : hasMissedClass
                        ? 'bg-rose-950/40 dark:bg-rose-950/40 bg-rose-50/95 border-rose-500/80 dark:border-rose-600/80 shadow-xs ring-1 ring-rose-500/30 hover:bg-rose-950/60 dark:hover:bg-rose-950/60 hover:bg-rose-100'
                        : hasEvents
                        ? 'bg-violet-950/40 border-violet-700/70 hover:border-violet-500/90 hover:bg-violet-950/60 ring-1 ring-violet-500/30 shadow-xs'
                        : isToday
                        ? isBento
                          ? 'bg-indigo-950/50 border-indigo-500/70 shadow-xs ring-1 ring-indigo-500/40'
                          : 'bg-slate-900 border-indigo-600/70 shadow-xs'
                        : hasHoliday
                        ? 'bg-amber-950/20 border-amber-900/50 hover:bg-amber-950/40'
                        : cell.isCurrentMonth
                        ? isBento
                          ? 'bg-slate-900/50 border-slate-800/60 hover:border-violet-500/50 hover:bg-slate-800/60 backdrop-blur-md'
                          : 'bg-slate-950/70 border-slate-800/80 hover:border-slate-700 hover:bg-slate-900/60'
                        : 'bg-slate-950/30 border-slate-900/50 opacity-40 hover:opacity-75'
                    }`}
                  >
                    {/* Top Row: Day Number & Today/Holiday/Missed/Event Tag */}
                    <div className="flex items-center justify-between w-full">
                      <span
                        className={`text-xs font-bold ${
                          isSelected && hasMissedClass
                            ? 'text-rose-200 dark:text-rose-200 text-rose-900'
                            : isSelected && hasEvents
                            ? 'text-violet-200'
                            : isSelected
                            ? 'text-indigo-200'
                            : hasMissedClass
                            ? 'text-rose-600 dark:text-rose-400 font-extrabold'
                            : isToday
                            ? 'text-indigo-400 font-extrabold'
                            : hasEvents
                            ? 'text-violet-300 font-extrabold'
                            : hasHoliday
                            ? 'text-amber-300 font-bold'
                            : cell.isCurrentMonth
                            ? 'text-slate-200'
                            : 'text-slate-600'
                        }`}
                      >
                        {cell.day}
                      </span>

                      <div className="flex items-center gap-1">
                        {hasMissedClass && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-rose-600 text-white font-bold tracking-tight shadow-xs">
                            MISSED
                          </span>
                        )}
                        {hasHoliday && (
                          <span className="text-[10px]" title={cell.holiday?.name}>
                            🇧🇩
                          </span>
                        )}
                        {hasEvents && (
                          <span
                            className="text-[9px] px-1 py-0.2 rounded bg-violet-600 text-white font-bold tracking-tight shadow-xs"
                            title={`${cell.events.length} Event(s)`}
                          >
                            EVENT{cell.events.length > 1 ? ` ${cell.events.length}` : ''}
                          </span>
                        )}
                        {isToday && (
                          <span className="text-[9px] px-1 py-0.2 rounded bg-indigo-600 text-white font-bold tracking-tight">
                            TODAY
                          </span>
                        )}
                      </div>
                    </div>

                    {/* Middle: Holiday or Event mini pills (supports continuous multi-day spanning) */}
                    <div className="space-y-0.5 w-full overflow-hidden my-auto py-0.5">
                      {hasHoliday && (
                        <div className="text-[9px] text-amber-300/90 font-medium truncate leading-tight">
                          {cell.holiday?.name.split(' ')[0]}
                        </div>
                      )}

                      {hasEvents && (
                        <div className="space-y-0.5">
                          {cell.events.slice(0, 2).map((ev) => {
                            const isMultiDaySpan = Boolean(ev.endDateString && ev.endDateString > ev.dateString);
                            const isStart = ev.dateString === cell.dateString;
                            const isEnd = ev.endDateString === cell.dateString;

                            let borderClass = 'border-violet-700/60 rounded-md';
                            if (isMultiDaySpan) {
                              if (isStart) {
                                borderClass = 'border-violet-600 border-r-dashed rounded-l-md rounded-r-none';
                              } else if (isEnd) {
                                borderClass = 'border-violet-600 border-l-dashed rounded-r-md rounded-l-none';
                              } else {
                                borderClass = 'border-violet-600/70 border-x-dashed rounded-none';
                              }
                            }

                            return (
                              <div
                                key={ev._id}
                                title={`${ev.title} (${ev.eventType})${
                                  isMultiDaySpan ? ` [${ev.dateString} to ${ev.endDateString}]` : ''
                                }`}
                                className={`text-[9px] px-1 py-0.2 font-medium truncate flex items-center gap-0.5 bg-violet-950/90 border text-violet-200 shadow-xs ${borderClass}`}
                              >
                                {isMultiDaySpan && isStart && (
                                  <span className="text-[8px] text-violet-400 font-bold shrink-0">▶</span>
                                )}
                                <span className="truncate">{ev.title}</span>
                                {isMultiDaySpan && isEnd && (
                                  <span className="text-[8px] text-violet-400 font-bold shrink-0">◀</span>
                                )}
                              </div>
                            );
                          })}
                          {cell.events.length > 2 && (
                            <span className="text-[8px] text-violet-400 font-bold leading-none block">
                              +{cell.events.length - 2} more
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Bottom: Class Indicator Dots */}
                    {hasClasses ? (
                      <div className="flex flex-wrap items-center gap-1 pt-1">
                        {cell.classes.slice(0, 3).map((cls) => {
                          const course = typeof cls.courseId === 'object' ? cls.courseId : null;
                          const isCancelled = cls.status === 'cancelled';
                          const isHolidayClass = cls.status === 'holiday';

                          return (
                            <span
                              key={cls._id}
                              className={`w-2 h-2 rounded-full transition ${
                                isCancelled
                                  ? 'bg-rose-500 opacity-40'
                                  : isHolidayClass
                                  ? 'bg-amber-400'
                                  : cls.attendanceStatus === 'attended'
                                  ? 'bg-emerald-400'
                                  : cls.attendanceStatus === 'missed'
                                  ? 'bg-rose-400'
                                  : 'bg-indigo-400'
                              }`}
                              style={
                                !isCancelled && !isHolidayClass && course?.color
                                  ? { backgroundColor: course.color }
                                  : undefined
                              }
                              title={`${course ? getCourseShortName(course) : 'Class'}: ${
                                isCancelled ? 'Cancelled' : isHolidayClass ? 'Holiday' : cls.attendanceStatus
                              }`}
                            />
                          );
                        })}
                        {cell.classes.length > 3 && (
                          <span className="text-[9px] text-slate-400 font-bold">
                            +{cell.classes.length - 3}
                          </span>
                        )}
                      </div>
                    ) : (
                      <div className="h-2" />
                    )}
                  </button>
                );
              })}
            </div>

            {/* Matrix Legend */}
            <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between text-[11px] text-slate-400 gap-2">
              <div className="flex flex-wrap items-center gap-3">
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-emerald-400" /> Attended
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-rose-400" /> Missed
                </span>
                <span className="flex items-center gap-1">
                  <span className="w-2 h-2 rounded-full bg-indigo-400" /> Unmarked
                </span>
                <span className="flex items-center gap-1">
                  <span className="text-xs">🇧🇩</span> Holiday
                </span>
                <span className="flex items-center gap-1.5">
                  <span className="w-3 h-2 rounded-xs bg-violet-600/70 border border-violet-400" /> Academic Event
                </span>
              </div>

              {monthClasses.length === 0 && activeSemester && (
                <button
                  type="button"
                  onClick={onNavigateToGenerator}
                  className="inline-flex items-center gap-1 text-indigo-400 hover:text-indigo-300 font-semibold cursor-pointer transition"
                >
                  <Sparkles className="w-3 h-3" />
                  Generate classes &rarr;
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right Column (5 cols): Daily Class View, Academic Events & Upcoming Classes */}
        <div className="lg:col-span-5 space-y-4">
          {/* 1. Selected Date Inspector */}
          <div className={`p-5 rounded-2xl border shadow-lg space-y-4 ${
            isBento ? 'bento-card' : 'bg-slate-900/80 border-slate-800 backdrop-blur-md'
          }`}>
            <div className="flex items-start justify-between gap-2 border-b border-slate-800/80 pb-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="text-sm font-bold text-slate-100">{selectedDateFormatted}</h3>
                  {selectedDateRelativeLabel && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-indigo-950 border border-indigo-700/60 text-indigo-300 font-bold uppercase tracking-wider">
                      {selectedDateRelativeLabel}
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-slate-400">
                  {selectedDayClasses.length} {selectedDayClasses.length === 1 ? 'class' : 'classes'} &bull;{' '}
                  {selectedDayEvents.length} {selectedDayEvents.length === 1 ? 'event' : 'events'}
                </p>
              </div>

              <span className="text-xs px-2.5 py-1 rounded-lg bg-slate-950 border border-slate-800 text-slate-300 font-mono font-semibold">
                {selectedDate}
              </span>
            </div>

            {/* Bangladesh Public Holiday Banner if applicable */}
            {selectedDayHoliday && (
              <div className="p-3.5 rounded-xl bg-amber-950/40 border border-amber-800/60 flex items-start gap-2.5">
                <span className="text-lg shrink-0">🇧🇩</span>
                <div className="space-y-0.5 min-w-0">
                  <h4 className="text-xs font-bold text-amber-300">{selectedDayHoliday.name}</h4>
                  <p className="text-[10px] text-amber-200/80">
                    Bangladesh Public Holiday &bull; Regular classes not required for attendance.
                  </p>
                </div>
              </div>
            )}

            {/* Section A: Academic Events (Positioned at Top for Immediate Visibility) */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-violet-400" />
                  Academic Events
                  {selectedDayEvents.length > 0 && (
                    <span className="text-[10px] px-1.5 py-0.2 rounded-full bg-violet-950 border border-violet-800 text-violet-300 font-mono font-semibold">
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
                  className="text-xs text-indigo-400 hover:text-indigo-300 font-semibold cursor-pointer"
                >
                  + Add Event
                </button>
              </div>

              {selectedDayEvents.length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-950/40 border border-dashed border-slate-800 text-center text-xs text-slate-500">
                  No quizzes, exams, or events on this date.
                </div>
              ) : (
                selectedDayEvents.map((ev) => {
                  const evCourse = typeof ev.courseId === 'object' && ev.courseId ? ev.courseId : null;
                  const isMultiDay = Boolean(ev.endDateString && ev.endDateString > ev.dateString);

                  return (
                    <div
                      key={ev._id}
                      className="p-3.5 rounded-xl bg-slate-950 border border-violet-900/50 shadow-sm space-y-2 relative overflow-hidden"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="text-[10px] px-2 py-0.5 rounded-md font-bold uppercase tracking-wider bg-violet-950 border border-violet-800 text-violet-300">
                              {ev.eventType}
                            </span>
                            {isMultiDay && (
                              <span className="text-[10px] px-2 py-0.5 rounded-md font-medium bg-indigo-950/80 border border-indigo-700/60 text-indigo-300 flex items-center gap-1 font-mono">
                                <CalendarIcon className="w-3 h-3 text-indigo-400" />
                                {ev.dateString} &rarr; {ev.endDateString}
                              </span>
                            )}
                            {evCourse ? (
                              <span className="font-mono font-bold text-xs text-slate-200">
                                {getCourseShortName(evCourse)}
                              </span>
                            ) : (
                              <span className="text-[11px] text-slate-400 italic">General</span>
                            )}
                          </div>
                          <h5 className="text-xs font-bold text-slate-100 pt-1">{ev.title}</h5>
                        </div>

                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => {
                              setEditingEvent(ev);
                              setIsEventModalOpen(true);
                            }}
                            className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-slate-200 cursor-pointer"
                            title="Edit Event"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteEventMutation.mutate(ev._id)}
                            disabled={deleteEventMutation.isPending}
                            className="p-1 rounded hover:bg-rose-950/60 text-slate-400 hover:text-rose-300 cursor-pointer"
                            title="Delete Event"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>

                      {/* Event Details */}
                      <div className="flex flex-wrap items-center gap-3 text-[11px] text-slate-400">
                        {ev.startTime && (
                          <span className="flex items-center gap-1">
                            <Clock className="w-3 h-3 text-slate-500" />
                            {ev.startTime} {ev.endTime ? `– ${ev.endTime}` : ''}
                          </span>
                        )}
                        {ev.room && (
                          <span className="flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-slate-500" />
                            {ev.room}
                          </span>
                        )}
                      </div>

                      {ev.description && (
                        <p className="text-[11px] text-slate-300/90 whitespace-pre-wrap pt-1 border-t border-slate-900">
                          {ev.description}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Section B: Daily Classes (Positioned Below Events) */}
            <div className="space-y-3 pt-3 border-t border-slate-800">
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider flex items-center justify-between">
                <span>Classes</span>
                <span className="text-[10px] text-slate-500 font-normal">
                  {selectedDayClasses.length} scheduled
                </span>
              </h4>

              {selectedDayClasses.length === 0 ? (
                <div className="p-4 rounded-xl bg-slate-950/50 border border-dashed border-slate-800 text-center text-xs text-slate-500">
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
                      className={`p-4 rounded-xl bg-slate-950 border shadow-sm space-y-3 relative overflow-hidden transition ${
                        isCancelled
                          ? 'border-rose-900/50 opacity-80'
                          : isHoliday
                          ? 'border-amber-900/50'
                          : 'border-slate-800/90'
                      }`}
                    >
                      {/* Accent Stripe */}
                      <div
                        className="absolute left-0 top-0 bottom-0 w-1.5"
                        style={{
                          backgroundColor: isCancelled
                            ? '#f43f5e'
                            : isHoliday
                            ? '#f59e0b'
                            : course?.color || '#6366f1',
                        }}
                      />

                      {/* Header */}
                      <div className="pl-1 space-y-1">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2">
                              <span
                                className={`font-mono font-bold text-sm ${
                                  isCancelled ? 'line-through text-slate-400' : 'text-slate-100'
                                }`}
                              >
                                {course ? getCourseShortName(course) : 'CLASS'}
                              </span>
                              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 border border-slate-800 text-slate-400 font-medium">
                                {cls.type}
                              </span>
                            </div>
                            <h4 className="text-xs font-semibold text-slate-300">
                              {course?.courseName || 'Academic Session'}
                            </h4>
                          </div>

                          {/* Lifecycle / Attendance Badge */}
                          <span
                            className={`text-[10px] px-2 py-0.5 rounded-md font-bold uppercase tracking-wider border ${
                              isCancelled
                                ? 'bg-rose-950/80 border-rose-800 text-rose-300'
                                : isHoliday
                                ? 'bg-amber-950/80 border-amber-800 text-amber-300'
                                : isAttended
                                ? 'bg-emerald-950/80 border-emerald-800 text-emerald-300'
                                : isMissed
                                ? 'bg-rose-950/80 border-rose-800 text-rose-300'
                                : 'bg-slate-900 border-slate-800 text-slate-400'
                            }`}
                          >
                            {isCancelled
                              ? 'Cancelled'
                              : isHoliday
                              ? 'Holiday'
                              : cls.attendanceStatus}
                          </span>
                        </div>

                        {/* Cancellation reason if present */}
                        {isCancelled && cls.cancellationReason && (
                          <p className="text-[11px] text-rose-300/90 italic pt-0.5">
                            Reason: {cls.cancellationReason}
                          </p>
                        )}

                        {/* Holiday name if present */}
                        {isHoliday && cls.holidayName && (
                          <p className="text-[11px] text-amber-300/90 font-medium pt-0.5">
                            {cls.holidayName}
                          </p>
                        )}

                        {/* Time & Room */}
                        <div className="flex flex-wrap items-center gap-3 pt-1 text-[11px] text-slate-400">
                          <span className="flex items-center gap-1 font-semibold text-slate-200">
                            <Clock className="w-3.5 h-3.5 text-indigo-400" />
                            {cls.startTime} &ndash; {cls.endTime}
                          </span>
                          {cls.room && (
                            <span className="flex items-center gap-1">
                              <MapPin className="w-3.5 h-3.5 text-slate-500" />
                              {cls.room}
                            </span>
                          )}
                          {course?.instructor && (
                            <span className="flex items-center gap-1">
                              <User className="w-3.5 h-3.5 text-slate-500" />
                              {course.instructor}
                            </span>
                          )}
                        </div>

                        {/* Topic / Notes preview */}
                        {(cls.topic || cls.notes || cls.hasHomework) && (
                          <div className="pt-2 border-t border-slate-900/80 space-y-1 text-xs">
                            {cls.topic && (
                              <div className="flex items-center gap-1.5 text-indigo-300 font-semibold">
                                <BookOpen className="w-3 h-3 text-indigo-400 shrink-0" />
                                <span className="truncate">Topic: {cls.topic}</span>
                              </div>
                            )}
                            {cls.hasHomework && (
                              <div className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-800/60 text-amber-300 text-[10px] font-medium">
                                <CheckSquare className="w-3 h-3 shrink-0" />
                                Homework Assigned
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Action Footer */}
                      <div className="pl-1 pt-2 border-t border-slate-900 flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          {/* Notes Button */}
                          <button
                            type="button"
                            onClick={() => setEditingNotesInstance(cls)}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-slate-400 hover:text-slate-200 bg-slate-900 hover:bg-slate-800 border border-slate-800 transition cursor-pointer"
                          >
                            <Edit3 className="w-3 h-3" />
                            {cls.topic || cls.notes ? 'Edit Notes' : '+ Notes'}
                          </button>

                          {/* Cancel / Restore Button */}
                          {isCancelled ? (
                            <button
                              type="button"
                              onClick={() =>
                                statusMutation.mutate({ id: cls._id, status: 'scheduled' })
                              }
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-indigo-300 bg-indigo-950/80 hover:bg-indigo-900 border border-indigo-700/60 transition cursor-pointer"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Restore Class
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
                              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-medium text-rose-400 hover:text-rose-300 bg-slate-900 hover:bg-rose-950/30 border border-slate-800 transition cursor-pointer"
                            >
                              <XCircle className="w-3 h-3" />
                              Cancel Class
                            </button>
                          )}
                        </div>

                        {/* Attendance Buttons (only active for scheduled classes) */}
                        {isCancelled || isHoliday ? (
                          <span className="text-[10px] text-slate-500 italic">
                            Attendance Not Required
                          </span>
                        ) : (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() =>
                                attendanceMutation.mutate({ id: cls._id, status: 'attended' })
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                                isAttended
                                  ? 'bg-emerald-600 text-white shadow-xs'
                                  : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-emerald-300'
                              }`}
                            >
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Attended
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                attendanceMutation.mutate({ id: cls._id, status: 'missed' })
                              }
                              className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold transition cursor-pointer ${
                                isMissed
                                  ? 'bg-rose-600 text-white shadow-xs'
                                  : 'bg-slate-900 border border-slate-800 text-slate-400 hover:text-rose-300'
                              }`}
                            >
                              <XCircle className="w-3.5 h-3.5" />
                              Missed
                            </button>

                            <button
                              type="button"
                              onClick={() =>
                                attendanceMutation.mutate({ id: cls._id, status: 'unmarked' })
                              }
                              className={`px-1.5 py-1 rounded-lg text-xs transition cursor-pointer ${
                                isUnmarked
                                  ? 'bg-slate-800 text-slate-200'
                                  : 'bg-slate-900/60 text-slate-500 hover:text-slate-300'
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

          {/* 2. Next Upcoming Events Widget (Holidays, CTs, Quizzes, Assignments, Exams) */}
          <div className={`p-5 rounded-2xl border shadow-lg space-y-3 ${
            isBento ? 'bento-card' : 'bg-slate-900/80 border-slate-800 backdrop-blur-md'
          }`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-violet-400" />
                <h3 className="text-xs font-bold text-slate-300 uppercase tracking-wider">
                  Next Upcoming Events
                </h3>
              </div>
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-950 border border-slate-800 text-slate-400 font-mono">
                Next 14 Days
              </span>
            </div>

            {upcomingItems.length === 0 ? (
              <div className="p-4 rounded-xl bg-slate-950/40 border border-dashed border-slate-800/80 text-center space-y-2">
                <p className="text-xs text-slate-400">No upcoming events or holidays in the next 14 days.</p>
                <button
                  type="button"
                  onClick={() => {
                    setEditingEvent(null);
                    setIsEventModalOpen(true);
                  }}
                  className="text-[11px] font-semibold text-indigo-400 hover:text-indigo-300 transition cursor-pointer"
                >
                  + Add Class Test, Quiz or Exam
                </button>
              </div>
            ) : (
              <div className="space-y-2 max-h-[380px] overflow-y-auto pr-1">
                {upcomingItems.map((item) => {
                  const isSelected = item.dateString === selectedDate;
                  const isHoliday = item.type === 'holiday';

                  // Badge color theme based on event subType
                  let badgeClasses = 'bg-violet-950/80 border-violet-800 text-violet-300';
                  if (isHoliday) {
                    badgeClasses = 'bg-amber-950/80 border-amber-800 text-amber-300';
                  } else if (item.subType === 'Class Test' || item.subType === 'Quiz') {
                    badgeClasses = 'bg-purple-950/80 border-purple-700 text-purple-300';
                  } else if (item.subType === 'Final Exam') {
                    badgeClasses = 'bg-rose-950/80 border-rose-800 text-rose-300';
                  } else if (item.subType === 'Assignment' || item.subType === 'Project Submission') {
                    badgeClasses = 'bg-blue-950/80 border-blue-800 text-blue-300';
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
                      className={`p-3 rounded-xl border transition flex items-start justify-between gap-3 cursor-pointer group ${
                        isSelected
                          ? 'bg-indigo-950/60 border-indigo-500 shadow-sm text-slate-100'
                          : 'bg-slate-950 hover:bg-slate-900 border-slate-800/80 text-slate-300'
                      }`}
                    >
                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className={`text-[9px] px-1.5 py-0.5 rounded font-bold uppercase tracking-wider border ${badgeClasses}`}>
                            {isHoliday ? '🇧🇩 Holiday' : item.subType}
                          </span>
                          {item.courseCode && (
                            <span
                              className="text-[10px] font-mono font-bold px-1.5 py-0.2 rounded bg-slate-900 border border-slate-800 text-slate-200"
                              style={item.courseColor ? { borderColor: `${item.courseColor}55`, color: item.courseColor } : undefined}
                            >
                              {item.courseCode}
                            </span>
                          )}
                          <span className="text-[10px] text-slate-500 font-mono">
                            {item.endDateString && item.endDateString > item.dateString
                              ? `${item.dateString} → ${item.endDateString}`
                              : item.dateString}
                          </span>
                        </div>
                        <h4 className="text-xs font-semibold text-slate-200 group-hover:text-indigo-300 transition truncate">
                          {item.title}
                        </h4>
                        {(item.time || item.room || item.description) && (
                          <div className="flex flex-wrap items-center gap-2.5 text-[10px] text-slate-400 pt-0.5">
                            {item.time && (
                              <span className="flex items-center gap-1 font-mono">
                                <Clock className="w-3 h-3 text-slate-500" />
                                {item.time}
                              </span>
                            )}
                            {item.room && (
                              <span className="flex items-center gap-1">
                                <MapPin className="w-3 h-3 text-slate-500" />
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
                        <ArrowRight className="w-3.5 h-3.5 text-slate-500 group-hover:text-indigo-400 group-hover:translate-x-0.5 transition" />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      </div>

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
