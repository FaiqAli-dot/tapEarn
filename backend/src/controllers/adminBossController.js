import {
  bossEventsEnabled,
  createBossEvent,
  listBossEvents,
  cancelBossEvent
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

function actorId(req) {
  return req.adminPanelUser?.username || req.telegramId || 'admin';
}

export async function adminListBossEvents(req, res) {
  try {
    if (!bossEventsEnabled()) {
      return res.status(503).json(featureDisabledPayload());
    }
    const limit = req.query.limit ? Number(req.query.limit) : 50;
    const events = await listBossEvents({ limit });
    return res.json({ success: true, data: events });
  } catch (error) {
    const status = error.status || 500;
    return res.status(status).json({ success: false, error: error.message });
  }
}

export async function adminCreateBossEvent(req, res) {
  try {
    if (!bossEventsEnabled()) {
      return res.status(503).json(featureDisabledPayload());
    }
    const boss = await createBossEvent(req.body || {}, actorId(req));
    return res.status(201).json({ success: true, data: boss });
  } catch (error) {
    const status = error.status || 500;
    return res.status(status).json({ success: false, error: error.message });
  }
}

export async function adminCancelBossEvent(req, res) {
  try {
    if (!bossEventsEnabled()) {
      return res.status(503).json(featureDisabledPayload());
    }
    const boss = await cancelBossEvent(req.params.id, actorId(req));
    return res.json({ success: true, data: boss });
  } catch (error) {
    const status = error.status || 500;
    return res.status(status).json({ success: false, error: error.message });
  }
}

export async function adminSettleBossEvent(req, res) {
  try {
    if (!bossEventsEnabled()) {
      return res.status(503).json(featureDisabledPayload());
    }
    const bossId = req.params.id;
    const result = bossId
      ? await settleBossEvent(bossId)
      : await settleDueBossEvents();
    return res.json({ success: true, data: result });
  } catch (error) {
    const status = error.status || 500;
    return res.status(status).json({ success: false, error: error.message });
  }
}
