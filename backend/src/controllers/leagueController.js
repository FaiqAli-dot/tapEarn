import {
  getCurrentLeagueView,
  getLeagueHistory,
  weeklyLeaguesEnabled
} from '../services/seasonService.js';
import { runDueSeasonRollovers, rolloverSeason } from '../services/seasonRolloverService.js';

function featureDisabledPayload() {
  return {
    success: false,
    enabled: false,
    feature: 'FEATURE_WEEKLY_LEAGUES',
    error: 'Weekly leagues are disabled'
  };
}

export async function getCurrentLeague(req, res) {
  try {
    if (!weeklyLeaguesEnabled()) {
      return res.status(503).json(featureDisabledPayload());
    }
    const data = await getCurrentLeagueView(req.telegramId);
    return res.json({ success: true, data });
  } catch (error) {
    const status = error.message === 'User not found' ? 404 : 500;
    return res.status(status).json({ success: false, error: error.message });
  }
}

export async function getLeagueHistoryHandler(req, res) {
  try {
    if (!weeklyLeaguesEnabled()) {
      return res.status(503).json({
        ...featureDisabledPayload(),
        data: { enabled: false, entries: [] }
      });
    }
    const limit = req.query.limit ? Number(req.query.limit) : 20;
    const data = await getLeagueHistory(req.telegramId, limit);
    return res.json({ success: true, data });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
}

/** Admin/ops: run due rollovers (also safe to call from CLI). */
export async function triggerSeasonRollover(req, res) {
  try {
    if (!weeklyLeaguesEnabled()) {
      return res.status(503).json(featureDisabledPayload());
    }
    const seasonKey = req.body?.seasonKey || req.query?.seasonKey;
    const result = seasonKey
      ? await rolloverSeason(seasonKey)
      : await runDueSeasonRollovers();
    return res.json({ success: true, data: result });
  } catch (error) {
    return res.status(500).json({ success: false, error: error.message });
  }
}
