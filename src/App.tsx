import React, { useState, useEffect, useLayoutEffect, useCallback } from 'react'
import { Routes, Route, useLocation, Navigate } from 'react-router-dom'
import { motion, AnimatePresence } from 'framer-motion'

import HomeScreen from './screens/HomeScreen'
import DailyEarnUpgradesScreen from './screens/DailyEarnUpgradesScreen'
import ProfileScreen from './screens/ProfileScreen'
import ConnectWalletScreen from './screens/ConnectWalletScreen'
import InviteFriendsScreen from './screens/InviteFriendsScreen'
import LeaderboardScreen from './screens/LeaderboardScreen'
import LeaguesScreen from './screens/LeaguesScreen'
import ClanScreen from './screens/ClanScreen'
import VideoCodeAdmin from './components/VideoCodeAdmin'
import ProtectedAdminRoute from './components/ProtectedAdminRoute'
import MarketingHomePage from './pages/MarketingHomePage'
import AdminPanelPage from './pages/AdminPanelPage'

import BottomNavigation from './components/BottomNavigation'
import TopBar from './components/TopBar'

import { useGameState } from './hooks/useGameState'
import { useTelegram } from './hooks/useTelegram'
import { useStarsCheckout } from './hooks/useStarsCheckout'
import LegalPage from './pages/LegalPage'
import { apiService } from './services/api'
import { shouldRedirectRootToHome } from './utils/telegramEnv'

/** Public GitHub Pages routes — no Telegram JWT / Mini App chrome. */
function PublicRoutes() {
  return (
    <Routes>
      <Route path="/home" element={<MarketingHomePage />} />
      <Route path="/terms" element={<LegalPage kind="terms" />} />
      <Route path="/privacy" element={<LegalPage kind="privacy" />} />
      <Route path="/admin-panel" element={<AdminPanelPage />} />
      <Route path="*" element={<Navigate to="/home" replace />} />
    </Routes>
  )
}

