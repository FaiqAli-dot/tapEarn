import React, { useEffect, useState } from 'react'
import { Coins, Battery } from 'lucide-react'

interface TopBarProps {
  user: any
  gameState: any
  onSubscribe?: () => void
  subscribeBusy?: boolean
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

const TopBar: React.FC<TopBarProps> = ({ user, gameState, onSubscribe, subscribeBusy }) => {
  const points = useTick(gameState.points || 0)
  const energyPercentage = gameState.maxEnergy
    ? Math.min(100, (gameState.energy / gameState.maxEnergy) * 100)
    : 0
  const subscribed = Boolean(gameState.tonSubscription?.active)

  return (
    <header className="sticky top-0 z-40 border-b border-white/10 bg-[#050505]/80 backdrop-blur-md px-4 py-3">
      <div className="flex items-center justify-between gap-3 max-w-md mx-auto">
        <div className="min-w-0">
          <p className="font-semibold text-sm truncate">{user?.firstName || 'Player'}</p>
          <p className="text-[11px] text-white/50 truncate">@{user?.username || 'player'}</p>
        </div>

        <div className="flex items-center gap-3">
          <div className="text-right">
            <div className="flex items-center justify-end gap-1">
              <Coins className="w-3.5 h-3.5 text-[#e8c547]" />
              <span className="text-sm font-bold tabular-nums">{points.toLocaleString()}</span>
            </div>
            <p className="text-[10px] text-white/45">YP</p>
          </div>
          <div className="w-14">
            <div className="flex items-center justify-end gap-1">
              <Battery className="w-3.5 h-3.5 text-[#2ef2ff]" />
              <span className="text-xs font-bold tabular-nums">{gameState.energy}</span>
            </div>
            <div className="mt-1 h-1.5 rounded-full bg-white/10 overflow-hidden">
              <div
                className="h-full bg-[#2ef2ff]"
                style={{ width: `${energyPercentage}%` }}
              />
            </div>
          </div>
          {subscribed ? (
            <span className="text-[10px] uppercase tracking-wider text-[#050505] bg-[#e8c547] rounded-full px-2 py-1 font-semibold">
              Member
            </span>
          ) : (
            <button
              type="button"
              onClick={onSubscribe}
              disabled={subscribeBusy || !onSubscribe}
              className="stars-pill relative text-[11px] font-semibold rounded-full px-2.5 py-1 bg-white/10 text-[#e8c547] border border-[#e8c547]/40 disabled:opacity-50"
            >
              <span className="absolute -top-2 -right-2 rounded-full bg-[#e8c547] px-1 py-0.5 text-[8px] font-bold leading-none text-[#050505]">
                2×
              </span>
              {subscribeBusy ? '…' : '100★'}
            </button>
          )}
        </div>
      </div>
    </header>
  )
}

export default TopBar
