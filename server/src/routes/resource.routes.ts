import { Router, Request, Response, NextFunction } from 'express';
import multer from 'multer';
import {
  getStudyResources,
  createStudyResource,
  updateStudyResource,
  downloadLocalResourceFile,
  deleteStudyResource,
  resourceUploadMiddleware,
} from '../controllers/resource.controller.js';

const router = Router();

const handleResourceUpload = (req: Request, res: Response, next: NextFunction) => {
  resourceUploadMiddleware.single('file')(req, res, (err: unknown) => {
    if (!err) {
      next();
      return;
    }

    if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
      res.status(413).json({
        success: false,
        message:
          'Local upload exceeds the 25MB limit. Switch to "Auto-Upload to My Google Drive" for unlimited larger files.',
      });
      return;
    }

    const message = err instanceof Error ? err.message : 'File upload validation failed';
    res.status(400).json({ success: false, message });
  });
};

router.route('/')
  .get(getStudyResources)
  .post(handleResourceUpload, createStudyResource);

router.route('/:id')
  .patch(updateStudyResource)
  .delete(deleteStudyResource);

router.get('/:id/file', downloadLocalResourceFile);

export default router;