function MiniAppShell() {
  const location = useLocation()
  const { user, isReady, getInitData, getStartParam } = useTelegram()

  const [currentUserId, setCurrentUserId] = useState<string | null>(null)
  const [authError, setAuthError] = useState<string | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [referralLink, setReferralLink] = useState<string | null>(null)

  const {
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
  } = useGameState(currentUserId || undefined)

  const refreshAfterStars = useCallback(() => {
    return refreshGameState()
  }, [refreshGameState])
  const { start: startSubscribe, busy: subscribeBusy } = useStarsCheckout(refreshAfterStars)

  useLayoutEffect(() => {
    window.Telegram?.WebApp?.mainButton?.hide?.()
  }, [location.pathname])

  useEffect(() => {
    if (location.pathname === '/' && shouldRedirectRootToHome()) {
      return
    }
  }, [location.pathname])

  useEffect(() => {
    if (!isReady) return
    if (location.pathname === '/' && shouldRedirectRootToHome()) {
      setIsLoading(false)
      return
    }

    const initGame = async () => {
      setIsLoading(true)
      setAuthError(null)

      try {
        const initData = getInitData()
        const startParam = getStartParam()
        const urlParams = new URLSearchParams(window.location.search)
        const urlUserId = urlParams.get('userId')

        let telegramUserId: string | null = null

        if (initData) {
          const authResult = await apiService.authenticateWithTelegram(initData, startParam)
          telegramUserId = authResult.user?.telegramId || null
        } else {
          const devUserId = urlUserId || user?.id?.toString()
          if (!devUserId) {
            setAuthError(
              'Open this app from Telegram, or pass ?userId=... with ALLOW_DEV_AUTH enabled on the backend.'
            )
            setIsLoading(false)
            return
          }

          try {
            const authResult = await apiService.authenticateDev({
              telegramId: String(devUserId),
              username: user?.username || 'localuser',
              firstName: user?.firstName || 'Local',
              lastName: user?.lastName || 'User',
              start: startParam,
            })
            telegramUserId = authResult.user?.telegramId || String(devUserId)
          } catch (devAuthError: any) {
            setAuthError(
              devAuthError?.message ||
                'Dev auth failed. Set ALLOW_DEV_AUTH=true on the backend for local testing, or open from Telegram.'
            )
            setIsLoading(false)
            return
          }
        }

        if (!telegramUserId) {
          setAuthError('Could not resolve Telegram user id after authentication.')
          setIsLoading(false)
          return
        }

        setCurrentUserId(telegramUserId)
        localStorage.setItem('current_user_id', telegramUserId)

        const initResult = await apiService.initUser()
        setReferralLink(initResult.referralLink || null)

        const gameStateResult = await apiService.getGameState()
        loadGameState(gameStateResult.data)
        await refreshBossState()
      } catch (error: any) {
        console.error('Failed to initialize game:', error)
        setAuthError(error?.message || 'Failed to authenticate with the server.')
      } finally {
        setIsLoading(false)
      }
    }

    initGame()
  }, [isReady, location.pathname]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (typeof window !== 'undefined') {
      ;(window as any).refreshGameState = refreshGameState
    }
  }, [refreshGameState])

  if (location.pathname === '/' && shouldRedirectRootToHome()) {
    return <Navigate to="/home" replace />
  }

  if (isLoading) {
    return (
      <div className="tg-app flex items-center justify-center">
        <div className="text-center">
          <p className="font-yorza-display tracking-[0.28em] text-[#e8c547] text-3xl mb-6">YORZA</p>
          <div className="animate-spin rounded-full h-10 w-10 border-2 border-[#e8c547] border-t-transparent mx-auto"></div>
        </div>
      </div>
    )
  }

  if (authError) {
    return (
      <div className="tg-app flex items-center justify-center p-6">
        <div className="text-center max-w-sm">
          <p className="font-yorza-display tracking-[0.28em] text-[#e8c547] text-3xl mb-4">YORZA</p>
          <h1 className="text-xl font-semibold mb-2">Sign-in required</h1>
          <p className="text-white/70 mb-4">{authError}</p>
          <a href="https://t.me/YORZAEARNBOT" className="yorza-cta inline-flex px-5 py-3 text-sm font-semibold text-black rounded-xl">
            Open @YORZAEARNBOT
          </a>
        </div>
      </div>
    )
  }

  return (
    <div className="tg-app">
      <TopBar
        user={user}
        gameState={gameState}
        onSubscribe={startSubscribe}
        subscribeBusy={subscribeBusy}
      />

      <main className="pb-20">
        <AnimatePresence mode="wait">
          <Routes location={location} key={location.pathname}>
            <Route
              path="/"
              element={
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.3 }}
                >
                  <HomeScreen
                    gameState={gameState}
                    onTap={tap}
                    bossState={bossState}
                    onBossUpdate={setBossState}
                  />
                </motion.div>
              }
            />
            <Route
              path="/daily-earn"
              element={
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.3 }}
                >
                  <DailyEarnUpgradesScreen
                    gameState={gameState}
                    onCompleteDailyTask={completeDailyTask}
                    onPurchaseUpgrade={purchaseUpgrade}
                    onCampaignReward={applyCampaignReward}
                  />
                </motion.div>
              }
            />
            <Route
              path="/profile"
              element={
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.3 }}
                >
                  <ProfileScreen
                    gameState={gameState}
                    onSubscribe={startSubscribe}
                    subscribeBusy={subscribeBusy}
                  />
                </motion.div>
              }
            />
            <Route
              path="/leagues"
              element={
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.3 }}
                >
                  <LeaguesScreen />
                </motion.div>
              }
            />
            <Route
              path="/clans"
              element={
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.3 }}
                >
                  <ClanScreen />
                </motion.div>
              }
            />
            <Route
              path="/leaderboard"
              element={
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.3 }}
                >
                  <LeaderboardScreen />
                </motion.div>
              }
            />
            <Route
              path="/connect-wallet"
              element={
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.3 }}
                >
                  <ConnectWalletScreen
                    gameState={gameState}
                    onSetWalletConnection={setWalletConnection}
                  />
                </motion.div>
              }
            />
            <Route
              path="/invite-friends"
              element={
                <motion.div
                  initial={{ opacity: 0, y: 20 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{ duration: 0.3 }}
                >
                  <InviteFriendsScreen gameState={gameState} referralLink={referralLink} />
                </motion.div>
              }
            />
            <Route
              path="/admin/video-codes"
              element={
                <ProtectedAdminRoute>
                  <motion.div
                    initial={{ opacity: 0, y: 20 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -20 }}
                    transition={{ duration: 0.3 }}
                  >
                    <VideoCodeAdmin />
                  </motion.div>
                </ProtectedAdminRoute>
              }
            />
          </Routes>
        </AnimatePresence>
      </main>

      <BottomNavigation currentPath={location.pathname} />
    </div>
  )
}

function App() {
  const location = useLocation()
  const isPublic =
    location.pathname === '/home' ||
    location.pathname === '/terms' ||
    location.pathname === '/privacy' ||
    location.pathname === '/admin-panel' ||
    location.pathname.startsWith('/admin-panel/')

  if (isPublic) {
    return <PublicRoutes />
  }

  return <MiniAppShell />
}

export default App
