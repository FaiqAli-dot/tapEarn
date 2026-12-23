import { useState, useEffect, useCallback, useRef } from 'react'
import { BossCompactState, GameState, DailyTask } from '../types/game'
import { apiService, getApiBaseUrl } from '../services/api'

const showNotification = (message: string, type: 'success' | 'error' | 'info' = 'success') => {
  const notification = document.createElement('div')
  notification.className = `fixed top-4 right-4 z-50 px-4 py-2 rounded-lg text-white font-medium shadow-lg transform transition-all duration-300 ${
    type === 'success' ? 'bg-green-500' : type === 'error' ? 'bg-red-500' : 'bg-blue-500'
  }`
  notification.textContent = message
  document.body.appendChild(notification)
  setTimeout(() => {
    notification.style.transform = 'translateX(0)'
  }, 100)
  setTimeout(() => {
    notification.style.transform = 'translateX(100%)'
    setTimeout(() => {
      document.body.removeChild(notification)
    }, 300)
  }, 3000)
}

const MAX_TAPS_PER_SYNC = 100

const DEFAULT_GAME_STATE: GameState = {
  points: 0,
  energy: 1000,
  maxEnergy: 1000,
  energyRegenRate: 3,
  tapPower: 1,
  offlineEarningRate: 4,
  offlineEarningMaxHours: 4,
  totalTaps: 0,
  totalPointsEarned: 0,
  offlineEarnings: 0,
  referralEarnings: 0,
  lastActive: Date.now(),
  dailyTasks: [],
  lastDailyReset: Date.now(),
  referralCode: '',
  referralCount: 0,
  walletConnected: false,
}

function normalizeGameState(raw: Partial<GameState>): GameState {
  const lastActive = raw.lastActive
  const lastActiveMs =
    typeof lastActive === 'string'
      ? new Date(lastActive).getTime()
      : typeof lastActive === 'number'
      ? lastActive
      : Date.now()

  const lastDailyReset = raw.lastDailyReset
  const lastDailyResetMs =
    typeof lastDailyReset === 'string'
      ? new Date(lastDailyReset).getTime()
      : typeof lastDailyReset === 'number'
      ? lastDailyReset
      : Date.now()

  return {
    ...DEFAULT_GAME_STATE,
    ...raw,
    lastActive: lastActiveMs,
    lastDailyReset: lastDailyResetMs,
    dailyTasks: raw.dailyTasks || DEFAULT_GAME_STATE.dailyTasks,
    referralCount: raw.referralCount ?? 0,
  }
}

