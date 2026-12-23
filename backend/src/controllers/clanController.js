import {
  clansEnabled,
  featureDisabledPayload,
  browseClans,
  createClan,
  getMyClan,
  getClanDetail,
  joinClanByCode,
  applyToClan,
  listPendingApplications,
  reviewApplication,
  leaveClan,
  kickMemberByMembershipId,
  promoteMember,
  demoteMember,
  transferLeadership,
  getClanLeaderboard,
  reportClan,
  adminRenameClan,
  adminDisbandClan,
  adminListClans
} from '../services/clanService.js';
import { getClanQuests, claimClanQuest } from '../services/clanQuestService.js';

function disabled(res) {
  return res.status(503).json(featureDisabledPayload());
}

function sendError(res, error) {
  const status = error.status || 500;
  return res.status(status).json({
    success: false,
    error: error.message || 'Clan request failed',
    code: error.code || undefined
  });
}

export async function listClansHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const data = await browseClans({
      q: req.query.q,
      limit: req.query.limit
    });
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function getMyClanHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const data = await getMyClan(req.telegramId);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function getClanLeaderboardHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const data = await getClanLeaderboard({ limit: req.query.limit });
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function createClanHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const data = await createClan(req.telegramId, req.body || {});
    return res.status(201).json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function getClanHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const data = await getClanDetail(req.params.id, req.telegramId);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function joinClanHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const code = req.body?.inviteCode || req.body?.code;
    const data = await joinClanByCode(req.telegramId, code);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function applyClanHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const data = await applyToClan(
      req.telegramId,
      req.params.id,
      req.body?.message
    );
    return res.status(201).json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function listApplicationsHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const data = await listPendingApplications(req.telegramId, req.params.id);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function reviewApplicationHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const decision = req.body?.decision || req.params.decision;
    const data = await reviewApplication(
      req.telegramId,
      req.params.applicationId,
      decision
    );
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function leaveClanHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const data = await leaveClan(req.telegramId);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function kickMemberHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const memberKey = req.params.memberKey || req.body?.memberKey;
    const data = await kickMemberByMembershipId(req.telegramId, memberKey);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function promoteMemberHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const memberKey = req.params.memberKey || req.body?.memberKey;
    const data = await promoteMember(req.telegramId, memberKey);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function demoteMemberHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const memberKey = req.params.memberKey || req.body?.memberKey;
    const data = await demoteMember(req.telegramId, memberKey);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function transferLeadershipHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const memberKey = req.params.memberKey || req.body?.memberKey;
    const data = await transferLeadership(req.telegramId, memberKey);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function getClanQuestsHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const data = await getClanQuests(req.params.id, req.telegramId);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function claimClanQuestHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const questId = req.params.questId || req.body?.questId;
    const data = await claimClanQuest(req.telegramId, req.params.id, questId);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function reportClanHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const data = await reportClan(
      req.telegramId,
      req.params.id,
      req.body?.reason,
      req.body?.detail
    );
    return res.status(201).json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function adminListClansHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const data = await adminListClans({
      limit: req.query.limit,
      status: req.query.status
    });
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function adminRenameClanHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const actor =
      req.auth?.username ||
      req.panelUserId ||
      req.telegramId ||
      'admin-panel';
    const data = await adminRenameClan(actor, req.params.id, req.body?.name);
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}

export async function adminDisbandClanHandler(req, res) {
  try {
    if (!clansEnabled()) return disabled(res);
    const actor =
      req.auth?.username ||
      req.panelUserId ||
      req.telegramId ||
      'admin-panel';
    const data = await adminDisbandClan(
      actor,
      req.params.id,
      req.body?.reason
    );
    return res.json({ success: true, data });
  } catch (error) {
    return sendError(res, error);
  }
}
