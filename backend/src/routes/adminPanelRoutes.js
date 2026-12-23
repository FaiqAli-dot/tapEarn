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
import {
  adminListBossEvents,
  adminCreateBossEvent,
  adminCancelBossEvent,
  adminSettleBossEvent
} from '../controllers/adminBossController.js';
import {
  adminListClansHandler,
  adminRenameClanHandler,
  adminDisbandClanHandler
} from '../controllers/clanController.js';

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

router.get('/boss-events', requireAuth, requireAdminPanel, adminListBossEvents);
router.post('/boss-events', requireAuth, requireAdminPanel, adminCreateBossEvent);
router.post(
  '/boss-events/:id/cancel',
  requireAuth,
  requireAdminPanel,
  adminCancelBossEvent
);
router.post(
  '/boss-events/:id/settle',
  requireAuth,
  requireAdminPanel,
  adminSettleBossEvent
);

router.get('/clans', requireAuth, requireAdminPanel, adminListClansHandler);
router.post(
  '/clans/:id/rename',
  requireAuth,
  requireAdminPanel,
  adminRenameClanHandler
);
router.post(
  '/clans/:id/disband',
  requireAuth,
  requireAdminPanel,
  adminDisbandClanHandler
);

export default router;
