import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  X,
  Download,
  ExternalLink,
  Loader2,
  AlertCircle,
  FileText,
} from 'lucide-react';
import type { IStudyResource } from '../../types/academic.js';
import { resourceApi } from '../../api/academicApi.js';
import { getGoogleDriveEmbedUrl } from '../../utils/googleDrive.js';

interface ResourcePreviewModalProps {
  resource: IStudyResource | null;
  onClose: () => void;
}

export const ResourcePreviewModal: React.FC<ResourcePreviewModalProps> = ({
  resource,
  onClose,
}) => {
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const mime = (resource?.mimeType || '').toLowerCase();
  const isPdf = mime === 'application/pdf' || resource?.fileName.toLowerCase().endsWith('.pdf');
  const isImage = mime.startsWith('image/');

  useEffect(() => {
    if (!resource || resource.storageProvider !== 'local') {
      setBlobUrl(null);
      return;
    }

    let revoked = false;
    let objectUrl: string | null = null;

    setIsLoading(true);
    setErrorMsg(null);

    resourceApi
      .fetchLocalFileBlob(resource._id, false)
      .then((blob) => {
        if (revoked) return;
        objectUrl = URL.createObjectURL(blob);
        setBlobUrl(objectUrl);
      })
      .catch((err: unknown) => {
        if (!revoked) {
          setErrorMsg(err instanceof Error ? err.message : 'Failed to load local file preview');
        }
      })
      .finally(() => {
        if (!revoked) setIsLoading(false);
      });

    return () => {
      revoked = true;
      if (objectUrl) {
        URL.revokeObjectURL(objectUrl);
      }
    };
  }, [resource]);

  if (!resource) return null;

  const handleLocalDownload = async () => {
    try {
      const blob = await resourceApi.fetchLocalFileBlob(resource._id, true);
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = resource.fileName || `${resource.title}.pdf`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err: unknown) {
      setErrorMsg(err instanceof Error ? err.message : 'Download failed');
    }
  };

  const driveEmbedUrl =
    resource.storageProvider === 'google_drive' && resource.driveFileId
      ? getGoogleDriveEmbedUrl(resource.driveFileId)
      : null;

  return createPortal(
    <div
      className="fixed inset-0 z-[110] bg-black/85 backdrop-blur-sm flex items-center justify-center p-2.5 sm:p-5"
      onClick={onClose}
    >
      <div
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl w-full max-w-5xl h-[88vh] flex flex-col shadow-2xl overflow-hidden animate-in fade-in zoom-in-95 duration-150"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-4 sm:px-5 py-3 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-slate-100 truncate">
              {resource.title}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate">
              {resource.fileName || resource.category}
              {resource.sharedBy ? ` • Shared by ${resource.sharedBy}` : ''}
            </p>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {resource.storageProvider === 'local' ? (
              <button
                type="button"
                onClick={handleLocalDownload}
                className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                Download
              </button>
            ) : (
              resource.externalUrl && (
                <a
                  href={resource.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  Open Original
                </a>
              )
            )}
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Viewer Body */}
        <div className="flex-1 bg-slate-100 dark:bg-slate-950 flex items-center justify-center overflow-auto p-2">
          {resource.storageProvider === 'local' ? (
            isLoading ? (
              <div className="flex flex-col items-center gap-2 text-slate-500 text-xs">
                <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
                <span>Loading file securely...</span>
              </div>
            ) : errorMsg ? (
              <div className="p-4 rounded-xl bg-rose-950/60 border border-rose-800 text-rose-200 text-xs flex items-center gap-2 max-w-md">
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                <span>{errorMsg}</span>
              </div>
            ) : blobUrl && isImage ? (
              <img
                src={blobUrl}
                alt={resource.title}
                className="max-w-full max-h-full object-contain rounded-xl shadow-lg"
              />
            ) : blobUrl && isPdf ? (
              <iframe
                src={blobUrl}
                title={resource.title}
                className="w-full h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white"
              />
            ) : (
              <div className="text-center space-y-3 p-6">
                <FileText className="w-12 h-12 text-indigo-500 mx-auto" />
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Direct inline preview isn&apos;t supported for this document type ({resource.fileName}).
                </p>
                <button
                  type="button"
                  onClick={handleLocalDownload}
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  Download File
                </button>
              </div>
            )
          ) : driveEmbedUrl ? (
            <iframe
              src={driveEmbedUrl}
              title={resource.title}
              className="w-full h-full rounded-xl border border-slate-200 dark:border-slate-800 bg-white"
              allow="autoplay"
            />
          ) : (
            <div className="text-center space-y-3 p-6 max-w-md">
              <ExternalLink className="w-10 h-10 text-indigo-500 mx-auto" />
              <p className="text-xs text-slate-600 dark:text-slate-300">
                External links open directly in their native platform (Google Drive / OneDrive / Docs).
              </p>
              {resource.externalUrl && (
                <a
                  href={resource.externalUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-4 h-4" />
                  Open in New Tab
                </a>
              )}
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
