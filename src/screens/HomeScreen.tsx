import React, { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'
import { Zap, Flame, ChevronRight } from 'lucide-react'
import { BossCompactState, EngagementMilestones, GameState } from '../types/game'
import { useTelegram } from '../hooks/useTelegram'
import BossEventBanner from '../components/BossEventBanner'

interface HomeScreenProps {
  gameState: GameState
  onTap: () => void
  onQuestClaimed?: () => void
  bossState?: BossCompactState | null
  onBossUpdate?: (boss: BossCompactState | null) => void
}

function reducedMotion() {
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function useTick(value: number) {
  const [shown, setShown] = useState(value)
  useEffect(() => {
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduced || shown === value) {
      setShown(value)
      return
    }
    const from = shown
    const start = performance.now()
    let frame = 0
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / 280)
      setShown(Math.round(from + (value - from) * t))
      if (t < 1) frame = requestAnimationFrame(step)
    }
    frame = requestAnimationFrame(step)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return shown
}

function milestoneFromLifetime(lifetime: number, milestones: EngagementMilestones) {
  const next = milestones.milestones.find((item) => lifetime < item.threshold)
  if (!next) {
    const last = milestones.milestones[milestones.milestones.length - 1]
    return { current: lifetime, threshold: last?.threshold ?? lifetime, percent: 100, reward: 0 }
  }
  const prev = [...milestones.milestones].reverse().find((item) => item.threshold < next.threshold)?.threshold ?? 0
  const span = next.threshold - prev
  return {
    current: lifetime,
    threshold: next.threshold,
    percent: span > 0 ? Math.min(100, ((lifetime - prev) / span) * 100) : 0,
    reward: next.reward,
  }
}

function waitLabel(energy: number, max: number, rate: number) {
  if (energy > 0 || rate <= 0) return null
  const seconds = Math.ceil((max - energy) / rate)
  if (seconds < 60) return `Full in ${seconds}s`
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  return rest ? `Full in ${minutes}m ${rest}s` : `Full in ${minutes}m`
}

const COACH_KEY = 'yorza_coach_step'

const HomeScreen: React.FC<HomeScreenProps> = ({
  gameState,
  onTap,
  bossState = null,
  onBossUpdate
}) => {
  const { hapticFeedback, notificationFeedback } = useTelegram()
  const [floaters, setFloaters] = useState<{ id: number; amount: number }[]>([])
  const [combo, setCombo] = useState(0)
  const [coach, setCoach] = useState(() => Number(localStorage.getItem(COACH_KEY) || '0'))
  const lastTapAt = useRef(0)
  const floaterId = useRef(0)

  const perTap = gameState.effectiveTapPower ?? gameState.tapPower
  const questInfo = gameState.engagement?.quests
  const ready = questInfo?.primaryReady ?? gameState.dailyTasks.filter((q) => q.readyToClaim && !q.completed).length
  const questTotal = questInfo?.primaryTotal ?? gameState.dailyTasks.length
  const milestones = gameState.engagement?.milestones
  const lifetime = useTick(gameState.totalPointsEarned || 0)
  const milestoneView = milestones ? milestoneFromLifetime(lifetime, milestones) : null
  const streak = gameState.engagement?.streak?.currentStreak ?? 0
  const level = gameState.engagement?.xp?.level ?? 1
  const xpPercent = gameState.engagement?.xp?.progress?.percent ?? 0
  const fullLabel = waitLabel(gameState.energy, gameState.maxEnergy, gameState.energyRegenRate)
  const questLabel = `Daily Quests · ${ready}/${questTotal} ready to claim`

  const coachLine = useMemo(() => {
    if (coach <= 0) return 'Tap the gold button. Each tap spends 1 energy.'
    if (coach === 1) return 'Next: open Earn and claim a quest when it is ready.'
    if (coach === 2) return 'Then copy your invite link. Friends subscribe with Stars.'
    return null
  }, [coach])

  const advanceCoach = (next: number) => {
    setCoach(next)
    localStorage.setItem(COACH_KEY, String(next))
  }

  const handleTap = () => {
    if (gameState.energy <= 0) {
      notificationFeedback('warning')
      return
    }
    hapticFeedback('medium')
    const now = Date.now()
    const nextCombo = now - lastTapAt.current < 1000 ? combo + 1 : 1
    lastTapAt.current = now
    setCombo(nextCombo)
    onTap()
    if (coach <= 0) advanceCoach(1)
    if (!reducedMotion()) {
      const id = floaterId.current + 1
      floaterId.current = id
      setFloaters((prev) => [...prev.slice(-4), { id, amount: perTap }])
      window.setTimeout(() => {
        setFloaters((prev) => prev.filter((item) => item.id !== id))
      }, 700)
    }
  }

  return (
    <div className="min-h-[calc(100dvh-120px)] flex flex-col justify-between px-4 pt-5 pb-10 max-w-md mx-auto">
      <div>
        <div className="flex items-center justify-center gap-2 text-sm text-white/70">
          <Flame className="w-4 h-4 text-[#e8c547]" />
          <span>{streak} day streak</span>
          <span className="text-white/30">·</span>
          <span>Lv {level}</span>
        </div>
        <div className="mx-auto mt-2 h-0.5 max-w-[220px] overflow-hidden rounded-full bg-white/20">
          <div className="h-full bg-[#2ef2ff]" style={{ width: `${xpPercent}%` }} />
        </div>
        <div className="mt-3">
          <BossEventBanner boss={bossState} onBossUpdate={onBossUpdate} />
        </div>
      </div>

      <div className="flex flex-1 flex-col items-center justify-center">
        <div className="relative flex justify-center">
          <motion.button
            type="button"
            className={`tap-button relative ${gameState.energy <= 0 ? 'opacity-40' : ''}`}
            onClick={handleTap}
            disabled={gameState.energy <= 0}
            whileTap={reducedMotion() || gameState.energy <= 0 ? undefined : { scale: 0.94 }}
            aria-label="Tap to earn"
          >
            <span
              aria-hidden
              className="pointer-events-none absolute inset-[11px] rounded-full border border-[#fff4c2]/50"
            />
            <Zap className="relative w-14 h-14" />
          </motion.button>
          <AnimatePresence>
            {floaters.map((floater) => (
              <motion.span
                key={floater.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: -56 }}
                exit={{ opacity: 0, y: -80 }}
                transition={{ duration: 0.55 }}
                className="absolute top-2 text-[#e8c547] text-xl font-bold pointer-events-none"
              >
                +{floater.amount}
              </motion.span>
            ))}
          </AnimatePresence>
          {combo >= 2 && (
            <span className="absolute -top-1 right-2 text-xs font-semibold text-[#2ef2ff]">x{combo}</span>
          )}
        </div>
        <p className="mt-4 text-center text-sm text-white/70">+{perTap} YP per tap</p>
        {fullLabel && <p className="mt-1 text-center text-sm text-[#e8c547]">{fullLabel}</p>}
      </div>

      <div className="pb-2">
        {coachLine && (
          <button
            type="button"
            onClick={() => advanceCoach(Math.min(coach + 1, 3))}
            className="mb-3 w-full rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-left text-sm text-white/80"
          >
            {coachLine}
            <span className="mt-1 block text-[11px] text-white/40">Tap to skip</span>
          </button>
        )}

        <Link
          to="/daily-earn"
          className="tg-card flex items-center justify-between p-3"
          onClick={() => {
            if (coach === 1) advanceCoach(2)
          }}
        >
          <span className="flex items-center gap-2 text-sm">
            {ready > 0 && <span className="h-1.5 w-1.5 rounded-full bg-[#e8c547]" />}
            {questLabel}
          </span>
          <ChevronRight className="w-4 h-4 text-white/50" />
        </Link>

        {milestoneView && (
          <div className="tg-card mt-3 p-3">
            <div className="mb-1 flex justify-between text-xs text-white/60">
              <span>Next milestone</span>
              <span className="tabular-nums">
                {milestoneView.current.toLocaleString()} / {milestoneView.threshold.toLocaleString()} YP
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full bg-[#e8c547]" style={{ width: `${milestoneView.percent}%` }} />
            </div>
            {milestoneView.reward > 0 && (
              <p className="mt-1 text-center text-xs text-white/50">
                Reward +{milestoneView.reward.toLocaleString()} YP
              </p>
            )}
          </div>
        )}

        <Link to="/leaderboard" className="mt-3 block text-center text-xs text-white/45">
          Rank {gameState.engagement?.leaderboard?.rank ? `#${gameState.engagement.leaderboard.rank}` : 'unranked'}
        </Link>
      </div>
    </div>
  )
}

export default HomeScreen
