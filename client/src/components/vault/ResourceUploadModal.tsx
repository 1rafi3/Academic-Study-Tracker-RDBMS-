import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  X,
  UploadCloud,
  HardDrive,
  Link as LinkIcon,
  Star,
  Loader2,
  FileText,
  AlertCircle,
  CheckCircle2,
  Settings2,
  User,
} from 'lucide-react';
import type { ICourse, IStudyResource, ResourceCategory, StorageProvider } from '../../types/academic.js';
import { RESOURCE_CATEGORIES } from '../../types/academic.js';
import { resourceApi } from '../../api/academicApi.js';
import { useToast } from '../../context/ToastContext.js';
import {
  acquireGoogleDriveToken,
  getConfiguredGoogleClientId,
  hasActiveGoogleDriveToken,
  isGoogleDriveConfigured,
  saveRuntimeGoogleClientId,
  uploadFileToGoogleDrive,
} from '../../utils/googleDrive.js';

interface ResourceUploadModalProps {
  isOpen: boolean;
  onClose: () => void;
  courses: ICourse[];
  semesterId: string | null;
  defaultCourseId?: string | null;
  editingResource?: IStudyResource | null;
}

export const ResourceUploadModal: React.FC<ResourceUploadModalProps> = ({
  isOpen,
  onClose,
  courses,
  semesterId,
  defaultCourseId = null,
  editingResource = null,
}) => {
  const queryClient = useQueryClient();
  const { showToast } = useToast();

  const isEditMode = Boolean(editingResource);

  const [storageMode, setStorageMode] = useState<StorageProvider>('google_drive');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<ResourceCategory>('Combined Notes');
  const [courseId, setCourseId] = useState<string>('general');
  const [sharedBy, setSharedBy] = useState('');
  const [description, setDescription] = useState('');
  const [isPinned, setIsPinned] = useState(false);

  // File & Link specific state
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [externalUrl, setExternalUrl] = useState('');
  const [makeShareableLink, setMakeShareableLink] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<number>(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Google Drive setup state
  const [showDriveConfig, setShowDriveConfig] = useState(false);
  const [clientIdInput, setClientIdInput] = useState('');
  const [driveConfigured, setDriveConfigured] = useState(isGoogleDriveConfigured());
  const [driveConnected, setDriveConnected] = useState(hasActiveGoogleDriveToken());
  const [isConnectingDrive, setIsConnectingDrive] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setErrorMsg(null);
    setUploadProgress(0);
    setSelectedFile(null);
    setDriveConfigured(isGoogleDriveConfigured());
    setDriveConnected(hasActiveGoogleDriveToken());
    setClientIdInput(getConfiguredGoogleClientId());

    if (editingResource) {
      setStorageMode(editingResource.storageProvider);
      setTitle(editingResource.title);
      setCategory(editingResource.category);
      const cId =
        typeof editingResource.courseId === 'object' && editingResource.courseId
          ? editingResource.courseId._id
          : editingResource.courseId || 'general';
      setCourseId(cId || 'general');
      setSharedBy(editingResource.sharedBy || '');
      setDescription(editingResource.description || '');
      setIsPinned(Boolean(editingResource.isPinned));
      setExternalUrl(editingResource.externalUrl || '');
    } else {
      setStorageMode(isGoogleDriveConfigured() ? 'google_drive' : 'local');
      setTitle('');
      setCategory('Combined Notes');
      setCourseId(defaultCourseId && defaultCourseId !== 'all' ? defaultCourseId : 'general');
      setSharedBy('');
      setDescription('');
      setIsPinned(false);
      setExternalUrl('');
      setMakeShareableLink(false);
    }
  }, [isOpen, editingResource, defaultCourseId]);

  const selectedCourseObj = useMemo(
    () => courses.find((c) => c._id === courseId) || null,
    [courses, courseId]
  );

  const handleFileChange = (file: File | null) => {
    setSelectedFile(file);
    setErrorMsg(null);
    if (file && !title.trim()) {
      const stripped = file.name.replace(/\.[^/.]+$/, '').replace(/[_-]+/g, ' ');
      setTitle(stripped);
    }
    if (file && file.type.startsWith('image/') && category === 'Combined Notes') {
      setCategory('Handwritten Image');
    }
  };

  const handleSaveClientId = () => {
    saveRuntimeGoogleClientId(clientIdInput);
    const configured = isGoogleDriveConfigured();
    setDriveConfigured(configured);
    setDriveConnected(hasActiveGoogleDriveToken());
    setShowDriveConfig(false);
    showToast(
      configured
        ? 'Google Drive Client ID saved! Click "Connect Google Drive" to authorize.'
        : 'Google Drive Client ID cleared.',
      configured ? 'success' : 'info'
    );
  };

  const handleConnectDrive = async () => {
    setErrorMsg(null);
    setIsConnectingDrive(true);
    try {
      await acquireGoogleDriveToken(true);
      setDriveConnected(true);
      showToast('Google Drive connected! Ready for direct uploads.', 'success');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Failed to connect Google Drive';
      setErrorMsg(msg);
      showToast(msg, 'error');
    } finally {
      setIsConnectingDrive(false);
    }
  };

  const updateMutation = useMutation({
    mutationFn: () =>
      resourceApi.update(editingResource!._id, {
        title: title.trim(),
        category,
        courseId: courseId === 'general' ? null : courseId,
        semesterId:
          courseId === 'general'
            ? semesterId
            : typeof selectedCourseObj?.semesterId === 'object'
            ? selectedCourseObj.semesterId._id
            : semesterId,
        sharedBy: sharedBy.trim(),
        description: description.trim(),
        isPinned,
        ...(editingResource?.storageProvider === 'external_link' || externalUrl.trim()
          ? { externalUrl: externalUrl.trim() || null }
          : {}),
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['study-resources'] });
      showToast('Resource details updated!', 'success');
      onClose();
    },
    onError: (err: unknown) => {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to update resource');
    },
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    if (!title.trim()) {
      setErrorMsg('Please enter a resource title (e.g., "DBMS Ultimate Notes").');
      return;
    }

    if (isEditMode) {
      updateMutation.mutate();
      return;
    }

    const resolvedCourseId = courseId === 'general' ? null : courseId;
    const resolvedSemesterId =
      selectedCourseObj && typeof selectedCourseObj.semesterId === 'object'
        ? selectedCourseObj.semesterId._id
        : selectedCourseObj && typeof selectedCourseObj.semesterId === 'string'
        ? selectedCourseObj.semesterId
        : semesterId;

    if (storageMode === 'local') {
      if (!selectedFile) {
        setErrorMsg('Please select a PDF, Image, or document file to upload.');
        return;
      }
      if (selectedFile.size > 25 * 1024 * 1024) {
        setErrorMsg(
          'Local file size exceeds 25MB. Switch to "Google Drive Auto-Upload" for larger compiled PDFs!'
        );
        return;
      }

      try {
        setIsUploading(true);
        const formData = new FormData();
        formData.append('title', title.trim());
        formData.append('category', category);
        formData.append('storageProvider', 'local');
        if (resolvedSemesterId) formData.append('semesterId', resolvedSemesterId);
        if (resolvedCourseId) formData.append('courseId', resolvedCourseId);
        if (sharedBy.trim()) formData.append('sharedBy', sharedBy.trim());
        if (description.trim()) formData.append('description', description.trim());
        formData.append('isPinned', String(isPinned));
        formData.append('file', selectedFile);

        await resourceApi.uploadLocal(formData);
        queryClient.invalidateQueries({ queryKey: ['study-resources'] });
        showToast('File saved locally and catalogued in MySQL!', 'success');
        onClose();
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'Local upload failed');
      } finally {
        setIsUploading(false);
      }
      return;
    }

    if (storageMode === 'google_drive') {
      if (!selectedFile) {
        setErrorMsg('Please select a file to upload straight to your Google Drive.');
        return;
      }
      if (!driveConfigured) {
        setErrorMsg(
          'Google Drive Client ID is not configured yet. Click "Setup Google Client ID" above, or choose Local Upload / External Link.'
        );
        setShowDriveConfig(true);
        return;
      }

      try {
        setIsUploading(true);
        setUploadProgress(5);
        const folderLabel = selectedCourseObj
          ? `${selectedCourseObj.courseCode} - ${selectedCourseObj.courseName}`.trim()
          : 'General & Question Bank';

        const driveResult = await uploadFileToGoogleDrive(selectedFile, {
          folderLabel,
          makeShareableLink,
          onProgress: (pct) => setUploadProgress(pct),
        });
        setDriveConnected(true);

        await resourceApi.createRemote({
          title: title.trim(),
          category,
          storageProvider: 'google_drive',
          semesterId: resolvedSemesterId || null,
          courseId: resolvedCourseId,
          fileName: driveResult.fileName,
          mimeType: driveResult.mimeType,
          fileSize: driveResult.fileSize,
          driveFileId: driveResult.driveFileId,
          externalUrl: driveResult.webViewLink,
          sharedBy: sharedBy.trim(),
          description: description.trim(),
          isPinned,
        });

        queryClient.invalidateQueries({ queryKey: ['study-resources'] });
        showToast('Uploaded to your Google Drive & linked in Resource Vault!', 'success');
        onClose();
      } catch (err: unknown) {
        setErrorMsg(err instanceof Error ? err.message : 'Google Drive upload failed');
      } finally {
        setIsUploading(false);
        setUploadProgress(0);
      }
      return;
    }

    // external_link
    if (!externalUrl.trim() || !/^https?:\/\//i.test(externalUrl.trim())) {
      setErrorMsg('Please enter a valid https:// or http:// link (Google Drive, OneDrive, Telegram, etc.).');
      return;
    }

    try {
      setIsUploading(true);
      await resourceApi.createRemote({
        title: title.trim(),
        category,
        storageProvider: 'external_link',
        semesterId: resolvedSemesterId || null,
        courseId: resolvedCourseId,
        externalUrl: externalUrl.trim(),
        sharedBy: sharedBy.trim(),
        description: description.trim(),
        isPinned,
      });
      queryClient.invalidateQueries({ queryKey: ['study-resources'] });
      showToast('Resource link saved to Vault!', 'success');
      onClose();
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save link');
    } finally {
      setIsUploading(false);
    }
  };

  if (!isOpen) return null;

  const busy = isUploading || updateMutation.isPending;

  return createPortal(
    <div
      className="fixed inset-0 z-[100] bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 md:p-4 overflow-y-auto"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-xl max-h-[92vh] flex flex-col shadow-2xl overflow-hidden my-auto animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div>
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100">
              {isEditMode ? 'Edit Study Resource Details' : 'Add to Study Resource Vault'}
            </h2>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              Store combined PDFs, question banks &amp; class images free via Google Drive, Local PC, or Link.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="overflow-y-auto p-5 space-y-4 text-xs">
          {errorMsg && (
            <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-800/70 text-rose-200 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span className="leading-relaxed">{errorMsg}</span>
            </div>
          )}

          {/* Storage Mode Selector (Creation Only) */}
          {!isEditMode && (
            <div className="space-y-2">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                Choose Storage Method ($0 Free)
              </label>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setStorageMode('google_drive');
                    setErrorMsg(null);
                  }}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                    storageMode === 'google_drive'
                      ? 'bg-emerald-500/10 border-emerald-500 text-emerald-700 dark:text-emerald-300 ring-1 ring-emerald-500/40'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs">
                    <UploadCloud className="w-4 h-4 text-emerald-500 shrink-0" />
                    <span>My Google Drive</span>
                  </div>
                  <p className="text-[10px] opacity-80 mt-0.5">
                    Direct to Google Drive &bull; Cross-device sync
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStorageMode('local');
                    setErrorMsg(null);
                  }}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                    storageMode === 'local'
                      ? 'bg-indigo-500/10 border-indigo-500 text-indigo-700 dark:text-indigo-300 ring-1 ring-indigo-500/40'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs">
                    <HardDrive className="w-4 h-4 text-indigo-500 shrink-0" />
                    <span>This PC (Local)</span>
                  </div>
                  <p className="text-[10px] opacity-80 mt-0.5">
                    Instant offline access (&le;25 MB)
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStorageMode('external_link');
                    setErrorMsg(null);
                  }}
                  className={`p-2.5 rounded-xl border text-left transition cursor-pointer ${
                    storageMode === 'external_link'
                      ? 'bg-violet-500/10 border-violet-500 text-violet-700 dark:text-violet-300 ring-1 ring-violet-500/40'
                      : 'bg-slate-50 dark:bg-slate-950 border-slate-200 dark:border-slate-800 text-slate-600 dark:text-slate-400 hover:border-slate-300'
                  }`}
                >
                  <div className="flex items-center gap-1.5 font-bold text-xs">
                    <LinkIcon className="w-4 h-4 text-violet-500 shrink-0" />
                    <span>Drive / Link URL</span>
                  </div>
                  <p className="text-[10px] opacity-80 mt-0.5">
                    OneDrive, Drive folder or Telegram link
                  </p>
                </button>
              </div>
            </div>
          )}

          {/* Google Drive Authorization Panel */}
          {!isEditMode && storageMode === 'google_drive' && (
            <div className="p-3 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-200 dark:border-slate-800 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {driveConnected ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 font-semibold text-[11px]">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      Google Drive Authorized
                    </span>
                  ) : driveConfigured ? (
                    <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300">
                      Google Client ID ready — authorize Drive to auto-upload into &quot;Academic Tracker Vault&quot;.
                    </span>
                  ) : (
                    <span className="text-[11px] font-medium text-amber-600 dark:text-amber-300">
                      Paste your free Google OAuth Client ID once to enable auto-upload to your Drive.
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setShowDriveConfig((s) => !s)}
                    className="px-2.5 py-1 rounded-lg bg-slate-200/80 hover:bg-slate-300/80 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold text-[11px] flex items-center gap-1 cursor-pointer"
                  >
                    <Settings2 className="w-3 h-3" />
                    {driveConfigured ? 'Client ID' : 'Setup Client ID'}
                  </button>

                  {driveConfigured && !driveConnected && (
                    <button
                      type="button"
                      disabled={isConnectingDrive}
                      onClick={handleConnectDrive}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      {isConnectingDrive && <Loader2 className="w-3 h-3 animate-spin" />}
                      Connect Drive
                    </button>
                  )}
                </div>
              </div>

              {showDriveConfig && (
                <div className="pt-2 border-t border-slate-200 dark:border-slate-800 space-y-2">
                  <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300">
                    Google OAuth 2.0 Client ID (Saved in browser or <code className="text-indigo-500">VITE_GOOGLE_CLIENT_ID</code>)
                  </label>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={clientIdInput}
                      onChange={(e) => setClientIdInput(e.target.value)}
                      placeholder="1234567890-abcxyz.apps.googleusercontent.com"
                      className="flex-1 px-2.5 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-slate-300 dark:border-slate-700 text-xs focus:outline-hidden focus:border-indigo-500"
                    />
                    <button
                      type="button"
                      onClick={handleSaveClientId}
                      className="px-3 py-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white font-semibold cursor-pointer"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* File Picker (for Local or Google Drive) */}
          {!isEditMode && (storageMode === 'local' || storageMode === 'google_drive') && (
            <div className="space-y-1.5">
              <label className="font-semibold text-slate-700 dark:text-slate-300 block">
                Select PDF, Image or Study Document *
              </label>
              <label className="flex flex-col items-center justify-center p-4 rounded-xl border-2 border-dashed border-slate-300 dark:border-slate-700 bg-slate-50/70 dark:bg-slate-950/60 hover:border-indigo-500 transition cursor-pointer text-center">
                <FileText className="w-7 h-7 text-indigo-500 mb-1.5" />
                {selectedFile ? (
                  <div className="space-y-0.5">
                    <p className="font-bold text-slate-900 dark:text-slate-100">{selectedFile.name}</p>
                    <p className="text-[11px] text-slate-500">
                      {(selectedFile.size / (1024 * 1024) >= 1
                        ? `${(selectedFile.size / (1024 * 1024)).toFixed(2)} MB`
                        : `${Math.max(1, Math.round(selectedFile.size / 1024))} KB`)}
                      {' • Click to choose another file'}
                    </p>
                  </div>
                ) : (
                  <div className="space-y-0.5">
                    <p className="font-semibold text-slate-700 dark:text-slate-300">
                      Click to browse PDF, PNG, JPG, PPTX, DOCX or ZIP
                    </p>
                    <p className="text-[10px] text-slate-500">
                      {storageMode === 'local'
                        ? 'Max 25 MB per file on local disk'
                        : 'Large compiled PDFs supported up to your 15 GB Google Drive limit'}
                    </p>
                  </div>
                )}
                <input
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.webp,.gif,.txt,.md,.csv,.doc,.docx,.ppt,.pptx,.xls,.xlsx,.zip"
                  onChange={(e) => handleFileChange(e.target.files?.[0] || null)}
                  className="hidden"
                />
              </label>

              {storageMode === 'google_drive' && (
                <label className="flex items-center gap-2 pt-1 text-[11px] text-slate-600 dark:text-slate-400 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={makeShareableLink}
                    onChange={(e) => setMakeShareableLink(e.target.checked)}
                    className="rounded border-slate-400 text-indigo-600 focus:ring-indigo-500"
                  />
                  <span>Also make Drive link viewable by friends with link (optional)</span>
                </label>
              )}

              {uploadProgress > 0 && (
                <div className="space-y-1 pt-1">
                  <div className="flex justify-between text-[11px] font-semibold text-emerald-500">
                    <span>Uploading directly to your Google Drive...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div className="w-full h-2 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
                    <div
                      className="h-full bg-emerald-500 transition-all duration-200"
                      style={{ width: `${uploadProgress}%` }}
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          {/* External Link Field */}
          {(storageMode === 'external_link' || editingResource?.storageProvider === 'external_link') && (
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300 block">
                Google Drive / OneDrive / Telegram Share URL *
              </label>
              <input
                type="url"
                value={externalUrl}
                onChange={(e) => setExternalUrl(e.target.value)}
                placeholder="https://drive.google.com/file/d/..."
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-indigo-500"
              />
            </div>
          )}

          {/* Title */}
          <div className="space-y-1">
            <label className="font-semibold text-slate-700 dark:text-slate-300 block">
              Resource Title *
            </label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., DBMS Ultimate Combined Class Notes (Ch 1-8)"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-indigo-500"
            />
          </div>

          {/* Course & Category */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300 block">
                Course / Folder
              </label>
              <select
                value={courseId}
                onChange={(e) => setCourseId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-indigo-500 cursor-pointer"
              >
                <option value="general">General / Cross-Course Question Bank</option>
                {courses.map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.courseCode ? `${c.courseCode} — ` : ''}
                    {c.courseName}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1">
              <label className="font-semibold text-slate-700 dark:text-slate-300 block">
                Material Type / Category
              </label>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as ResourceCategory)}
                className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-indigo-500 cursor-pointer"
              >
                {RESOURCE_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Shared By Friend */}
          <div className="space-y-1">
            <label className="font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
              <User className="w-3.5 h-3.5 text-indigo-500" />
              Shared By (Friend / Batchmate / Source)
            </label>
            <input
              type="text"
              value={sharedBy}
              onChange={(e) => setSharedBy(e.target.value)}
              placeholder="e.g., Mehedi Hasan (Sec B) or CR Google Drive"
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-indigo-500"
            />
          </div>

          {/* Description */}
          <div className="space-y-1">
            <label className="font-semibold text-slate-700 dark:text-slate-300 block">
              Description / Topics Covered (Optional)
            </label>
            <textarea
              rows={2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="e.g., Covers 8086 pin diagram, memory segmentation & solved CT papers."
              className="w-full px-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-950 border border-slate-300 dark:border-slate-800 text-slate-900 dark:text-slate-100 focus:outline-hidden focus:border-indigo-500 resize-none"
            />
          </div>

          {/* Pin Toggle */}
          <label className="flex items-center gap-2.5 p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 cursor-pointer">
            <input
              type="checkbox"
              checked={isPinned}
              onChange={(e) => setIsPinned(e.target.checked)}
              className="rounded border-amber-400 text-amber-500 focus:ring-amber-500"
            />
            <Star className={`w-4 h-4 ${isPinned ? 'fill-amber-400 text-amber-400' : 'text-amber-500'}`} />
            <span className="font-semibold">
              Pin as Exam Ultimate PDF (Always appears at the top before exams)
            </span>
          </label>

          {/* Footer Buttons */}
          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 dark:bg-slate-800 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 font-semibold transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={busy}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold shadow-md shadow-indigo-600/25 flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50"
            >
              {busy && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>
                {isEditMode
                  ? 'Save Changes'
                  : storageMode === 'google_drive'
                  ? 'Upload to Google Drive & Save'
                  : storageMode === 'local'
                  ? 'Upload to PC & Save'
                  : 'Save Resource Link'}
              </span>
            </button>
          </div>
        </form>
      </div>
    </div>,
    document.body
  );
};
