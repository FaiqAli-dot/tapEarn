import {
  loginAdminPanel,
  changeAdminPanelCredentials
} from '../services/adminPanelService.js';
import {
  listStarsReferralPayouts,
  settleStarsReferralPayout
} from '../services/adminReferralPayoutService.js';
import {
  approveAndExecuteStarsRefund,
  listStarsRefundCandidates,
  rejectStarsRefund,
  requestStarsRefund
} from '../services/starsRefundService.js';

export async function adminPanelLogin(req, res) {
  try {
    const { username, password } = req.body || {};
    const result = await loginAdminPanel(username, password);
    res.json({ success: true, ...result });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      error: error.message || 'Login failed'
    });
  }
}

export async function adminPanelChangeCredentials(req, res) {
  try {
    const panelUserId = req.auth?.panelUserId;
    if (!panelUserId) {
      return res.status(401).json({
        success: false,
        error: 'Admin panel authentication required'
      });
    }

    const { currentPassword, newUsername, newPassword } = req.body || {};
    const result = await changeAdminPanelCredentials(panelUserId, {
      currentPassword,
      newUsername,
      newPassword
    });

    res.json({ success: true, ...result });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      error: error.message || 'Failed to update credentials'
    });
  }
}

export async function adminPanelMe(req, res) {
  res.json({
    success: true,
    user: {
      id: req.auth?.panelUserId,
      username: req.auth?.username
    }
  });
}

export async function adminListReferralPayouts(req, res) {
  try {
    const data = await listStarsReferralPayouts();
    res.json({ success: true, data });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      error: error.message || 'Failed to list referral payouts'
    });
  }
}

export async function adminSettleReferralPayout(req, res) {
  try {
    const { paymentId } = req.params;
    const { txHash } = req.body || {};
    const data = await settleStarsReferralPayout(paymentId, txHash);
    res.json({ success: true, data });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      error: error.message || 'Failed to settle referral payout'
    });
  }
}

function panelActor(req) {
  return req.auth?.username || req.auth?.panelUserId || 'admin-panel';
}

export async function adminListStarsRefunds(req, res) {
  try {
    const data = await listStarsRefundCandidates();
    res.json({ success: true, data });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      error: error.message || 'Failed to list refunds'
    });
  }
}

export async function adminRequestStarsRefund(req, res) {
  try {
    const data = await requestStarsRefund(req.params.paymentId, panelActor(req));
    res.json({ success: true, data });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      error: error.message || 'Failed to request refund'
    });
  }
}

export async function adminRejectStarsRefund(req, res) {
  try {
    const { reason } = req.body || {};
    const data = await rejectStarsRefund(req.params.paymentId, panelActor(req), reason);
    res.json({ success: true, data });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      error: error.message || 'Failed to reject refund'
    });
  }
}

export async function adminApproveStarsRefund(req, res) {
  try {
    const data = await approveAndExecuteStarsRefund(
      req.params.paymentId,
      panelActor(req)
    );
    res.json({ success: true, data });
  } catch (error) {
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      error: error.message || 'Failed to approve refund'
    });
  }
}
