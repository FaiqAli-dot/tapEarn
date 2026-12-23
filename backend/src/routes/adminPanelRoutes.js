import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { requireAdminPanel } from '../middleware/adminAuth.js';
import {
  adminPanelLogin,
  adminPanelChangeCredentials,
  adminPanelMe,
  adminListReferralPayouts,
  adminSettleReferralPayout,
  adminListStarsRefunds,
  adminRequestStarsRefund,
  adminRejectStarsRefund,
  adminApproveStarsRefund
} from '../controllers/adminPanelController.js';
import { triggerSeasonRollover } from '../controllers/leagueController.js';

const router = express.Router();

router.post('/login', adminPanelLogin);

router.get('/me', requireAuth, requireAdminPanel, adminPanelMe);
router.post('/credentials', requireAuth, requireAdminPanel, adminPanelChangeCredentials);

router.get(
  '/referral-payouts',
  requireAuth,
  requireAdminPanel,
  adminListReferralPayouts
);
router.post(
  '/referral-payouts/:paymentId/settle',
  requireAuth,
  requireAdminPanel,
  adminSettleReferralPayout
);

router.get('/stars-refunds', requireAuth, requireAdminPanel, adminListStarsRefunds);
router.post(
  '/stars-refunds/:paymentId/request',
  requireAuth,
  requireAdminPanel,
  adminRequestStarsRefund
);
router.post(
  '/stars-refunds/:paymentId/reject',
  requireAuth,
  requireAdminPanel,
  adminRejectStarsRefund
);
router.post(
  '/stars-refunds/:paymentId/approve',
  requireAuth,
  requireAdminPanel,
  adminApproveStarsRefund
);

router.post(
  '/season-rollover',
  requireAuth,
  requireAdminPanel,
  triggerSeasonRollover
);

export default router;
