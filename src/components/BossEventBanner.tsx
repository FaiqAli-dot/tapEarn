import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronDown, Swords, Trophy, X } from 'lucide-react'
import {
  BossCompactState,
  BossLeaderboardData,
  BossLeaderboardEntry
} from '../types/game'
import { apiService } from '../services/api'

interface BossEventBannerProps {
  boss: BossCompactState | null
  onBossUpdate?: (boss: BossCompactState | null) => void
}

function formatCountdown(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = total % 60
  if (h > 0) return `${h}h ${m}m`
  if (m > 0) return `${m}m ${s.toString().padStart(2, '0')}s`
  return `${s}s`
}

function formatHp(n: number) {
  return Math.max(0, Math.floor(n)).toLocaleString()
}

const BossEventBanner: React.FC<BossEventBannerProps> = ({ boss, onBossUpdate }) => {
  const [open, setOpen] = useState(false)
  const [remainingMs, setRemainingMs] = useState(boss?.remainingMs ?? 0)
  const [leaderboard, setLeaderboard] = useState<BossLeaderboardData | null>(null)
  const [loadingBoard, setLoadingBoard] = useState(false)
  const [boardError, setBoardError] = useState<string | null>(null)

  useEffect(() => {
    setRemainingMs(boss?.remainingMs ?? 0)
  }, [boss?.id, boss?.remainingMs, boss?.status])

  useEffect(() => {
    if (!boss || boss.status === 'DEFEATED' || boss.status === 'ENDED') return
    const tick = window.setInterval(() => {
      setRemainingMs((prev) => Math.max(0, prev - 1000))
    }, 1000)
    return () => window.clearInterval(tick)
  }, [boss?.id, boss?.status])

  const loadLeaderboard = useCallback(async (bossId: string) => {
    setLoadingBoard(true)
    setBoardError(null)
    try {
      const data = await apiService.getBossLeaderboard(bossId, 10)
      setLeaderboard(data)
    } catch (err: any) {
      setBoardError(err?.message || 'Failed to load leaderboard')
    } finally {
      setLoadingBoard(false)
    }
  }, [])

  useEffect(() => {
    if (open && boss?.id) {
      void loadLeaderboard(boss.id)
      void apiService
        .getCurrentBoss()
        .then((data) => {
          if (onBossUpdate) onBossUpdate(data.enabled ? data.boss : null)
        })
        .catch(() => {})
    }
  }, [open, boss?.id, loadLeaderboard, onBossUpdate])

  const markers = useMemo(() => [25, 50, 75, 100], [])

  if (!boss) return null
  if (boss.status === 'CANCELED') return null

  const isTerminal = boss.status === 'DEFEATED' || boss.status === 'ENDED'
  const isUpcoming = boss.status === 'SCHEDULED'
  const progress = Math.min(100, Math.max(0, boss.progressPercent || 0))
  const qualifyPct =
    boss.minContribution > 0
      ? Math.min(100, (boss.myContribution / boss.minContribution) * 100)
      : 100

  const statusLabel = isUpcoming
    ? 'Starts soon'
    : boss.status === 'DEFEATED'
      ? 'Defeated'
      : boss.status === 'ENDED'
        ? 'Ended'
        : 'Live'

  return (
    <div className="mb-3">
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="w-full overflow-hidden rounded-xl border border-[#e8c547]/25 bg-gradient-to-br from-[#1a1520] via-[#12161f] to-[#0d2228] text-left"
      >
        <div className="flex items-start justify-between gap-3 px-3 pt-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Swords className="h-4 w-4 shrink-0 text-[#e8c547]" />
              <p className="truncate font-semibold text-white">{boss.name}</p>
            </div>
            <p className="mt-0.5 text-[11px] text-white/55">
              {statusLabel}
              {!isTerminal && !isUpcoming && (
                <>
                  <span className="text-white/25"> · </span>
                  {formatCountdown(remainingMs)} left
                </>
              )}
              {isUpcoming && (
                <>
                  <span className="text-white/25"> · </span>
                  opens in {formatCountdown(Math.max(0, new Date(boss.startsAt).getTime() - Date.now()))}
                </>
              )}
            </p>
          </div>
          <ChevronDown className="mt-0.5 h-4 w-4 shrink-0 text-white/40" />
        </div>

        <div className="relative mx-3 mt-3 h-2.5 overflow-visible rounded-full bg-white/10">
          <motion.div
            className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#e8c547] to-[#2ef2ff]"
            initial={false}
            animate={{ width: `${progress}%` }}
            transition={{ duration: 0.35 }}
          />
          {markers.map((pct) => {
            const reached = (boss.milestones || []).some((m) => m.percent === pct && m.reached)
            return (
              <span
                key={pct}
                title={`${pct}%`}
                className={`absolute top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full border ${
                  reached
                    ? 'border-[#e8c547] bg-[#e8c547]'
                    : 'border-white/50 bg-[#12161f]'
                }`}
                style={{ left: `${pct}%` }}
              />
            )
          })}
        </div>

        <div className="flex items-center justify-between px-3 pb-3 pt-2 text-[11px] text-white/55">
          <span className="tabular-nums">
            {formatHp(boss.remainingHp)} / {formatHp(boss.maxHp)} HP
          </span>
          <span className="tabular-nums">
            You {formatHp(boss.myContribution)}
            {boss.minContribution > 0 && (
              <> / {formatHp(boss.minContribution)} to qualify</>
            )}
          </span>
        </div>
      </button>

      <AnimatePresence>
        {open && (
          <motion.div
            className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-3 sm:items-center"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setOpen(false)}
          >
            <motion.div
              role="dialog"
              aria-label="Boss event details"
              className="max-h-[85dvh] w-full max-w-md overflow-y-auto rounded-2xl border border-white/10 bg-[#0f141c] p-4 shadow-2xl"
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 24, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="mb-3 flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs uppercase tracking-[0.18em] text-[#e8c547]/80">
                    Cooperative Boss
                  </p>
                  <h2 className="mt-1 text-lg font-semibold text-white">{boss.name}</h2>
                  {boss.description ? (
                    <p className="mt-1 text-sm text-white/60">{boss.description}</p>
                  ) : null}
                </div>
                <button
                  type="button"
                  aria-label="Close"
                  onClick={() => setOpen(false)}
                  className="rounded-lg p-1 text-white/50 hover:bg-white/5 hover:text-white"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {isTerminal ? (
                <div className="mb-4 rounded-xl border border-[#e8c547]/30 bg-[#e8c547]/10 px-3 py-3">
                  <div className="flex items-center gap-2 text-[#e8c547]">
                    <Trophy className="h-4 w-4" />
                    <span className="text-sm font-semibold">
                      {boss.status === 'DEFEATED' ? 'Boss defeated' : 'Event ended'}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-white/65">
                    Final damage {formatHp(boss.dealtHp)} / {formatHp(boss.maxHp)} HP
                    {boss.myRank ? ` · Your rank #${boss.myRank}` : ''}
                  </p>
                  {(boss.myRewardsEarned?.milestonePercents?.length ||
                    boss.myRewardsEarned?.rewardBadge) && (
                    <p className="mt-1 text-xs text-white/70">
                      Earned
                      {boss.myRewardsEarned.milestonePercents?.length
                        ? ` milestones ${boss.myRewardsEarned.milestonePercents.join('% · ')}%`
                        : ''}
                      {boss.myRewardsEarned.rewardBadge
                        ? ` · badge ${boss.myRewardsEarned.rewardBadge}`
                        : ''}
                      {boss.myRewardsEarned.rewardFrame
                        ? ` · frame ${boss.myRewardsEarned.rewardFrame}`
                        : ''}
                    </p>
                  )}
                </div>
              ) : null}

              <div className="mb-4">
                <div className="mb-1 flex justify-between text-xs text-white/55">
                  <span>Boss HP</span>
                  <span className="tabular-nums">
                    {formatHp(boss.remainingHp)} left · {progress.toFixed(1)}% dealt
                  </span>
                </div>
                <div className="relative h-3 overflow-visible rounded-full bg-white/10">
                  <div
                    className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-[#e8c547] to-[#2ef2ff]"
                    style={{ width: `${progress}%` }}
                  />
                  {markers.map((pct) => {
                    const m = (boss.milestones || []).find((row) => row.percent === pct)
                    return (
                      <span
                        key={pct}
                        className={`absolute top-1/2 h-2.5 w-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full border ${
                          m?.reached
                            ? 'border-[#e8c547] bg-[#e8c547]'
                            : 'border-white/40 bg-[#0f141c]'
                        }`}
                        style={{ left: `${pct}%` }}
                      />
                    )
                  })}
                </div>
              </div>

              <div className="mb-4">
                <div className="mb-1 flex justify-between text-xs text-white/55">
                  <span>Your contribution</span>
                  <span className="tabular-nums">
                    {formatHp(boss.myContribution)}
                    {boss.qualifiesForRewards ? ' · qualified' : ''}
                  </span>
                </div>
                <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                  <div
                    className="h-full bg-[#2ef2ff]"
                    style={{ width: `${qualifyPct}%` }}
                  />
                </div>
                {!boss.qualifiesForRewards && boss.minContribution > 0 && (
                  <p className="mt-1 text-[11px] text-white/45">
                    Deal {formatHp(Math.max(0, boss.minContribution - boss.myContribution))} more
                    damage to qualify for milestone YP
                  </p>
                )}
              </div>

              <div className="mb-4">
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-white/50">
                  Milestone rewards
                </p>
                <div className="grid grid-cols-2 gap-2">
                  {(boss.milestones || []).map((m) => (
                    <div
                      key={m.percent}
                      className={`rounded-lg border px-2 py-2 text-xs ${
                        m.reached
                          ? 'border-[#e8c547]/40 bg-[#e8c547]/10 text-[#e8c547]'
                          : 'border-white/10 text-white/60'
                      }`}
                    >
                      <div className="font-semibold">{m.percent}%</div>
                      <div>+{m.ypReward} YP</div>
                    </div>
                  ))}
                </div>
                <p className="mt-2 text-[11px] text-white/40">
                  YP is closed-loop gameplay progress — not cash, not a token, not redeemable.
                </p>
              </div>

              <div>
                <p className="mb-2 text-xs font-medium uppercase tracking-wide text-white/50">
                  Top contributors
                </p>
                {loadingBoard && (
                  <p className="text-sm text-white/50">Loading…</p>
                )}
                {boardError && (
                  <p className="text-sm text-red-300">{boardError}</p>
                )}
                {!loadingBoard && !boardError && (
                  <ul className="space-y-1.5">
                    {(leaderboard?.entries || []).map((row: BossLeaderboardEntry) => (
                      <li
                        key={`${row.rank}-${row.displayName}`}
                        className={`flex items-center justify-between rounded-lg px-2 py-1.5 text-sm ${
                          row.isMe ? 'bg-[#2ef2ff]/10 text-[#2ef2ff]' : 'text-white/75'
                        }`}
                      >
                        <span>
                          #{row.rank} {row.displayName}
                        </span>
                        <span className="tabular-nums">{formatHp(row.damage)}</span>
                      </li>
                    ))}
                    {leaderboard?.me &&
                      !(leaderboard.entries || []).some((e) => e.isMe) && (
                        <li className="flex items-center justify-between rounded-lg bg-[#2ef2ff]/10 px-2 py-1.5 text-sm text-[#2ef2ff]">
                          <span>
                            #{leaderboard.me.rank} {leaderboard.me.displayName} (you)
                          </span>
                          <span className="tabular-nums">
                            {formatHp(leaderboard.me.damage)}
                          </span>
                        </li>
                      )}
                    {!leaderboard?.entries?.length && (
                      <p className="text-sm text-white/45">No qualified contributors yet.</p>
                    )}
                  </ul>
                )}
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

export default BossEventBanner
