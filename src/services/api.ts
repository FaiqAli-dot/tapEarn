import type {
  AdminBossEvent,
  AdminClanRow,
  BossCompactState,
  BossLeaderboardData,
  Campaign,
  CampaignType,
  ClanJoinMode,
  ClanLeaderboardEntry,
  ClanQuestView,
  ClanSummary,
  EngagementData,
  LeaderboardEntry,
  LeaderboardMyRank,
  LeaderboardType,
  LeagueCurrentData,
  LeagueHistoryEntry,
  PointHistoryEntry,
} from '../types/game';

const SESSION_TOKEN_KEY = 'tapearn_session_token';
const ADMIN_PANEL_TOKEN_KEY = 'yorza_admin_panel_token';
const API_BASE_STORAGE_KEY = 'tapearn_api_base_url';
const PRODUCTION_API_BASE_URL = 'https://yorza.onrender.com/api';

function builtInApiBaseUrl(): string {
  const fromEnv = (import.meta as any).env?.VITE_API_BASE_URL as string | undefined;
  if (fromEnv) return fromEnv;
  if (typeof window !== 'undefined' && window.location.hostname === 'faiqali-dot.github.io') {
    return PRODUCTION_API_BASE_URL;
  }
  return 'http://localhost:3001/api';
}

/**
 * HTTPS pages cannot call http:// (mixed content → "Failed to fetch").
 */
function isUsableApiBase(url: string): boolean {
  if (typeof window === 'undefined') return true;
  if (window.location.protocol === 'https:' && url.startsWith('http://')) {
    return false;
  }
  return true;
}

/**
 * Normalize an API base so callers can pass either
 * `https://host/api` or `https://host` (we append `/api`).
 */
export function normalizeApiBaseUrl(raw: string): string {
  const trimmed = raw.trim().replace(/\/+$/, '');
  if (!trimmed) return builtInApiBaseUrl();
  if (/\/api$/i.test(trimmed)) return trimmed;
  return `${trimmed}/api`;
}

function apiParamFromLocation(): string | null {
  if (typeof window === 'undefined') return null;
  const fromSearch = new URLSearchParams(window.location.search).get('api');
  if (fromSearch) return fromSearch;
  const hash = window.location.hash.startsWith('#')
    ? window.location.hash.slice(1)
    : window.location.hash;
  if (!hash) return null;
  return new URLSearchParams(hash.startsWith('?') ? hash.slice(1) : hash).get('api');
}

/**
 * Resolve API base at runtime so a GitHub Pages build can point at a
 * tunnel/public HTTPS backend without rebuilding:
 *   ?api=https://xxxx.ngrok-free.app
 * Persists to localStorage when set via query param.
 */
export function getApiBaseUrl(): string {
  const fallback = builtInApiBaseUrl();
  if (typeof window === 'undefined') {
    return fallback;
  }

  try {
    const fromQuery = apiParamFromLocation();
    if (fromQuery) {
      const normalized = normalizeApiBaseUrl(fromQuery);
      if (isUsableApiBase(normalized)) {
        localStorage.setItem(API_BASE_STORAGE_KEY, normalized);
        return normalized;
      }
    }

    const stored = localStorage.getItem(API_BASE_STORAGE_KEY);
    if (stored && isUsableApiBase(stored)) return stored;
  } catch {
    // ignore storage / URL errors and fall through
  }

  return fallback;
}

export interface WalletStatePayload {
  walletConnected: boolean;
  walletAddress?: string;
}

export interface AdminCampaign {
  _id: string;
  type: CampaignType;
  title: string;
  description?: string;
  url?: string;
  thumbnail?: string;
  rewardPoints: number;
  startDate?: string;
  endDate?: string | null;
  maxCompletions?: number | null;
  status: string;
  completionCount?: number;
}

export interface AdminCampaignStats {
  campaign: AdminCampaign;
  completionCount: number;
  totalRewardDistributed: number;
  status: string;
}

export interface AdminReferralPayout {
  paymentId: string;
  confirmedAt: string | null;
  fragmentHoldEndsAt: string | null;
  isCleared21Days: boolean;
  referrerTelegramId: string | null;
  referrerUsername: string | null;
  referrerWalletAddress: string | null;
  referrerShareStars: number;
  referrerShareStatus: 'PENDING' | 'SETTLED' | 'NONE' | 'VOIDED' | string;
  settlementTxHash: string | null;
  settledAt?: string | null;
  explorerUrl?: string | null;
  referredUserId?: string | null;
}

