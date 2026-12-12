import { useState, useEffect } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useAuth } from './context/AuthContext.js';
import { useUITheme } from './context/UIThemeContext.js';
import { AuthScreen } from './components/auth/AuthScreen.js';
import { LoadingScreen } from './components/auth/LoadingScreen.js';
import { Navbar } from './components/Navbar.js';
import { Sidebar } from './components/Sidebar.js';
import type { TabType } from './components/Navbar.js';
import { useKeepAlive } from './hooks/useKeepAlive.js';
import { CalendarDashboard } from './components/CalendarDashboard.js';
import { CourseAcademicHub } from './components/CourseAcademicHub.js';
import { ResourceVault } from './components/ResourceVault.js';
import { CourseNotesTimeline } from './components/CourseNotesTimeline.js';
import { AttendanceAnalytics } from './components/AttendanceAnalytics.js';
import { WeeklyRoutine } from './components/WeeklyRoutine.js';
import { BackupData } from './components/BackupData.js';
import { SemesterManager } from './components/SemesterManager.js';
import { CourseManager } from './components/CourseManager.js';
import { ScheduleManager } from './components/ScheduleManager.js';
import { ClassInstanceManager } from './components/ClassInstanceManager.js';
import { GpaCalculator } from './components/GpaCalculator.js';
import { SeasonalBackground } from './components/seasonal/SeasonalBackground.js';

const LAST_ACTIVE_SEMESTER_PREFIX = 'academic_tracker_active_semester_id_';

const getSemesterStorageKey = (userId?: string | null) =>
  `${LAST_ACTIVE_SEMESTER_PREFIX}${userId || 'guest'}`;

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      refetchOnWindowFocus: false,
      retry: 1,
      staleTime: 5 * 60 * 1000, // 5 minutes: instant 0ms tab switching from cache!
      gcTime: 30 * 60 * 1000, // 30 minutes in-memory cache lifecycle
      refetchOnReconnect: true,
    },
  },
});

