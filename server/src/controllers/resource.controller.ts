import { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { fileURLToPath } from 'url';
import multer from 'multer';
import { prisma } from '../config/db.js';
import {
  RESOURCE_CATEGORIES,
  ResourceCategory,
  STORAGE_PROVIDERS,
  StorageProvider,
} from '../types/academic.types.js';
import {
  buildUserWhere,
  ensureUserExists,
  isValidUUID,
  toDbResourceCategory,
} from '../utils/queryHelper.js';
import { formatStudyResource } from '../utils/serializers.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const UPLOAD_ROOT = process.env.UPLOAD_DIR
  ? path.resolve(process.env.UPLOAD_DIR)
  : path.resolve(__dirname, '../../uploads');
export const MAX_LOCAL_FILE_SIZE = 25 * 1024 * 1024; // 25 MB per local file

const ALLOWED_EXTENSIONS = new Set([
  '.pdf',
  '.png',
  '.jpg',
  '.jpeg',
  '.webp',
  '.gif',
  '.txt',
  '.md',
  '.csv',
  '.doc',
  '.docx',
  '.ppt',
  '.pptx',
  '.xls',
  '.xlsx',
  '.zip',
]);

const BLOCKED_MIMES = new Set([
  'text/html',
  'application/javascript',
  'text/javascript',
  'image/svg+xml',
  'application/x-msdownload',
  'application/x-sh',
]);

const INLINE_PREVIEW_MIMES = new Set([
  'application/pdf',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/gif',
  'text/plain',
]);

const sanitizeUserDir = (userId?: string): string => {
  return (userId || 'shared').replace(/[^a-zA-Z0-9_-]/g, '_');
};

const isSafeHttpUrl = (url: string): boolean => {
  try {
    const parsed = new URL(url.trim());
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
};

const parseBoolean = (val: unknown): boolean => {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'string') return val.toLowerCase() === 'true' || val === '1';
  return false;
};

const resolveStoredPath = (relativePath: string): string | null => {
  if (!relativePath) return null;
  const resolved = path.resolve(UPLOAD_ROOT, relativePath);
  const rootPrefix = UPLOAD_ROOT.endsWith(path.sep) ? UPLOAD_ROOT : `${UPLOAD_ROOT}${path.sep}`;
  if (!resolved.startsWith(rootPrefix)) {
    return null;
  }
  return resolved;
};

const cleanupUploadedFile = (file?: Express.Multer.File) => {
  if (!file?.path) return;
  try {
    if (fs.existsSync(file.path)) {
      fs.unlinkSync(file.path);
    }
  } catch {
    // Ignore cleanup errors
  }
};

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const userDir = path.join(UPLOAD_ROOT, sanitizeUserDir(req.userId));
    fs.mkdirSync(userDir, { recursive: true });
    cb(null, userDir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeExt = ALLOWED_EXTENSIONS.has(ext) ? ext : '';
    cb(null, `${randomUUID()}${safeExt}`);
  },
});

export const resourceUploadMiddleware = multer({
  storage,
  limits: {
    fileSize: MAX_LOCAL_FILE_SIZE,
  },
  fileFilter: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const mime = (file.mimetype || '').toLowerCase();

    if (!ALLOWED_EXTENSIONS.has(ext) || BLOCKED_MIMES.has(mime)) {
      cb(
        new Error(
          `Unsupported or unsafe file type (${ext || mime}). Allowed formats: PDF, PNG, JPG, WEBP, GIF, TXT, DOC/DOCX, PPT/PPTX, XLS/XLSX, CSV, ZIP.`
        )
      );
      return;
    }
    cb(null, true);
  },
});

const RESOURCE_INCLUDE = {
  course: {
    select: { id: true, courseCode: true, courseName: true, color: true, instructor: true },
  },
  semester: {
    select: { id: true, name: true, year: true, term: true, isActive: true },
  },
} as const;

/**
 * GET /api/resources
 * Lists user-scoped study resources with filtering by semester, course (or 'general'), category, pinned, and keyword search.
 */