export interface AdminStarsRefund {
  paymentId: string;
  userId: string;
  status: string;
  starsAmount: number | null;
  telegramPaymentChargeId: string | null;
  confirmedAt: string | null;
  subscriptionStartsAt: string | null;
  subscriptionExpiresAt: string | null;
  entitlementStartsAt?: string | null;
  entitlementEndsAt?: string | null;
  referrerShareStars: number;
  referrerShareStatus: string;
  refundStatus: string;
  refundRequestedAt: string | null;
  refundRequestedBy: string | null;
  refundApprovedBy: string | null;
  refundExecutedAt: string | null;
  refundProcessingStartedAt?: string | null;
  refundProcessingStale?: boolean;
  refundLog: Array<{ action: string; actor: string | null; detail?: string; at: string }>;
  settledReferralWarning?: boolean;
  isAutoRenewInvoice: boolean;
  isRecurring: boolean;
}

class ApiService {
  private userId: string | null = null;
  private sessionToken: string | null = null;
  private adminPanelToken: string | null = null;

  constructor() {
    if (typeof window !== 'undefined') {
      this.sessionToken = localStorage.getItem(SESSION_TOKEN_KEY);
      this.adminPanelToken = localStorage.getItem(ADMIN_PANEL_TOKEN_KEY);
      getApiBaseUrl();
    }
  }

  setUserId(userId: string) {
    this.userId = userId;
  }

  setSessionToken(token: string | null) {
    this.sessionToken = token;
    if (typeof window === 'undefined') return;
    if (token) {
      localStorage.setItem(SESSION_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(SESSION_TOKEN_KEY);
    }
  }

  getSessionToken() {
    return this.sessionToken;
  }

  setAdminPanelToken(token: string | null) {
    this.adminPanelToken = token;
    if (typeof window === 'undefined') return;
    if (token) {
      localStorage.setItem(ADMIN_PANEL_TOKEN_KEY, token);
    } else {
      localStorage.removeItem(ADMIN_PANEL_TOKEN_KEY);
    }
  }

  getAdminPanelToken() {
    return this.adminPanelToken;
  }

  clearAdminPanelSession() {
    this.setAdminPanelToken(null);
  }

  clearSession() {
    this.setSessionToken(null);
    this.userId = null;
  }

  private async request(
    endpoint: string,
    options: RequestInit = {},
    authMode: 'session' | 'admin-panel' | 'none' = 'session'
  ) {
    const url = `${getApiBaseUrl()}${endpoint}`;

    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers as Record<string, string> | undefined),
    };

    if (authMode === 'admin-panel' && this.adminPanelToken) {
      headers.Authorization = `Bearer ${this.adminPanelToken}`;
    } else if (authMode === 'session' && this.sessionToken) {
      headers.Authorization = `Bearer ${this.sessionToken}`;
    }

    const config: RequestInit = {
      ...options,
      headers,
    };

