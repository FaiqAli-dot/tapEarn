import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import {
  ArrowUp,
  ArrowDown,
  Clock,
  Crown,
  History,
  Loader2,
  Medal,
  Shield,
  Trophy,
  X,
} from 'lucide-react'
import { apiService } from '../services/api'
import type {
  LastSeasonResult,
  LeagueCurrentData,
  LeagueHistoryEntry,
  LeagueTier,
} from '../types/game'

const TIER_STYLES: Record<
  LeagueTier,
  { label: string; accent: string; soft: string }
> = {
  BRONZE: { label: 'Bronze', accent: 'text-amber-600', soft: 'bg-amber-600/15' },
  SILVER: { label: 'Silver', accent: 'text-slate-300', soft: 'bg-slate-300/15' },
  GOLD: { label: 'Gold', accent: 'text-[#e8c547]', soft: 'bg-[#e8c547]/15' },
  PLATINUM: { label: 'Platinum', accent: 'text-cyan-300', soft: 'bg-cyan-300/15' },
  DIAMOND: { label: 'Diamond', accent: 'text-sky-300', soft: 'bg-sky-300/15' },
}

const LAST_RESULT_KEY = 'yorza_league_last_result_dismissed'

function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000))
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  if (days > 0) return `${days}d ${hours}h ${minutes}m`
  if (hours > 0) return `${hours}h ${minutes}m`
  return `${minutes}m`
}

function outcomeLabel(outcome: string | null | undefined): string {
  if (outcome === 'PROMOTED') return 'Promoted'
  if (outcome === 'RELEGATED') return 'Relegated'
  if (outcome === 'STAYED') return 'Stayed'
  return '—'
}