function MainDashboard() {
  const { user } = useAuth();
  const { uiTheme } = useUITheme();
  const [activeTab, setActiveTab] = useState<TabType>('calendar');
  const [selectedSemesterId, setSelectedSemesterId] = useState<string | null>(() => {
    try {
      return localStorage.getItem(getSemesterStorageKey(user?.$id));
    } catch {
      return null;
    }
  });
  const [selectedCourseId, setSelectedCourseId] = useState<string | null>(null);
  const [vaultCourseFilter, setVaultCourseFilter] = useState<string | null>(null);
  const [isMobileSidebarOpen, setIsMobileSidebarOpen] = useState(false);

  // Sync active semester selection cleanly whenever switching demo/user accounts
  useEffect(() => {
    setSelectedCourseId(null);
    try {
      const saved = localStorage.getItem(getSemesterStorageKey(user?.$id));
      setSelectedSemesterId(saved);
    } catch {
      setSelectedSemesterId(null);
    }
  }, [user?.$id]);

  const handleSelectSemester = (id: string | null) => {
    setSelectedSemesterId(id);
    setSelectedCourseId(null);
    try {
      const key = getSemesterStorageKey(user?.$id);
      if (id) {
        localStorage.setItem(key, id);
      } else {
        localStorage.removeItem(key);
      }
    } catch {
      // Ignore localStorage errors
    }
  };

  return (
    <div
      data-ui-theme={uiTheme}
      className="min-h-screen flex flex-col items-center p-2.5 sm:p-4 md:p-5 selection:bg-indigo-500/30 selection:text-indigo-200 print:p-0 print:m-0 print:bg-white print:min-h-0 transition-colors duration-200"
    >
      {/* Dynamic atmospheric background grid & glow accents */}
      <SeasonalBackground />
      <div className="fixed inset-0 overflow-hidden pointer-events-none z-0 print:hidden">
        {/* Subtle Modern Tech Grid Pattern */}
        <div className="absolute inset-0 bg-grid-pattern mask-radial-faded" />

        {/* Ambient atmospheric aura (pure radial gradients in dark mode — zero heavy CSS blur filters) */}
        <div
          className="hidden dark:block absolute inset-0"
          style={{
            backgroundImage: [
              'radial-gradient(46% 36% at 50% -4%, rgba(99, 102, 241, 0.16), transparent 72%)',
              'radial-gradient(36% 32% at 76% 96%, rgba(139, 92, 246, 0.12), transparent 70%)',
              'radial-gradient(30% 28% at 10% 36%, rgba(37, 99, 235, 0.09), transparent 70%)',
            ].join(', '),
          }}
        />
      </div>

      <div className="w-full max-w-[1580px] relative z-10 flex flex-col space-y-4 print:max-w-full print:space-y-0 print:m-0 print:p-0">
        {/* Top Navigation Header */}
        <Navbar
          activeTab={activeTab}
          setActiveTab={setActiveTab}
          onToggleMobileSidebar={() => setIsMobileSidebarOpen(!isMobileSidebarOpen)}
        />

        {/* Workspace Layout: Left Sidebar + Main Panel */}
        <div className="flex-1 w-full flex flex-col md:flex-row gap-5 items-start">
          {/* Left Navigation Sidebar */}
          <Sidebar
            activeTab={activeTab}
            setActiveTab={setActiveTab}
            isMobileOpen={isMobileSidebarOpen}
            setIsMobileOpen={setIsMobileSidebarOpen}
          />

          {/* Center Main Content Area (keyed tab cross-rise transition — GPU transform + opacity only) */}
          <div className="flex-1 min-w-0 w-full">
            <div key={activeTab} className="tab-view-enter space-y-5">
              {/* Tab 1: Main Academic Calendar & Dashboard */}
            {activeTab === 'calendar' && (
              <main className="space-y-5">
                <CalendarDashboard
                  selectedSemesterId={selectedSemesterId}
                  onSelectSemester={handleSelectSemester}
                  onNavigateToSetup={() => setActiveTab('academic')}
                  onNavigateToGenerator={() => setActiveTab('classes')}
                />
              </main>
            )}

            {/* Tab: Course Academic Hub & Event Explorer */}
            {activeTab === 'hub' && (
              <main className="space-y-6">
                <CourseAcademicHub
                  selectedSemesterId={selectedSemesterId}
                  onSelectSemester={handleSelectSemester}
                  onNavigateToSetup={() => setActiveTab('academic')}
                  onOpenVaultForCourse={(courseId) => {
                    setVaultCourseFilter(courseId);
                    setActiveTab('vault');
                  }}
                />
              </main>
            )}

            {/* Tab: Study Resource Vault (Dual-Mode PDFs, Images, Drive & Links) */}
            {activeTab === 'vault' && (
              <main className="space-y-6">
                <ResourceVault
                  selectedSemesterId={selectedSemesterId}
                  onSelectSemester={handleSelectSemester}
                  initialCourseFilter={vaultCourseFilter}
                />
              </main>
            )}

            {/* Tab: Study Notes & Chronological Lecture Timeline */}
            {activeTab === 'notes' && (
              <main className="space-y-6">
                <CourseNotesTimeline
                  selectedSemesterId={selectedSemesterId}
                  onSelectSemester={handleSelectSemester}
                  onNavigateToSetup={() => setActiveTab('academic')}
                  onNavigateToGenerator={() => setActiveTab('classes')}
                />
              </main>
            )}

            {/* Tab: Weekly Routine Generator, Print & PDF Export */}
            {activeTab === 'routine' && (
              <main className="space-y-6">
                <WeeklyRoutine
                  selectedSemesterId={selectedSemesterId}
                  onSelectSemester={handleSelectSemester}
                  onNavigateToSetup={() => setActiveTab('academic')}
                />
              </main>
            )}

            {/* Tab: Attendance Analytics, Targets & Bunk/Recovery Forecast */}
            {activeTab === 'analytics' && (
              <main className="space-y-6">
                <AttendanceAnalytics
                  selectedSemesterId={selectedSemesterId}
                  onSelectSemester={handleSelectSemester}
                  onNavigateToCalendar={() => setActiveTab('calendar')}
                  onNavigateToNotes={() => setActiveTab('notes')}
                  onNavigateToGpa={() => setActiveTab('gpa')}
                />
              </main>
            )}

            {/* Tab: GPA & CGPA Calculator */}
            {activeTab === 'gpa' && (
              <main className="space-y-6">
                <GpaCalculator
                  selectedSemesterId={selectedSemesterId}
                  onSelectSemester={handleSelectSemester}
                  onNavigateToSetup={() => setActiveTab('academic')}
                />
              </main>
            )}

            {/* Tab: Backup, Restore, CSV Exports & Reports */}
            {activeTab === 'backup' && (
              <main className="space-y-6">
                <BackupData
                  selectedSemesterId={selectedSemesterId}
                  onSelectSemester={handleSelectSemester}
                />
              </main>
            )}

            {/* Tab: Class Instances & Attendance Tracking */}
            {activeTab === 'classes' && (
              <main className="space-y-6">
                <ClassInstanceManager
                  selectedSemesterId={selectedSemesterId}
                  onSelectSemester={handleSelectSemester}
                />
              </main>
            )}

            {/* Tab: Academic Setup (Semesters, Courses, Schedules) */}
            {activeTab === 'academic' && (
              <main className="space-y-6">
                {/* Section 1: Semesters */}
                <section className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
                  <SemesterManager
                    selectedSemesterId={selectedSemesterId}
                    onSelectSemester={handleSelectSemester}
                  />
                </section>

                {/* Section 2: Courses */}
                <section className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
                  <CourseManager
                    selectedSemesterId={selectedSemesterId}
                    selectedCourseId={selectedCourseId}
                    onSelectCourse={setSelectedCourseId}
                  />
                </section>

                {/* Section 3: Schedules */}
                  <section className="p-5 rounded-2xl bg-slate-900/80 border border-slate-800">
                    <ScheduleManager selectedCourseId={selectedCourseId} />
                  </section>
                </main>
              )}
            </div>
          </div>
        </div>

        {/* Footer */}
        <footer className="border-t border-slate-200/90 dark:border-slate-800/80 pt-4 pb-2 text-center text-xs text-slate-500 dark:text-slate-400 print:hidden space-y-1">
          <p>Academic Study Tracker &bull; MySQL RDBMS Edition &bull; Your All-in-One University Companion</p>
          <p className="text-[11px] text-slate-500 dark:text-slate-400">
            Created by{' '}
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              MD Sheik Rafiwol Karim Rafi
            </span>{' '}
            &amp;{' '}
            <span className="font-semibold text-slate-700 dark:text-slate-300">
              Merajun Tahera
            </span>
          </p>
        </footer>
      </div>
    </div>
  );
}

export function App() {
  const { isLoading, isAuthenticated } = useAuth();

  // Keep Render free-tier backend alive by pinging /api/health every 10 minutes
  useKeepAlive();

  // Security hardening: Purge all cached academic queries upon logout or session termination
  useEffect(() => {
    if (!isAuthenticated) {
      queryClient.clear();
    }
  }, [isAuthenticated]);

  if (isLoading) {
    return <LoadingScreen />;
  }

  if (!isAuthenticated) {
    return <AuthScreen />;
  }

  return (
    <QueryClientProvider client={queryClient}>
      <MainDashboard />
    </QueryClientProvider>
  );
}

export default App;