    try {
      const response = await fetch(url, config);
      const data = await response.json();

      if (!response.ok) {
        const err = new Error(data.error || 'API request failed') as Error & { status?: number };
        err.status = response.status;
        throw err;
      }

      return data;
    } catch (error) {
      console.error('API request failed:', error);
      if (error instanceof TypeError) {
        throw new Error(`Failed to fetch ${url}`);
      }
      throw error;
    }
  }

  async authenticateWithTelegram(initData: string, startParam?: string | null) {
    const result = await this.request('/auth/telegram', {
      method: 'POST',
      body: JSON.stringify({ initData, startParam: startParam || null }),
    });
    if (result.token) {
      this.setSessionToken(result.token);
      if (result.user?.telegramId) {
        this.setUserId(result.user.telegramId);
      }
    }
    return result;
  }

  async authenticateDev(payload: {
    telegramId: string;
    username?: string;
    firstName?: string;
    lastName?: string;
    start?: string | null;
  }) {
    const result = await this.request('/auth/dev', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    if (result.token) {
      this.setSessionToken(result.token);
      if (result.user?.telegramId) {
        this.setUserId(result.user.telegramId);
      }
    }
    return result;
  }

  async getAuthMe() {
    return this.request('/auth/me');
  }

  async initUser() {
    return this.request('/users/init');
  }

  async getUserProfile() {
    return this.request('/users/me');
  }

  async getGameState() {
    return this.request('/users/game-state');
  }

  /** Wallet-only game-state sync (server rejects points/totalTaps). */
  async updateWalletState(payload: WalletStatePayload) {
    return this.request('/users/game-state', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async tap() {
    return this.request('/users/tap', { method: 'POST' });
  }

  async syncTaps(tapCount: number) {
    return this.request('/users/sync-taps', {
      method: 'POST',
      body: JSON.stringify({ tapCount }),
    });
  }

  async completeDailyTask(taskId: string) {
    return this.request('/users/complete-task', {
      method: 'POST',
      body: JSON.stringify({ taskId }),
    });
  }

  async getEngagement(): Promise<EngagementData> {
    const result = await this.request('/users/engagement');
    return result.data;
  }

  async completeQuest(questId: string) {
    return this.request(`/users/quests/${encodeURIComponent(questId)}/complete`, {
      method: 'POST',
    });
  }

  async claimAllPrimaryQuestBonus() {
    return this.request('/users/quests/claim-all-primary-bonus', { method: 'POST' });
  }

  async purchaseUpgrade(upgradeId: string) {
    return this.request('/users/purchase-upgrade', {
      method: 'POST',
      body: JSON.stringify({ upgradeId }),
    });
  }

  async getAvailableUpgrades() {
    return this.request('/users/upgrades');
  }

  async resetDailyTasks() {
    return this.request('/users/reset-daily-tasks', { method: 'POST' });
  }

  async getLeaderboard(
    type: LeaderboardType = 'points',
    limit: number = 10
  ): Promise<{ data: LeaderboardEntry[]; myRank: LeaderboardMyRank | null }> {
    const result = await this.request(
      `/users/leaderboard?type=${encodeURIComponent(type)}&limit=${limit}`
    );
    return { data: result.data, myRank: result.myRank ?? null };
  }

  async getCampaigns(): Promise<Campaign[]> {
    const result = await this.request('/campaigns');
    return result.data;
  }

  async completeCampaign(campaignId: string) {
    return this.request(`/campaigns/${campaignId}/complete`, { method: 'POST' });
  }

  /** Returns true if the current session has admin JWT access to video-codes. */
  async checkAdminAccess(): Promise<boolean> {
    try {
      await this.request('/video-codes');
      return true;
    } catch (error: any) {
      if (error?.status === 403 || error?.status === 401) return false;
      throw error;
    }
  }

  async getVideoCode(taskId: string) {
    const result = await this.request(`/video-codes/${taskId}`, { method: 'GET' });
    return result.data;
  }

  async verifyVideoCode(taskId: string, enteredCode: string) {
    const result = await this.request('/video-codes/verify', {
      method: 'POST',
      body: JSON.stringify({ taskId, enteredCode }),
    });
    return result.data;
  }

  async getAllVideoCodes(authMode: 'session' | 'admin-panel' = 'session') {
    const result = await this.request('/video-codes', { method: 'GET' }, authMode);
    return result.data;
  }

  async createOrUpdateVideoCode(
    taskId: string,
    data: {
      videoUrl: string;
      code: string;
      hint?: string;
      timeToShow?: number;
      points?: number;
      isActive?: boolean;
    },
    authMode: 'session' | 'admin-panel' = 'session'
  ) {
    const result = await this.request(
      `/video-codes/${taskId}`,
      {
        method: 'POST',
        body: JSON.stringify(data),
      },
      authMode
    );
    return result.data;
  }

  async deleteVideoCode(taskId: string, authMode: 'session' | 'admin-panel' = 'session') {
    const result = await this.request(`/video-codes/${taskId}`, { method: 'DELETE' }, authMode);
    return result.data;
  }

  async getTonProofChallenge() {
    return this.request('/ton-proof/challenge', { method: 'POST' });
  }

  async verifyTonProof(payload: {
    address: string
    publicKey: string
    proof: {
      timestamp: number
      domain: { lengthBytes: number; value: string }
      payload: string
      signature: string
      state_init: string
    }
  }) {
    return this.request('/ton-proof/verify', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
  }

  async createStarsInvoice(): Promise<{
    success: boolean
    invoiceLink: string
    paymentId: string
    stars: number
    autoRenew?: boolean
  }> {
    return this.request('/payments/stars/invoice', { method: 'POST' });
  }

  async getStarsInvoice(paymentId: string): Promise<{
    success: boolean
    paymentId: string
    status: string
    stars: number
    referrerShareStars: number
    referrerShareStatus: string
    subscriptionExpiresAt: string | null
  }> {
    return this.request(`/payments/stars/${encodeURIComponent(paymentId)}`);
  }

  async getPaymentHistory() {
    return this.request('/payments/history');
  }

  /** Public affiliate trust payload (no auth): treasury + recent settled referral payouts. */
  async getPublicAffiliateTrust(limit = 20): Promise<{
    treasuryAddress: string | null
    treasuryExplorerUrl: string | null
    settledPayouts: Array<{
      maskedWallet: string
      referrerShareStars: number
      amountLabel: string
      settlementTxHash: string
      explorerUrl: string
      settledAt: string | null
    }>
    settledPayoutsLimit: number
  }> {
    const result = await this.request(
      `/public/affiliate-trust?limit=${encodeURIComponent(String(limit))}`,
      {},
      'none'
    );
    return result.data;
  }

  async getPublicConfig(): Promise<{
    treasuryAddress: string | null
    treasuryExplorerUrl: string | null
  }> {
    const result = await this.request('/public/config', {}, 'none');
    return result.data;
  }

  async getPointHistory(limit = 50): Promise<PointHistoryEntry[]> {
    const result = await this.request(
      `/users/point-history?limit=${encodeURIComponent(String(limit))}`
    );
    return result.data;
  }

  async getCurrentLeague(): Promise<LeagueCurrentData> {
    try {
      const result = await this.request('/leagues/current');
      return result.data as LeagueCurrentData;
    } catch (error: any) {
      if (error?.status === 503) {
        return { enabled: false, feature: 'FEATURE_WEEKLY_LEAGUES' };
      }
      throw error;
    }
  }

  async getLeagueHistory(limit = 20): Promise<{
    enabled: boolean
    entries: LeagueHistoryEntry[]
    feature?: string
  }> {
    try {
      const result = await this.request(
        `/leagues/history?limit=${encodeURIComponent(String(limit))}`
      );
      return result.data;
    } catch (error: any) {
      if (error?.status === 503) {
        return { enabled: false, feature: 'FEATURE_WEEKLY_LEAGUES', entries: [] };
      }
      throw error;
    }
  }

  async getCurrentBoss(): Promise<{
    enabled: boolean
    feature?: string
    boss: BossCompactState | null
  }> {
    try {
      const result = await this.request('/boss/current');
      return result.data;
    } catch (error: any) {
      if (error?.status === 503) {
        return { enabled: false, feature: 'FEATURE_BOSS_EVENTS', boss: null };
      }
      throw error;
    }
  }

  async getBossLeaderboard(
    bossEventId: string,
    limit = 20
  ): Promise<BossLeaderboardData> {
    const result = await this.request(
      `/boss/${encodeURIComponent(bossEventId)}/leaderboard?limit=${encodeURIComponent(String(limit))}`
    );
    return result.data;
  }

  async adminListBossEvents(): Promise<AdminBossEvent[]> {
    const result = await this.request('/admin-panel/boss-events', {}, 'admin-panel');
    return result.data;
  }

  async adminCreateBossEvent(payload: {
    name: string
    description?: string
    maxHp: number
    startsAt: string
    endsAt: string
    minContribution?: number
    milestoneYp?: Record<number, number>
  }): Promise<AdminBossEvent> {
    const result = await this.request(
      '/admin-panel/boss-events',
      { method: 'POST', body: JSON.stringify(payload) },
      'admin-panel'
    );
    return result.data;
  }

  async adminCancelBossEvent(id: string): Promise<AdminBossEvent> {
    const result = await this.request(
      `/admin-panel/boss-events/${encodeURIComponent(id)}/cancel`,
      { method: 'POST', body: JSON.stringify({}) },
      'admin-panel'
    );
    return result.data;
  }

  async adminSettleBossEvent(id: string) {
    return this.request(
      `/admin-panel/boss-events/${encodeURIComponent(id)}/settle`,
      { method: 'POST', body: JSON.stringify({}) },
      'admin-panel'
    );
  }

  async adminPanelLogin(username: string, password: string) {
    const result = await this.request(
      '/admin-panel/login',
      {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      },
      'none'
    );
    if (result.token) {
      this.setAdminPanelToken(result.token);
    }
    return result;
  }

  async adminPanelMe() {
    return this.request('/admin-panel/me', {}, 'admin-panel');
  }

  async adminPanelChangeCredentials(payload: {
    currentPassword: string;
    newUsername?: string;
    newPassword?: string;
  }) {
    const result = await this.request(
      '/admin-panel/credentials',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      },
      'admin-panel'
    );
    if (result.token) {
      this.setAdminPanelToken(result.token);
    }
    return result;
  }

  async adminListCampaigns(): Promise<AdminCampaign[]> {
    const result = await this.request('/admin/campaigns', {}, 'admin-panel');
    return result.data;
  }

  async adminCreateCampaign(payload: {
    title: string;
    url?: string;
    type?: CampaignType;
    rewardPoints?: number;
    description?: string;
    status?: string;
  }): Promise<AdminCampaign> {
    const result = await this.request(
      '/admin/campaigns',
      { method: 'POST', body: JSON.stringify(payload) },
      'admin-panel'
    );
    return result.data;
  }

  async adminUpdateCampaign(
    id: string,
    payload: Partial<{
      title: string;
      url: string;
      type: CampaignType;
      rewardPoints: number;
      description: string;
      status: string;
    }>
  ): Promise<AdminCampaign> {
    const result = await this.request(
      `/admin/campaigns/${id}`,
      { method: 'PATCH', body: JSON.stringify(payload) },
      'admin-panel'
    );
    return result.data;
  }

  async adminDeactivateCampaign(id: string): Promise<AdminCampaign> {
    const result = await this.request(
      `/admin/campaigns/${id}/deactivate`,
      { method: 'POST' },
      'admin-panel'
    );
    return result.data;
  }

  async adminDeleteCampaign(id: string): Promise<AdminCampaign> {
    const result = await this.request(
      `/admin/campaigns/${id}`,
      { method: 'DELETE' },
      'admin-panel'
    );
    return result.data;
  }

  async adminCampaignStats(id: string): Promise<AdminCampaignStats> {
    const result = await this.request(`/admin/campaigns/${id}/stats`, {}, 'admin-panel');
    return result.data;
  }

  async adminListReferralPayouts(): Promise<AdminReferralPayout[]> {
    const result = await this.request('/admin-panel/referral-payouts', {}, 'admin-panel');
    return result.data;
  }

  async adminSettleReferralPayout(
    paymentId: string,
    txHash: string
  ): Promise<AdminReferralPayout> {
    const result = await this.request(
      `/admin-panel/referral-payouts/${encodeURIComponent(paymentId)}/settle`,
      { method: 'POST', body: JSON.stringify({ txHash }) },
      'admin-panel'
    );
    return result.data;
  }

  async adminListStarsRefunds(): Promise<AdminStarsRefund[]> {
    const result = await this.request('/admin-panel/stars-refunds', {}, 'admin-panel');
    return result.data;
  }

  async adminRequestStarsRefund(paymentId: string): Promise<AdminStarsRefund> {
    const result = await this.request(
      `/admin-panel/stars-refunds/${encodeURIComponent(paymentId)}/request`,
      { method: 'POST', body: JSON.stringify({}) },
      'admin-panel'
    );
    return result.data;
  }

  async adminRejectStarsRefund(paymentId: string, reason = ''): Promise<AdminStarsRefund> {
    const result = await this.request(
      `/admin-panel/stars-refunds/${encodeURIComponent(paymentId)}/reject`,
      { method: 'POST', body: JSON.stringify({ reason }) },
      'admin-panel'
    );
    return result.data;
  }

  async adminApproveStarsRefund(paymentId: string): Promise<AdminStarsRefund> {
    const result = await this.request(
      `/admin-panel/stars-refunds/${encodeURIComponent(paymentId)}/approve`,
      { method: 'POST', body: JSON.stringify({}) },
      'admin-panel'
    );
    return result.data;
  }

  async getMyClan(): Promise<{
    enabled?: boolean
    feature?: string
    clan: ClanSummary | null
    membership: { role: string; joinedAt: string } | null
  }> {
    try {
      const result = await this.request('/clans/me');
      return result.data;
    } catch (error: any) {
      if (error?.status === 503) {
        return { enabled: false, feature: 'FEATURE_CLANS', clan: null, membership: null };
      }
      throw error;
    }
  }

  async browseClans(q = '', limit = 20): Promise<ClanSummary[]> {
    const params = new URLSearchParams();
    if (q) params.set('q', q);
    params.set('limit', String(limit));
    const result = await this.request(`/clans?${params.toString()}`);
    return result.data;
  }

  async getClanLeaderboard(limit = 20): Promise<{
    seasonKey: string | null
    entries: ClanLeaderboardEntry[]
  }> {
    const result = await this.request(
      `/clans/leaderboard?limit=${encodeURIComponent(String(limit))}`
    );
    return result.data;
  }

  async createClan(payload: {
    name: string
    tag: string
    description?: string
    joinMode?: ClanJoinMode
    emblem?: string
    colorId?: string
  }): Promise<{ clan: ClanSummary; creationCost: number; points: number | null }> {
    const result = await this.request('/clans', {
      method: 'POST',
      body: JSON.stringify(payload),
    });
    return result.data;
  }

  async getClan(id: string): Promise<ClanSummary> {
    const result = await this.request(`/clans/${encodeURIComponent(id)}`);
    return result.data;
  }

  async joinClan(inviteCode: string): Promise<ClanSummary> {
    const result = await this.request('/clans/join', {
      method: 'POST',
      body: JSON.stringify({ inviteCode }),
    });
    return result.data;
  }

  async applyToClan(id: string, message = ''): Promise<{ id: string; status: string }> {
    const result = await this.request(`/clans/${encodeURIComponent(id)}/apply`, {
      method: 'POST',
      body: JSON.stringify({ message }),
    });
    return result.data;
  }

  async leaveClan(): Promise<{
    left: boolean
    cooldownUntil: string
    disbanded: boolean
    leadershipTransferred: boolean
  }> {
    const result = await this.request('/clans/leave', {
      method: 'POST',
      body: JSON.stringify({}),
    });
    return result.data;
  }

  async kickClanMember(clanId: string, memberKey: string) {
    return this.request(
      `/clans/${encodeURIComponent(clanId)}/kick/${encodeURIComponent(memberKey)}`,
      { method: 'POST', body: JSON.stringify({}) }
    );
  }

  async promoteClanMember(clanId: string, memberKey: string) {
    return this.request(
      `/clans/${encodeURIComponent(clanId)}/promote/${encodeURIComponent(memberKey)}`,
      { method: 'POST', body: JSON.stringify({}) }
    );
  }

  async demoteClanMember(clanId: string, memberKey: string) {
    return this.request(
      `/clans/${encodeURIComponent(clanId)}/demote/${encodeURIComponent(memberKey)}`,
      { method: 'POST', body: JSON.stringify({}) }
    );
  }

  async transferClanLeadership(clanId: string, memberKey: string) {
    return this.request(
      `/clans/${encodeURIComponent(clanId)}/transfer/${encodeURIComponent(memberKey)}`,
      { method: 'POST', body: JSON.stringify({}) }
    );
  }

  async getClanQuests(clanId: string): Promise<{ weekKey: string; quests: ClanQuestView[] }> {
    const result = await this.request(`/clans/${encodeURIComponent(clanId)}/quests`);
    return result.data;
  }

  async claimClanQuest(clanId: string, questId: string) {
    const result = await this.request(
      `/clans/${encodeURIComponent(clanId)}/quests/${encodeURIComponent(questId)}/claim`,
      { method: 'POST', body: JSON.stringify({}) }
    );
    return result.data;
  }

  async reportClan(clanId: string, reason: string, detail = '') {
    const result = await this.request(`/clans/${encodeURIComponent(clanId)}/report`, {
      method: 'POST',
      body: JSON.stringify({ reason, detail }),
    });
    return result.data;
  }

  async listClanApplications(clanId: string): Promise<
    Array<{ id: string; displayName: string; message: string; createdAt: string }>
  > {
    const result = await this.request(
      `/clans/${encodeURIComponent(clanId)}/applications`
    );
    return result.data;
  }

  async reviewClanApplication(
    clanId: string,
    applicationId: string,
    decision: 'approve' | 'reject'
  ) {
    const result = await this.request(
      `/clans/${encodeURIComponent(clanId)}/applications/${encodeURIComponent(applicationId)}/review`,
      { method: 'POST', body: JSON.stringify({ decision }) }
    );
    return result.data;
  }

  async adminListClans(): Promise<AdminClanRow[]> {
    const result = await this.request('/admin-panel/clans', {}, 'admin-panel');
    return result.data;
  }

  async adminRenameClan(id: string, name: string): Promise<AdminClanRow> {
    const result = await this.request(
      `/admin-panel/clans/${encodeURIComponent(id)}/rename`,
      { method: 'POST', body: JSON.stringify({ name }) },
      'admin-panel'
    );
    return result.data;
  }

  async adminDisbandClan(id: string, reason = ''): Promise<{ id: string; status: string }> {
    const result = await this.request(
      `/admin-panel/clans/${encodeURIComponent(id)}/disband`,
      { method: 'POST', body: JSON.stringify({ reason }) },
      'admin-panel'
    );
    return result.data;
  }
}

export const apiService = new ApiService();
