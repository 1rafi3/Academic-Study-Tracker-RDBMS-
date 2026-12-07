import React, { useState, useMemo, useEffect } from 'react';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import {
  FolderArchive,
  Plus,
  Search,
  Star,
  UploadCloud,
  HardDrive,
  Link as LinkIcon,
  Eye,
  Download,
  ExternalLink,
  Trash2,
  Edit3,
  FileText,
  Image as ImageIcon,
  User,
  Filter,
  Loader2,
} from 'lucide-react';
import { semesterApi, courseApi, resourceApi } from '../api/academicApi.js';
import type { ICourse, ISemester, IStudyResource } from '../types/academic.js';
import { RESOURCE_CATEGORIES } from '../types/academic.js';
import { ResourceUploadModal } from './vault/ResourceUploadModal.js';
import { ResourcePreviewModal } from './vault/ResourcePreviewModal.js';
import { useToast } from '../context/ToastContext.js';
import { isGoogleDriveConfigured } from '../utils/googleDrive.js';

interface ResourceVaultProps {
  selectedSemesterId: string | null;
  onSelectSemester: (semesterId: string | null) => void;
  initialCourseFilter?: string | null;
}

const formatFileSize = (bytes: number): string => {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(bytes / 1024))} KB`;
};

export const ResourceVault: React.FC<ResourceVaultProps> = ({
  selectedSemesterId,
  onSelectSemester,
  initialCourseFilter = null,
}) => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const [courseFilter, setCourseFilter] = useState<string>(initialCourseFilter || 'all');

  useEffect(() => {
    if (initialCourseFilter) {
      setCourseFilter(initialCourseFilter);
    }
  }, [initialCourseFilter]);
  const [categoryFilter, setCategoryFilter] = useState<string>('all');
  const [pinnedOnly, setPinnedOnly] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');

  const [isUploadOpen, setIsUploadOpen] = useState(false);
  const [editingResource, setEditingResource] = useState<IStudyResource | null>(null);
  const [previewResource, setPreviewResource] = useState<IStudyResource | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const { data: semesters = [] } = useQuery<ISemester[]>({
    queryKey: ['semesters'],
    queryFn: () => semesterApi.getAll({ all: true }),
  });

  const activeSemester = useMemo(() => {
    if (selectedSemesterId) {
      return semesters.find((s) => s._id === selectedSemesterId) || null;
    }
    return semesters.find((s) => s.isActive) || semesters[0] || null;
  }, [semesters, selectedSemesterId]);

  const { data: courses = [] } = useQuery<ICourse[]>({
    queryKey: ['courses', activeSemester?._id],
    queryFn: () => courseApi.getAll(activeSemester?._id),
    enabled: Boolean(activeSemester?._id),
  });

  const { data: resources = [], isLoading } = useQuery<IStudyResource[]>({
    queryKey: ['study-resources', activeSemester?._id],
    queryFn: () =>
      resourceApi.getAll(
        activeSemester?._id ? { semesterId: activeSemester._id } : undefined
      ),
  });

  const togglePinMutation = useMutation({
    mutationFn: (resItem: IStudyResource) =>
      resourceApi.update(resItem._id, { isPinned: !resItem.isPinned }),
    onSuccess: (updated) => {
      queryClient.invalidateQueries({ queryKey: ['study-resources'] });
      showToast(
        updated.isPinned ? 'Pinned as Exam Ultimate PDF!' : 'Unpinned from top',
        'info'
      );
    },
    onError: (err: unknown) => {
      showToast(err instanceof Error ? err.message : 'Failed to update pin status', 'error');
    },
  });

  const deleteMutation = useMutation({
    mutationFn: (id: string) => resourceApi.delete(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['study-resources'] });
      setConfirmDeleteId(null);
      showToast('Resource removed from Vault.', 'success');
    },
    onError: (err: unknown) => {
      showToast(err instanceof Error ? err.message : 'Delete failed', 'error');
    },
  });

  const filteredResources = useMemo(() => {
    return resources.filter((item) => {
      const cId =
        typeof item.courseId === 'object' && item.courseId
          ? item.courseId._id
          : item.courseId || null;

      if (courseFilter === 'general' && cId !== null) return false;
      if (courseFilter !== 'all' && courseFilter !== 'general' && cId !== courseFilter) {
        return false;
      }

      if (categoryFilter !== 'all' && item.category !== categoryFilter) {
        return false;
      }

      if (pinnedOnly && !item.isPinned) return false;

      if (searchTerm.trim()) {
        const q = searchTerm.trim().toLowerCase();
        const cCode =
          typeof item.courseId === 'object' && item.courseId
            ? item.courseId.courseCode.toLowerCase()
            : '';
        const cName =
          typeof item.courseId === 'object' && item.courseId
            ? item.courseId.courseName.toLowerCase()
            : '';
        const haystack = `${item.title} ${item.fileName} ${item.sharedBy || ''} ${
          item.description || ''
        } ${cCode} ${cName}`.toLowerCase();
        if (!haystack.includes(q)) return false;
      }

      return true;
    });
  }, [resources, courseFilter, categoryFilter, pinnedOnly, searchTerm]);

  const stats = useMemo(() => {
    const pinned = resources.filter((r) => r.isPinned).length;
    const drive = resources.filter((r) => r.storageProvider === 'google_drive').length;
    const local = resources.filter((r) => r.storageProvider === 'local').length;
    return { total: resources.length, pinned, drive, local };
  }, [resources]);

  const handleDownloadLocal = async (resItem: IStudyResource) => {
    try {
      const blob = await resourceApi.fetchLocalFileBlob(resItem._id, true);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = resItem.fileName || `${resItem.title}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      showToast(err instanceof Error ? err.message : 'Download failed', 'error');
    }
  };

  const renderProviderBadge = (provider: IStudyResource['storageProvider']) => {
    if (provider === 'google_drive') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 border border-emerald-500/30">
          <UploadCloud className="w-3 h-3" />
          My Google Drive
        </span>
      );
    }
    if (provider === 'local') {
      return (
        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-indigo-500/15 text-indigo-700 dark:text-indigo-300 border border-indigo-500/30">
          <HardDrive className="w-3 h-3" />
          Local PC
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-500/15 text-violet-700 dark:text-violet-300 border border-violet-500/30">
        <LinkIcon className="w-3 h-3" />
        External Link
      </span>
    );
  };

  return (
    <div className="space-y-5">
      {/* Header & Summary */}
      <div className="p-4 sm:p-5 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-800 shadow-xl space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span className="p-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-500/30">
                <FolderArchive className="w-4 h-4" />
              </span>
              <h1 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
                Study Resource Vault
              </h1>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Keep combined PDFs, previous question banks &amp; study images organized per course — synced directly with your Google Drive or saved locally on this device.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <select
              value={activeSemester?._id || ''}
              onChange={(e) => {
                onSelectSemester(e.target.value || null);
                setCourseFilter('all');
              }}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-200 text-xs font-medium cursor-pointer"
            >
              {semesters.map((s) => (
                <option key={s._id} value={s._id}>
                  {s.name} {s.year} {s.isActive ? '(Active)' : ''}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => {
                setEditingResource(null);
                setIsUploadOpen(true);
              }}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-violet-600 hover:from-indigo-500 hover:to-violet-500 text-white text-xs font-bold shadow-md shadow-indigo-600/25 flex items-center gap-1.5 transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Upload PDF / Add Link
            </button>
          </div>
        </div>

        {/* Quick Stats Strip */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 pt-2 border-t border-slate-100 dark:border-slate-800/80 text-xs">
          <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-950/70 border border-slate-200/70 dark:border-slate-800">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
              Total Resources
            </p>
            <p className="text-lg font-extrabold text-slate-900 dark:text-slate-100">{stats.total}</p>
          </div>
          <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/25">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-amber-600 dark:text-amber-300">
              Pinned (Ultimate PDF)
            </p>
            <p className="text-lg font-extrabold text-amber-700 dark:text-amber-300">{stats.pinned}</p>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-emerald-600 dark:text-emerald-300">
              On Your Google Drive
            </p>
            <p className="text-lg font-extrabold text-emerald-700 dark:text-emerald-300">
              {stats.drive}
              <span className="text-[10px] font-normal ml-1.5 opacity-80">
                {isGoogleDriveConfigured() ? '(Connected)' : '(Optional)'}
              </span>
            </p>
          </div>
          <div className="p-2.5 rounded-xl bg-indigo-500/10 border border-indigo-500/25">
            <p className="text-[10px] font-semibold uppercase tracking-wider text-indigo-600 dark:text-indigo-300">
              Saved on PC / Local
            </p>
            <p className="text-lg font-extrabold text-indigo-700 dark:text-indigo-300">{stats.local}</p>
          </div>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="p-3.5 sm:p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-800 shadow-lg space-y-3">
        <div className="flex flex-col md:flex-row gap-2.5">
          {/* Keyword Search */}
          <div className="relative flex-1">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search by PDF title, course code (DBMS / MPI), or friend's name..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-indigo-500"
            />
          </div>

          {/* Course Filter */}
          <div className="flex items-center gap-2">
            <Filter className="w-3.5 h-3.5 text-slate-400 shrink-0 hidden sm:block" />
            <select
              value={courseFilter}
              onChange={(e) => setCourseFilter(e.target.value)}
              className="px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-xs font-medium text-slate-800 dark:text-slate-200 cursor-pointer"
            >
              <option value="all">All Courses &amp; General</option>
              <option value="general">General / Question Bank Only</option>
              {courses.map((c) => (
                <option key={c._id} value={c._id}>
                  {c.courseCode ? `${c.courseCode} — ` : ''}
                  {c.courseName}
                </option>
              ))}
            </select>

            <button
              type="button"
              onClick={() => setPinnedOnly((p) => !p)}
              className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0 ${
                pinnedOnly
                  ? 'bg-amber-500/15 border-amber-500 text-amber-700 dark:text-amber-300'
                  : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400'
              }`}
            >
              <Star className={`w-3.5 h-3.5 ${pinnedOnly ? 'fill-amber-400 text-amber-400' : ''}`} />
              <span>Pinned</span>
            </button>
          </div>
        </div>

        {/* Category Pills */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setCategoryFilter('all')}
            className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
              categoryFilter === 'all'
                ? 'bg-indigo-600 text-white'
                : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
            }`}
          >
            All Categories
          </button>
          {RESOURCE_CATEGORIES.map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer ${
                categoryFilter === cat
                  ? 'bg-indigo-600 text-white'
                  : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Resource List */}
      {isLoading ? (
        <div className="p-12 text-center rounded-2xl bg-white dark:bg-slate-900/70 border border-slate-200 dark:border-slate-800">
          <Loader2 className="w-7 h-7 animate-spin text-indigo-500 mx-auto mb-2" />
          <p className="text-xs text-slate-500">Loading your Study Resource Vault...</p>
        </div>
      ) : filteredResources.length === 0 ? (
        <div className="p-10 text-center rounded-2xl bg-white dark:bg-slate-900/60 border border-dashed border-slate-300 dark:border-slate-800 space-y-3">
          <FolderArchive className="w-10 h-10 text-slate-400 mx-auto" />
          <h3 className="text-sm font-bold text-slate-800 dark:text-slate-200">
            No matching study materials yet
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
            Upload your friends&apos; compiled PDFs, exam question banks, or class note photos straight to your Google Drive or save them locally on this PC.
          </p>
          <button
            type="button"
            onClick={() => {
              setEditingResource(null);
              setIsUploadOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            Add First Resource
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
          {filteredResources.map((item) => {
            const courseObj =
              typeof item.courseId === 'object' && item.courseId ? item.courseId : null;
            const accentColor = courseObj?.color || '#6366f1';
            const isImg = (item.mimeType || '').toLowerCase().startsWith('image/');

            return (
              <div
                key={item._id}
                className="p-4 rounded-2xl bg-white dark:bg-slate-900/90 border border-slate-200/90 dark:border-slate-800 shadow-md hover:border-indigo-500/40 transition flex flex-col justify-between gap-3 relative overflow-hidden"
                style={{ borderLeftWidth: '4px', borderLeftColor: accentColor }}
              >
                <div className="space-y-2">
                  {/* Top Badges Row */}
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      {courseObj ? (
                        <span
                          className="px-2 py-0.5 rounded-md text-[10px] font-bold text-white"
                          style={{ backgroundColor: accentColor }}
                        >
                          {courseObj.courseCode || courseObj.courseName}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-200 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                          General / Question Bank
                        </span>
                      )}

                      <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300">
                        {item.category}
                      </span>

                      {renderProviderBadge(item.storageProvider)}
                    </div>

                    <button
                      type="button"
                      onClick={() => togglePinMutation.mutate(item)}
                      title={item.isPinned ? 'Unpin Ultimate PDF' : 'Pin as Exam Ultimate PDF'}
                      className="p-1 rounded-lg hover:bg-amber-500/10 transition cursor-pointer"
                    >
                      <Star
                        className={`w-4 h-4 ${
                          item.isPinned
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-slate-400 hover:text-amber-400'
                        }`}
                      />
                    </button>
                  </div>

                  {/* Title & File Info */}
                  <div className="flex items-start gap-2.5">
                    <div className="p-2 rounded-xl bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 text-indigo-500 shrink-0 mt-0.5">
                      {isImg ? <ImageIcon className="w-4 h-4" /> : <FileText className="w-4 h-4" />}
                    </div>
                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 leading-snug">
                        {item.title}
                      </h3>
                      {(item.fileName || item.fileSize > 0) && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
                          {item.fileName}
                          {item.fileSize > 0 ? ` • ${formatFileSize(item.fileSize)}` : ''}
                        </p>
                      )}
                      {item.description && (
                        <p className="text-xs text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                          {item.description}
                        </p>
                      )}
                    </div>
                  </div>
                </div>

                {/* Bottom Action & Shared By Row */}
                <div className="pt-2.5 border-t border-slate-100 dark:border-slate-800/80 flex flex-wrap items-center justify-between gap-2 text-[11px]">
                  <div className="flex items-center gap-1.5 text-slate-500 dark:text-slate-400 min-w-0">
                    {item.sharedBy && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 truncate max-w-[200px]">
                        <User className="w-3 h-3 text-indigo-400 shrink-0" />
                        <span className="truncate">{item.sharedBy}</span>
                      </span>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => setPreviewResource(item)}
                      className="px-2.5 py-1.5 rounded-lg bg-indigo-500/10 hover:bg-indigo-500/20 text-indigo-600 dark:text-indigo-300 font-semibold flex items-center gap-1 transition cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      Preview
                    </button>

                    {item.storageProvider === 'local' ? (
                      <button
                        type="button"
                        onClick={() => handleDownloadLocal(item)}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 transition cursor-pointer"
                      >
                        <Download className="w-3.5 h-3.5" />
                        Save
                      </button>
                    ) : (
                      item.externalUrl && (
                        <a
                          href={item.externalUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold flex items-center gap-1 transition"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          Open
                        </a>
                      )
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        setEditingResource(item);
                        setIsUploadOpen(true);
                      }}
                      title="Edit details"
                      className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>

                    {confirmDeleteId === item._id ? (
                      <button
                        type="button"
                        disabled={deleteMutation.isPending}
                        onClick={() => deleteMutation.mutate(item._id)}
                        className="px-2 py-1 rounded-lg bg-rose-600 hover:bg-rose-500 text-white font-semibold cursor-pointer"
                      >
                        Confirm?
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteId(item._id)}
                        title="Delete resource"
                        className="p-1.5 rounded-lg text-rose-500 hover:bg-rose-500/10 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Upload / Edit Modal */}
      <ResourceUploadModal
        isOpen={isUploadOpen}
        onClose={() => {
          setIsUploadOpen(false);
          setEditingResource(null);
        }}
        courses={courses}
        semesterId={activeSemester?._id || null}
        defaultCourseId={courseFilter}
        editingResource={editingResource}
      />

      {/* Preview Modal */}
      <ResourcePreviewModal
        resource={previewResource}
        onClose={() => setPreviewResource(null)}
      />
    </div>
  );
};
