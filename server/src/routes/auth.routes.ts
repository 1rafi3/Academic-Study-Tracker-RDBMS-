import { Router } from 'express';
import {
  claimLegacyData,
  getLegacyStatus,
  localLogin,
  localRegister,
  getDemoAccounts,
} from '../controllers/auth.controller.js';
import { requireAuth } from '../middleware/auth.middleware.js';

const router = Router();

// Public RDBMS authentication & demo account listing
router.post('/local-login', localLogin);
router.post('/local-register', localRegister);
router.get('/demo-accounts', getDemoAccounts);

/**
 * GET /api/auth/legacy-status
 * Checks if there is unassigned legacy data to claim.
 */
router.get('/legacy-status', requireAuth, getLegacyStatus);

/**
 * POST /api/auth/claim-legacy-data
 * Protected endpoint to claim unassigned legacy data.
 */
router.post('/claim-legacy-data', requireAuth, claimLegacyData);

export default router;
