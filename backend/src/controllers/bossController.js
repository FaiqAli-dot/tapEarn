import {
  bossEventsEnabled,
  getCurrentBossView,
  getBossLeaderboard
} from '../services/bossEventService.js';
import { settleBossEvent, settleDueBossEvents } from '../services/bossSettlementService.js';

function featureDisabledPayload() {
  return {
    success: false,
    enabled: false,
    feature: 'FEATURE_BOSS_EVENTS',
    error: 'Cooperative boss events are disabled'
  };
}

export async function getCurrentBoss(req, res) {
  try {
    if (!bossEventsEnabled()) {
      return res.status(503).json({
        ...featureDisabledPayload(),
        boss: null
      });
    }
    const data = await getCurrentBossView(req.telegramId);
    return res.json({ success: true, data });
  } catch (error) {
    const status = error.status || (error.message === 'User not found' ? 404 : 500);
    return res.status(status).json({ success: false, error: error.message });
  }
}

export async function getBossLeaderboardHandler(req, res) {
  try {
    if (!bossEventsEnabled()) {
      return res.status(503).json(featureDisabledPayload());
    }
    const limit = req.query.limit ? Number(req.query.limit) : 20;
    const data = await getBossLeaderboard(req.params.id, req.telegramId, { limit });
    return res.json({ success: true, data });
  } catch (error) {
    const status = error.status || 500;
    return res.status(status).json({ success: false, error: error.message });
  }
}

/** Admin/ops: settle one boss or all due bosses. Idempotent. */
export async function triggerBossSettlement(req, res) {
  try {
    if (!bossEventsEnabled()) {
      return res.status(503).json(featureDisabledPayload());
    }
    const bossId = req.body?.bossEventId || req.params?.id || req.query?.bossEventId;
    const result = bossId
      ? await settleBossEvent(bossId)
      : await settleDueBossEvents();
    return res.json({ success: true, data: result });
  } catch (error) {
    const status = error.status || 500;
    return res.status(status).json({ success: false, error: error.message });
  }
}