export const getStudyResources = async (req: Request, res: Response): Promise<void> => {
  try {
    const { semesterId, courseId, category, pinnedOnly, search } = req.query;
    const baseWhere: Record<string, unknown> = {};

    if (semesterId) {
      if (!isValidUUID(String(semesterId))) {
        res.status(400).json({ success: false, message: 'Invalid semester ID format' });
        return;
      }
      baseWhere.semesterId = String(semesterId);
    }

    if (courseId) {
      if (courseId === 'general') {
        baseWhere.courseId = null;
      } else if (isValidUUID(String(courseId))) {
        baseWhere.courseId = String(courseId);
      } else {
        res.status(400).json({ success: false, message: 'Invalid course ID format' });
        return;
      }
    }

    if (category) {
      const cat = String(category) as ResourceCategory;
      if (!RESOURCE_CATEGORIES.includes(cat)) {
        res.status(400).json({
          success: false,
          message: `Invalid resource category. Allowed: ${RESOURCE_CATEGORIES.join(', ')}`,
        });
        return;
      }
      baseWhere.category = toDbResourceCategory(cat);
    }

    if (pinnedOnly === 'true') {
      baseWhere.isPinned = true;
    }

    if (search && typeof search === 'string' && search.trim()) {
      const q = search.trim();
      baseWhere.OR = [
        { title: { contains: q } },
        { fileName: { contains: q } },
        { sharedBy: { contains: q } },
        { description: { contains: q } },
      ];
    }

    const resources = await prisma.studyResource.findMany({
      where: buildUserWhere(req.userId, baseWhere),
      include: RESOURCE_INCLUDE,
      orderBy: [{ isPinned: 'desc' }, { createdAt: 'desc' }],
    });

    const formatted = resources.map(formatStudyResource);
    res.status(200).json({
      success: true,
      count: formatted.length,
      data: formatted,
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to retrieve study resources';
    res.status(500).json({ success: false, message });
  }
};

/**
 * POST /api/resources
 * Creates a study resource via either local disk upload (multipart/form-data) or Google Drive / external link metadata (JSON).
 */
export const createStudyResource = async (req: Request, res: Response): Promise<void> => {
  try {
    const {
      title,
      category = 'Combined Notes',
      storageProvider: rawProvider,
      semesterId: rawSemesterId,
      courseId: rawCourseId,
      fileName: bodyFileName,
      mimeType: bodyMimeType,
      fileSize: bodyFileSize,
      driveFileId,
      externalUrl,
      sharedBy,
      description,
      isPinned,
    } = req.body;

    if (!title || typeof title !== 'string' || !title.trim()) {
      cleanupUploadedFile(req.file);
      res.status(400).json({ success: false, message: 'Resource title is required' });
      return;
    }

    const resolvedCategory = (category || 'Combined Notes') as ResourceCategory;
    if (!RESOURCE_CATEGORIES.includes(resolvedCategory)) {
      cleanupUploadedFile(req.file);
      res.status(400).json({
        success: false,
        message: `Invalid category. Allowed: ${RESOURCE_CATEGORIES.join(', ')}`,
      });
      return;
    }

    const storageProvider = (req.file ? 'local' : rawProvider || 'external_link') as StorageProvider;
    if (!STORAGE_PROVIDERS.includes(storageProvider)) {
      cleanupUploadedFile(req.file);
      res.status(400).json({
        success: false,
        message: `Invalid storageProvider. Allowed: ${STORAGE_PROVIDERS.join(', ')}`,
      });
      return;
    }

    let finalCourseId: string | null = null;
    let finalSemesterId: string | null = null;

    if (rawSemesterId && rawSemesterId !== 'null' && rawSemesterId !== 'general') {
      if (!isValidUUID(String(rawSemesterId))) {
        cleanupUploadedFile(req.file);
        res.status(400).json({ success: false, message: 'Invalid semester ID format' });
        return;
      }
      const sem = await prisma.semester.findFirst({
        where: buildUserWhere(req.userId, { id: String(rawSemesterId) }),
      });
      if (!sem) {
        cleanupUploadedFile(req.file);
        res.status(404).json({
          success: false,
          message: 'Referenced semester does not exist or does not belong to you',
        });
        return;
      }
      finalSemesterId = sem.id;
    }

    if (rawCourseId && rawCourseId !== 'null' && rawCourseId !== 'general') {
      if (!isValidUUID(String(rawCourseId))) {
        cleanupUploadedFile(req.file);
        res.status(400).json({ success: false, message: 'Invalid course ID format' });
        return;
      }
      const course = await prisma.course.findFirst({
        where: buildUserWhere(req.userId, { id: String(rawCourseId) }),
      });
      if (!course) {
        cleanupUploadedFile(req.file);
        res.status(404).json({
          success: false,
          message: 'Referenced course does not exist or does not belong to you',
        });
        return;
      }
      if (finalSemesterId && course.semesterId !== finalSemesterId) {
        cleanupUploadedFile(req.file);
        res.status(400).json({
          success: false,
          message: 'Course does not belong to the selected semester',
        });
        return;
      }
      finalCourseId = course.id;
      if (!finalSemesterId) {
        finalSemesterId = course.semesterId;
      }
    }

    let fileName = '';
    let mimeType = '';
    let fileSize = 0;
    let storagePath = '';
    let finalDriveFileId: string | null = null;
    let finalExternalUrl: string | null = null;

    if (storageProvider === 'local') {
      if (!req.file) {
        res.status(400).json({ success: false, message: 'Please attach a file to upload locally' });
        return;
      }
      fileName = req.file.originalname || path.basename(req.file.path);
      mimeType = req.file.mimetype || 'application/octet-stream';
      fileSize = Number(req.file.size || 0);
      storagePath = path.relative(UPLOAD_ROOT, req.file.path);
    } else if (storageProvider === 'google_drive') {
      if (!driveFileId && !externalUrl) {
        res.status(400).json({
          success: false,
          message: 'driveFileId or externalUrl is required for Google Drive resources',
        });
        return;
      }
      finalDriveFileId = driveFileId ? String(driveFileId).trim() : null;
      if (externalUrl) {
        if (!isSafeHttpUrl(String(externalUrl))) {
          res.status(400).json({
            success: false,
            message: 'External URL must start with https:// or http://',
          });
          return;
        }
        finalExternalUrl = String(externalUrl).trim();
      } else if (finalDriveFileId) {
        finalExternalUrl = `https://drive.google.com/file/d/${encodeURIComponent(finalDriveFileId)}/view`;
      }
      fileName = typeof bodyFileName === 'string' ? bodyFileName.trim() : '';
      mimeType = typeof bodyMimeType === 'string' ? bodyMimeType.trim() : 'application/pdf';
      fileSize = Math.max(0, Number(bodyFileSize || 0) || 0);
    } else {
      // external_link
      if (!externalUrl || typeof externalUrl !== 'string' || !isSafeHttpUrl(externalUrl)) {
        res.status(400).json({
          success: false,
          message: 'A valid https:// or http:// URL is required',
        });
        return;
      }
      finalExternalUrl = externalUrl.trim();
      fileName = typeof bodyFileName === 'string' ? bodyFileName.trim() : '';
      mimeType = typeof bodyMimeType === 'string' ? bodyMimeType.trim() : '';
      fileSize = Math.max(0, Number(bodyFileSize || 0) || 0);
    }

    await ensureUserExists(req.userId, req.user);

    const created = await prisma.studyResource.create({
      data: {
        userId: req.userId ?? null,
        semesterId: finalSemesterId,
        courseId: finalCourseId,
        title: title.trim(),
        category: toDbResourceCategory(resolvedCategory),
        storageProvider,
        fileName,
        mimeType,
        fileSize,
        storagePath,
        driveFileId: finalDriveFileId,
        externalUrl: finalExternalUrl,
        sharedBy: typeof sharedBy === 'string' ? sharedBy.trim() : '',
        description: typeof description === 'string' ? description.trim() : '',
        isPinned: parseBoolean(isPinned),
      },
      include: RESOURCE_INCLUDE,
    });

    res.status(201).json({
      success: true,
      message: 'Study resource saved successfully',
      data: formatStudyResource(created),
    });
  } catch (error: unknown) {
    cleanupUploadedFile(req.file);
    const message = error instanceof Error ? error.message : 'Failed to save study resource';
    res.status(500).json({ success: false, message });
  }
};

/**
 * PATCH /api/resources/:id
 * Updates metadata (title, category, courseId, sharedBy, description, isPinned, externalUrl).
 */
export const updateStudyResource = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    if (!isValidUUID(id)) {
      res.status(400).json({ success: false, message: 'Invalid resource ID format' });
      return;
    }

    const existing = await prisma.studyResource.findFirst({
      where: buildUserWhere(req.userId, { id }),
    });
    if (!existing) {
      res.status(404).json({ success: false, message: 'Study resource not found' });
      return;
    }

    const { title, category, courseId, semesterId, sharedBy, description, isPinned, externalUrl } =
      req.body;
    const updateData: Record<string, unknown> = {};

    if (title !== undefined) {
      if (typeof title !== 'string' || !title.trim()) {
        res.status(400).json({ success: false, message: 'Resource title cannot be empty' });
        return;
      }
      updateData.title = title.trim();
    }

    if (category !== undefined) {
      if (!RESOURCE_CATEGORIES.includes(category as ResourceCategory)) {
        res.status(400).json({
          success: false,
          message: `Invalid category. Allowed: ${RESOURCE_CATEGORIES.join(', ')}`,
        });
        return;
      }
      updateData.category = toDbResourceCategory(category as ResourceCategory);
    }

    if (semesterId !== undefined) {
      if (semesterId === null || semesterId === '' || semesterId === 'general') {
        updateData.semesterId = null;
      } else if (isValidUUID(String(semesterId))) {
        const sem = await prisma.semester.findFirst({
          where: buildUserWhere(req.userId, { id: String(semesterId) }),
        });
        if (!sem) {
          res.status(404).json({
            success: false,
            message: 'Referenced semester does not exist or does not belong to you',
          });
          return;
        }
        updateData.semesterId = sem.id;
      } else {
        res.status(400).json({ success: false, message: 'Invalid semester ID format' });
        return;
      }
    }

    if (courseId !== undefined) {
      if (courseId === null || courseId === '' || courseId === 'general') {
        updateData.courseId = null;
      } else if (isValidUUID(String(courseId))) {
        const course = await prisma.course.findFirst({
          where: buildUserWhere(req.userId, { id: String(courseId) }),
        });
        if (!course) {
          res.status(404).json({
            success: false,
            message: 'Referenced course does not exist or does not belong to you',
          });
          return;
        }
        updateData.courseId = course.id;
        if (updateData.semesterId === undefined) {
          updateData.semesterId = course.semesterId;
        }
      } else {
        res.status(400).json({ success: false, message: 'Invalid course ID format' });
        return;
      }
    }

    if (externalUrl !== undefined) {
      if (externalUrl === null || externalUrl === '') {
        if (existing.storageProvider === 'external_link') {
          res.status(400).json({
            success: false,
            message: 'External link resource must keep a valid URL',
          });
          return;
        }
        updateData.externalUrl = null;
      } else if (isSafeHttpUrl(String(externalUrl))) {
        updateData.externalUrl = String(externalUrl).trim();
      } else {
        res.status(400).json({
          success: false,
          message: 'External URL must start with https:// or http://',
        });
        return;
      }
    }

    if (sharedBy !== undefined) {
      updateData.sharedBy = typeof sharedBy === 'string' ? sharedBy.trim() : '';
    }
    if (description !== undefined) {
      updateData.description = typeof description === 'string' ? description.trim() : '';
    }
    if (isPinned !== undefined) {
      updateData.isPinned = parseBoolean(isPinned);
    }

    const updated = await prisma.studyResource.update({
      where: { id },
      data: updateData,
      include: RESOURCE_INCLUDE,
    });

    res.status(200).json({
      success: true,
      message: 'Study resource updated successfully',
      data: formatStudyResource(updated),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to update study resource';
    res.status(500).json({ success: false, message });
  }
};

/**
 * GET /api/resources/:id/file
 * Authenticated stream endpoint for local files (never exposes unauthenticated static folder).
 */
export const downloadLocalResourceFile = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    if (!isValidUUID(id)) {
      res.status(400).json({ success: false, message: 'Invalid resource ID format' });
      return;
    }

    const resource = await prisma.studyResource.findFirst({
      where: buildUserWhere(req.userId, { id }),
    });
    if (!resource) {
      res.status(404).json({ success: false, message: 'Study resource not found' });
      return;
    }

    if (resource.storageProvider !== 'local' || !resource.storagePath) {
      res.status(400).json({
        success: false,
        message: 'This resource is hosted remotely, not stored locally on disk',
      });
      return;
    }

    const resolved = resolveStoredPath(resource.storagePath);
    if (!resolved || !fs.existsSync(resolved)) {
      res.status(404).json({ success: false, message: 'Local file not found on server disk' });
      return;
    }

    const forceDownload = req.query.download === '1' || req.query.download === 'true';
    const mime = resource.mimeType || 'application/octet-stream';
    const canInline = !forceDownload && INLINE_PREVIEW_MIMES.has(mime.toLowerCase());
    const safeFilename = (resource.fileName || 'study-resource')
      .replace(/["\\\r\n]/g, '_')
      .trim();

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Type', mime);
    res.setHeader(
      'Content-Disposition',
      `${canInline ? 'inline' : 'attachment'}; filename="${safeFilename}"`
    );

    fs.createReadStream(resolved).pipe(res);
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to stream resource file';
    res.status(500).json({ success: false, message });
  }
};

/**
 * DELETE /api/resources/:id
 * Deletes a user-owned resource from MySQL and removes its local disk file if applicable.
 */
export const deleteStudyResource = async (req: Request, res: Response): Promise<void> => {
  try {
    const id = req.params.id as string;
    if (!isValidUUID(id)) {
      res.status(400).json({ success: false, message: 'Invalid resource ID format' });
      return;
    }

    const existing = await prisma.studyResource.findFirst({
      where: buildUserWhere(req.userId, { id }),
    });
    if (!existing) {
      res.status(404).json({ success: false, message: 'Study resource not found' });
      return;
    }

    const deleted = await prisma.studyResource.delete({
      where: { id },
    });

    if (existing.storageProvider === 'local' && existing.storagePath) {
      const resolved = resolveStoredPath(existing.storagePath);
      if (resolved && fs.existsSync(resolved)) {
        try {
          fs.unlinkSync(resolved);
        } catch {
          // Best-effort cleanup
        }
      }
    }

    res.status(200).json({
      success: true,
      message: 'Study resource deleted successfully',
      data: formatStudyResource(deleted),
    });
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : 'Failed to delete study resource';
    res.status(500).json({ success: false, message });
  }
};
