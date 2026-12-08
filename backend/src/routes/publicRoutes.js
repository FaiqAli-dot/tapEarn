import express from 'express';
import {
  getPublicAffiliateTrustPayload,
  getPublicTreasuryAddress,
  listPublicSettledReferralPayouts,
  parseSettledPayoutsLimit,
  tonviewerAddressUrl
} from '../services/publicAffiliateTrustService.js';

const router = express.Router();

/**
 * GET /api/public/config
 * Non-sensitive public config (treasury wallet for trust / terms).
 */
router.get('/config', (req, res) => {
  const treasuryAddress = getPublicTreasuryAddress();
  res.json({
    success: true,
    data: {
      treasuryAddress,
      treasuryExplorerUrl: treasuryAddress
        ? tonviewerAddressUrl(treasuryAddress)
        : null
    }
  });
});

/**
 * GET /api/public/settled-referral-payouts?limit=20
 * Last 10–20 settled Stars referral TON payouts (masked wallet, no PII).
 */
router.get('/settled-referral-payouts', async (req, res, next) => {
  try {
    const limit = parseSettledPayoutsLimit(req.query.limit);
    const data = await listPublicSettledReferralPayouts(limit);
    res.json({ success: true, data, limit });
  } catch (error) {
    next(error);
  }
});

/**
 * GET /api/public/affiliate-trust?limit=20
 * Combined treasury + verified payouts feed for the Invite tab.
 */
router.get('/affiliate-trust', async (req, res, next) => {
  try {
    const limit = parseSettledPayoutsLimit(req.query.limit);
    const data = await getPublicAffiliateTrustPayload(limit);
    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

export default router;