const LeaguesScreen: React.FC = () => {
  const [data, setData] = useState<LeagueCurrentData | null>(null)
  const [history, setHistory] = useState<LeagueHistoryEntry[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [showHistory, setShowHistory] = useState(false)
  const [remainingMs, setRemainingMs] = useState(0)
  const [dismissedResult, setDismissedResult] = useState(() => {
    try {
      return localStorage.getItem(LAST_RESULT_KEY) || ''
    } catch {
      return ''
    }
  })

  const load = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const [current, hist] = await Promise.all([
        apiService.getCurrentLeague(),
        apiService.getLeagueHistory(12),
      ])
      setData(current)
      setHistory(hist.entries || [])
      setRemainingMs(current.season?.remainingMs ?? 0)
    } catch (err: any) {
      setError(err?.message || 'Failed to load leagues')
      setData(null)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    load()
  }, [load])

  useEffect(() => {
    if (!data?.enabled || !data.season) return
    const tick = window.setInterval(() => {
      setRemainingMs((prev) => Math.max(0, prev - 1000))
    }, 1000)
    return () => window.clearInterval(tick)
  }, [data?.enabled, data?.season?.id])

  const lastResult: LastSeasonResult | null | undefined = data?.lastSeasonResult
  const showLastResult =
    Boolean(lastResult) &&
    lastResult!.seasonKey !== dismissedResult

  const dismissLastResult = () => {
    if (!lastResult) return
    try {
      localStorage.setItem(LAST_RESULT_KEY, lastResult.seasonKey)
    } catch {
      // ignore
    }
    setDismissedResult(lastResult.seasonKey)
  }

  const tier = data?.me?.tier || 'BRONZE'
  const tierStyle = TIER_STYLES[tier]
  const joined = data?.me?.joined !== false && (data?.me?.score || 0) > 0

  const standings = useMemo(() => data?.standings || [], [data?.standings])

  if (loading) {
    return (
      <div className="min-h-[70vh] flex items-center justify-center p-6">
        <Loader2 className="w-8 h-8 text-[#e8c547] animate-spin" />
      </div>
    )
  }

  if (data && data.enabled === false) {
    return (
      <div className="p-4 max-w-md mx-auto">
        <div className="tg-card p-6 text-center">
          <Shield className="w-10 h-10 mx-auto mb-3 text-white/40" />
          <h1 className="text-xl font-semibold mb-2">Leagues paused</h1>
          <p className="text-white/60 text-sm mb-4">
            Weekly leagues are temporarily unavailable. Your YP and progress are
            safe — check back soon.
          </p>
          <Link to="/leaderboard" className="text-[#e8c547] text-sm underline">
            View all-time ranks
          </Link>
        </div>
      </div>
    )
  }

  if (error || !data?.season || !data.me) {
    return (
      <div className="p-4 max-w-md mx-auto">
        <div className="tg-card p-6 text-center text-red-400">
          {error || 'Could not load league standings'}
          <button
            type="button"
            onClick={load}
            className="block mx-auto mt-4 text-[#e8c547] text-sm"
          >
            Retry
          </button>
        </div>
      </div>
    )
  }

  return (
    <div className="p-4 max-w-md mx-auto pb-8">
      <div className="text-center mb-5">
        <p className="text-[10px] uppercase tracking-[0.28em] text-[#e8c547]/80 mb-1">
          Weekly Leagues
        </p>
        <h1 className="text-2xl font-semibold">Season standings</h1>
        <p className="text-white/55 text-sm mt-1">
          Closed-loop YP from tapping & quests — resets Monday 00:00 UTC
        </p>
      </div>

      <div className={`tg-card p-4 mb-4 ${tierStyle.soft}`}>
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-12 h-12 rounded-full bg-black/30 flex items-center justify-center">
              <Crown className={`w-6 h-6 ${tierStyle.accent}`} />
            </div>
            <div className="min-w-0">
              <p className={`font-semibold ${tierStyle.accent}`}>{tierStyle.label}</p>
              <p className="text-xs text-white/50 truncate">
                {joined
                  ? `Cohort #${(data.me.cohortIndex ?? 0) + 1} · Rank ${
                      data.me.rank != null ? `#${data.me.rank}` : '—'
                    }`
                  : 'Not in a cohort yet'}
              </p>
            </div>
          </div>
          <div className="text-right">
            <p className="text-xs text-white/50">Season YP</p>
            <p className="text-lg font-semibold text-[#e8c547]">
              {(data.me.score || 0).toLocaleString()}
            </p>
          </div>
        </div>
        <div className="mt-3 flex items-center justify-center gap-2 text-sm text-white/70">
          <Clock className="w-4 h-4 text-[#e8c547]" />
          <span>Resets in {formatCountdown(remainingMs)}</span>
        </div>
        {joined && (
          <div className="mt-2 flex flex-wrap justify-center gap-2 text-[10px] uppercase tracking-wider">
            {!data.zones?.promotionHidden && (data.zones?.promoteCount ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-emerald-500/15 text-emerald-300">
                <ArrowUp className="w-3 h-3" /> Top {data.zones?.promoteCount ?? 10} promote
              </span>
            )}
            {!data.zones?.relegationHidden && (data.zones?.relegateCount ?? 0) > 0 && (
              <span className="inline-flex items-center gap-1 px-2 py-1 rounded bg-rose-500/15 text-rose-300">
                <ArrowDown className="w-3 h-3" /> Bottom {data.zones?.relegateCount ?? 10} relegated
              </span>
            )}
          </div>
        )}
      </div>

      <AnimatePresence>
        {showLastResult && lastResult && (
          <motion.div
            initial={{ opacity: 0, y: -8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -8 }}
            className="tg-card p-4 mb-4 border border-[#e8c547]/25 relative"
          >
            <button
              type="button"
              aria-label="Dismiss"
              onClick={dismissLastResult}
              className="absolute top-2 right-2 p-1 text-white/40 hover:text-white/80"
            >
              <X className="w-4 h-4" />
            </button>
            <p className="text-xs uppercase tracking-wider text-[#e8c547] mb-1">
              Last season
            </p>
            <p className="font-medium">
              {TIER_STYLES[lastResult.tier].label} · #{lastResult.rank} ·{' '}
              {outcomeLabel(lastResult.outcome)}
            </p>
            <p className="text-sm text-white/60 mt-1">
              +{lastResult.rewardYp} YP
              {lastResult.rewardBadge ? ` · ${lastResult.rewardBadge}` : ''}
              {lastResult.rewardFrame ? ` · ${lastResult.rewardFrame}` : ''}
              {lastResult.isMemberCosmetic ? ' · Member frame' : ''}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      <div className="flex items-center justify-between mb-3">
        <h2 className="text-sm font-medium text-white/80">Cohort standings</h2>
        <button
          type="button"
          onClick={() => setShowHistory((v) => !v)}
          className="inline-flex items-center gap-1 text-xs text-[#e8c547]"
        >
          <History className="w-3.5 h-3.5" />
          {showHistory ? 'Hide history' : 'History'}
        </button>
      </div>

      {showHistory && (
        <div className="tg-card p-3 mb-4 space-y-2 max-h-48 overflow-y-auto">
          {history.length === 0 ? (
            <p className="text-sm text-white/50 text-center py-2">No completed seasons yet</p>
          ) : (
            history.map((h) => (
              <div
                key={`${h.seasonKey}-${h.tier}`}
                className="flex items-center justify-between text-sm border-b border-white/5 pb-2 last:border-0"
              >
                <div>
                  <p className="font-medium">
                    {h.seasonKey} · {TIER_STYLES[h.tier].label}
                  </p>
                  <p className="text-xs text-white/50">
                    #{h.rank} · {outcomeLabel(h.outcome)} · +{h.rewardYp} YP
                  </p>
                </div>
                <Medal className={`w-4 h-4 ${TIER_STYLES[h.tier].accent}`} />
              </div>
            ))
          )}
        </div>
      )}

      <div className="space-y-2">
        {!joined || standings.length === 0 ? (
          <div className="tg-card p-8 text-center text-white/50">
            <Trophy className="w-10 h-10 mx-auto mb-2 text-white/25" />
            <p>
              Tap or complete a quest to join this week&apos;s league cohort.
            </p>
          </div>
        ) : (
          standings.map((row, index) => (
            <motion.div
              key={`r${row.rank}-${row.isMe ? 'me' : row.displayName}`}
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: Math.min(index * 0.02, 0.4) }}
              className={`tg-card px-3 py-3 flex items-center justify-between gap-2 ${
                row.isMe ? 'ring-1 ring-[#e8c547]/50' : ''
              } ${
                row.inPromotionZone
                  ? 'border-l-2 border-l-emerald-400'
                  : row.inRelegationZone
                    ? 'border-l-2 border-l-rose-400'
                    : ''
              }`}
            >
              <div className="flex items-center gap-3 min-w-0">
                <span
                  className={`w-7 text-center text-sm font-semibold ${
                    row.rank <= 3 ? 'text-[#e8c547]' : 'text-white/50'
                  }`}
                >
                  {row.rank}
                </span>
                <div className="min-w-0">
                  <p className="text-sm font-medium truncate">
                    {row.displayName}
                    {row.isMe ? ' · you' : ''}
                  </p>
                  <div className="flex items-center gap-1.5 mt-0.5">
                    {row.isMember && (
                      <span className="text-[9px] uppercase tracking-wider bg-[#e8c547] text-[#050505] px-1.5 py-0.5 rounded font-semibold">
                        Member
                      </span>
                    )}
                    {row.inPromotionZone && (
                      <span className="text-[9px] text-emerald-300">Promo</span>
                    )}
                    {row.inRelegationZone && (
                      <span className="text-[9px] text-rose-300">Risk</span>
                    )}
                  </div>
                </div>
              </div>
              <p className="text-sm font-semibold text-[#e8c547] flex-shrink-0">
                {row.score.toLocaleString()}
              </p>
            </motion.div>
          ))
        )}
      </div>

      <p className="text-center text-[11px] text-white/35 mt-6">
        YP is closed-loop gameplay points — not cash, not a token, not redeemable.{' '}
        <Link to="/leaderboard" className="text-white/50 underline">
          All-time ranks
        </Link>
      </p>
    </div>
  )
}

export default LeaguesScreen
