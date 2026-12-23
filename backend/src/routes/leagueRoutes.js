import express from 'express';
import { requireAuth, requirePlayerAuth } from '../middleware/auth.js';
import {
  getCurrentLeague,
  getLeagueHistoryHandler
} from '../controllers/leagueController.js';

const router = express.Router();

router.use(requireAuth);
router.use(requirePlayerAuth);

router.get('/current', getCurrentLeague);
router.get('/history', getLeagueHistoryHandler);

export default router;
