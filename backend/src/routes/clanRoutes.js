import express from 'express';
import { requireAuth, requirePlayerAuth } from '../middleware/auth.js';
import {
  listClansHandler,
  getMyClanHandler,
  getClanLeaderboardHandler,
  createClanHandler,
  getClanHandler,
  joinClanHandler,
  applyClanHandler,
  listApplicationsHandler,
  reviewApplicationHandler,
  leaveClanHandler,
  kickMemberHandler,
  promoteMemberHandler,
  demoteMemberHandler,
  transferLeadershipHandler,
  getClanQuestsHandler,
  claimClanQuestHandler,
  reportClanHandler
} from '../controllers/clanController.js';

const router = express.Router();

router.use(requireAuth);
router.use(requirePlayerAuth);

router.get('/', listClansHandler);
router.get('/me', getMyClanHandler);
router.get('/leaderboard', getClanLeaderboardHandler);
router.post('/', createClanHandler);
router.post('/join', joinClanHandler);
router.post('/leave', leaveClanHandler);

router.get('/:id', getClanHandler);
router.post('/:id/apply', applyClanHandler);
router.get('/:id/applications', listApplicationsHandler);
router.post('/:id/applications/:applicationId/review', reviewApplicationHandler);
router.post('/:id/kick/:memberKey', kickMemberHandler);
router.post('/:id/promote/:memberKey', promoteMemberHandler);
router.post('/:id/demote/:memberKey', demoteMemberHandler);
router.post('/:id/transfer/:memberKey', transferLeadershipHandler);
router.get('/:id/quests', getClanQuestsHandler);
router.post('/:id/quests/:questId/claim', claimClanQuestHandler);
router.post('/:id/report', reportClanHandler);

export default router;