export const useGameState = (userId?: string) => {
  const [gameState, setGameState] = useState<GameState>(DEFAULT_GAME_STATE)
  const [bossState, setBossState] = useState<BossCompactState | null>(null)
  const [energyTimer, setEnergyTimer] = useState<NodeJS.Timeout | null>(null)
  const [isInitialized, setIsInitialized] = useState(false)
  const [unsyncedTaps, setUnsyncedTaps] = useState(0)
  const [isSyncing, setIsSyncing] = useState(false)
  const gameStateRef = useRef(gameState)
  const unsyncedRef = useRef(0)
  const syncingRef = useRef(false)

  useEffect(() => {
    gameStateRef.current = gameState
  }, [gameState])

  useEffect(() => {
    setGameState(DEFAULT_GAME_STATE)
    setBossState(null)
    setIsInitialized(false)
    unsyncedRef.current = 0
    setUnsyncedTaps(0)
    if (userId) {
      localStorage.removeItem(`tapEarnGameState_${userId}`)
    }
  }, [userId])

  const refreshBossState = useCallback(async () => {
    try {
      const data = await apiService.getCurrentBoss()
      if (!data.enabled) {
        setBossState(null)
        return
      }
      setBossState(data.boss)
    } catch (error) {
      console.error('Failed to load boss state:', error)
    }
  }, [])

  useEffect(() => {
    if (!isInitialized) return

    if (energyTimer) clearInterval(energyTimer)

    const timer = setInterval(() => {
      setGameState((prev) => {
        if (prev.energy < prev.maxEnergy) {
          return {
            ...prev,
            energy: Math.min(prev.energy + prev.energyRegenRate, prev.maxEnergy),
          }
        }
        return prev
      })
    }, 1000)

    setEnergyTimer(timer)
    return () => clearInterval(timer)
  }, [isInitialized])

  const loadGameState = useCallback((backendState: Partial<GameState>) => {
    setGameState(normalizeGameState(backendState))
    setIsInitialized(true)
  }, [])

  const refreshGameState = useCallback(async () => {
    try {
      const result = await apiService.getGameState()
      loadGameState(result.data)
    } catch (error) {
      console.error('Failed to refresh game state:', error)
    }
  }, [loadGameState])

  const syncPendingTaps = useCallback(async () => {
    if (syncingRef.current || unsyncedRef.current <= 0 || !isInitialized) return

    syncingRef.current = true
    setIsSyncing(true)

    try {
      let lastBoss: BossCompactState | null | undefined
      while (unsyncedRef.current > 0) {
        const tapsToSync = Math.min(unsyncedRef.current, MAX_TAPS_PER_SYNC)
        const syncResult = await apiService.syncTaps(tapsToSync)
        if (syncResult && Object.prototype.hasOwnProperty.call(syncResult, 'boss')) {
          lastBoss = syncResult.boss ?? null
        }
        unsyncedRef.current = Math.max(0, unsyncedRef.current - tapsToSync)
        setUnsyncedTaps(unsyncedRef.current)
      }
      if (lastBoss !== undefined) {
        setBossState(lastBoss)
      }
      const stateResult = await apiService.getGameState()
      loadGameState(stateResult.data)
      const pending = unsyncedRef.current
      if (pending > 0) {
        setGameState((prev) => {
          const perTap = prev.effectiveTapPower ?? prev.tapPower
          return {
            ...prev,
            energy: Math.max(0, prev.energy - pending),
            points: prev.points + pending * perTap,
            totalTaps: prev.totalTaps + pending,
            totalPointsEarned: (prev.totalPointsEarned || 0) + pending * perTap,
          }
        })
      }
    } catch (error) {
      console.error('Failed to sync taps:', error)
    } finally {
      syncingRef.current = false
      setIsSyncing(false)
    }
  }, [isInitialized, loadGameState])

  useEffect(() => {
    if (unsyncedTaps > 0 && !isSyncing) {
      const timer = setTimeout(syncPendingTaps, 3000)
      return () => clearTimeout(timer)
    }
  }, [unsyncedTaps, isSyncing, syncPendingTaps])

  useEffect(() => {
    const flushTaps = () => {
      if (unsyncedTaps > 0) syncPendingTaps()
    }

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'hidden') flushTaps()
    }

    const handlePageHide = () => {
      if (syncingRef.current || unsyncedRef.current <= 0 || !apiService.getSessionToken()) return
      const url = `${getApiBaseUrl()}/users/sync-taps`
      fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiService.getSessionToken()}`,
        },
        body: JSON.stringify({ tapCount: Math.min(unsyncedRef.current, MAX_TAPS_PER_SYNC) }),
        keepalive: true,
      }).catch(() => {})
    }

    document.addEventListener('visibilitychange', handleVisibilityChange)
    window.addEventListener('pagehide', handlePageHide)
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityChange)
      window.removeEventListener('pagehide', handlePageHide)
    }
  }, [unsyncedTaps, syncPendingTaps])

  const tap = useCallback(() => {
    const current = gameStateRef.current
    if (current.energy <= 0) {
      showNotification('⚡ No energy left! Wait for it to regenerate.', 'error')
      return
    }

    unsyncedRef.current += 1
    setUnsyncedTaps(unsyncedRef.current)
    if (unsyncedRef.current >= MAX_TAPS_PER_SYNC) {
      void syncPendingTaps()
    }
    setGameState((prev) => {
      if (prev.energy <= 0) return prev
      const pointsEarned = prev.effectiveTapPower ?? prev.tapPower
      const newTotalTaps = prev.totalTaps + 1
      if (newTotalTaps % 50 === 0) {
        setTimeout(() => showNotification(`Awesome! ${newTotalTaps} total taps!`, 'info'), 0)
      }
      return {
        ...prev,
        energy: prev.energy - 1,
        points: prev.points + pointsEarned,
        totalTaps: newTotalTaps,
        totalPointsEarned: prev.totalPointsEarned + pointsEarned,
        lastActive: Date.now(),
      }
    })
  }, [syncPendingTaps])

  const completeDailyTask = useCallback(async (taskId: string) => {
    try {
      const result = await apiService.completeDailyTask(taskId)
      const quest = result.dailyTasks?.find((t: DailyTask) => t.id === taskId)
      const yp = quest?.ypReward ?? quest?.points ?? 0
      const xp = quest?.xpReward ?? 0
      showNotification(`Quest complete! +${yp} YP +${xp} XP`, 'success')
      if (result.levelUp) {
        setTimeout(
          () => showNotification(`Level up! Now level ${result.levelUp.to}`, 'info'),
          500
        )
      }
      if (result.allPrimaryBonus && !result.allPrimaryBonus.duplicate) {
        setTimeout(
          () =>
            showNotification(
              `All quests bonus! +${result.allPrimaryBonus.ypReward} YP`,
              'success'
            ),
          800
        )
      }
      const stateResult = await apiService.getGameState()
      loadGameState(stateResult.data)
    } catch (error: any) {
      console.error('Complete daily task failed:', error)
      showNotification(error?.message || 'Failed to claim quest.', 'error')
    }
  }, [loadGameState])

  const applyCampaignReward = useCallback(async () => {
    try {
      const stateResult = await apiService.getGameState()
      loadGameState(stateResult.data)
    } catch (error) {
      console.error('Failed to refresh after campaign:', error)
    }
  }, [loadGameState])

  const purchaseUpgrade = useCallback(async (upgradeId: string) => {
    try {
      await apiService.purchaseUpgrade(upgradeId)
      const stateResult = await apiService.getGameState()
      loadGameState(stateResult.data)
      showNotification('Upgrade purchased!', 'success')
    } catch (error: any) {
      console.error('Purchase upgrade failed:', error)
      showNotification(error?.message || 'Failed to purchase upgrade.', 'error')
    }
  }, [loadGameState])

  const setWalletConnection = useCallback(async (connected: boolean, address?: string) => {
    setGameState((prev) => ({
      ...prev,
      walletConnected: connected,
      walletAddress: connected ? address : undefined,
    }))

    try {
      await apiService.updateWalletState({
        walletConnected: connected,
        walletAddress: connected ? address : undefined,
      })
    } catch (error) {
      console.error('Failed to sync wallet with backend:', error)
    }
  }, [])

  return {
    gameState,
    bossState,
    setBossState,
    refreshBossState,
    loadGameState,
    tap,
    completeDailyTask,
    purchaseUpgrade,
    setWalletConnection,
    refreshGameState,
    applyCampaignReward,
    isInitialized,
  }
}
