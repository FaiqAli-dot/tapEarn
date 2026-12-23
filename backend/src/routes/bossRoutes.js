import express from 'express';
import { requireAuth, requirePlayerAuth } from '../middleware/auth.js';
import {
  getCurrentBoss,
  getBossLeaderboardHandler
} from '../controllers/bossController.js';

const router = express.Router();

router.use(requireAuth);
router.use(requirePlayerAuth);

router.get('/current', getCurrentBoss);
router.get('/:id/leaderboard', getBossLeaderboardHandler);

export default router;
