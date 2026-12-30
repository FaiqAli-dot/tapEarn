import React, { useState, useEffect } from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { bindMainButton, useTelegram } from '../hooks/useTelegram'
import { GameState, PointHistoryEntry } from '../types/game'
import { apiService } from '../services/api'
import {
  User,
  Trophy,
  Users,
  Coins,
  Zap,
  TrendingUp,
  Copy,
  Check,
  ChevronRight,
  Wallet,
  History,
  Shield,
} from 'lucide-react'
import ClanTagBadge from '../components/clan/ClanTagBadge'

interface ProfileScreenProps {
  gameState: GameState
  onSubscribe: () => void
  subscribeBusy: boolean
}

const POINT_LABELS: Record<string, string> = {
  CLICK: 'Tap',
  QUEST_REWARD: 'Quest',
  QUEST_BONUS: 'Quest',
  VIDEO: 'Campaign',
  SPONSORED_TASK: 'Campaign',
  REFERRAL: 'Invite',
  REFERRAL_MILESTONE: 'Invite milestone',
  STREAK_MILESTONE: 'Streak',
  LIFETIME_MILESTONE: 'Milestone',
  LEVEL_REWARD: 'Level',
  SEASON_REWARD: 'League season',
}

const ProfileScreen: React.FC<ProfileScreenProps> = ({ gameState, onSubscribe, subscribeBusy }) => {
  const { user, hapticFeedback, webApp } = useTelegram()
  const subscribed = Boolean(gameState.tonSubscription?.active)
  const [copied, setCopied] = useState(false)
  const [pointHistory, setPointHistory] = useState<PointHistoryEntry[]>([])
  const [historyLoading, setHistoryLoading] = useState(true)
  const [clanTag, setClanTag] = useState<string | null>(null)
  const [clanPrimary, setClanPrimary] = useState<string | undefined>(undefined)

  useEffect(() => {
    let cancelled = false
    apiService
      .getPointHistory(30)
      .then((entries) => {
        if (!cancelled) setPointHistory(entries)
      })
      .catch((error) => {
        console.error('Failed to load point history:', error)
      })
      .finally(() => {
        if (!cancelled) setHistoryLoading(false)
      })
    apiService
      .getMyClan()
      .then((mine) => {
        if (cancelled) return
        if (mine.clan?.tag) {
          setClanTag(mine.clan.tag)
          setClanPrimary(mine.clan.colors?.primary)
        } else {
          setClanTag(null)
        }
      })
      .catch(() => {
        if (!cancelled) setClanTag(null)
      })
    return () => {
      cancelled = true
    }
  }, [])

  useEffect(() => {
    if (subscribed) return
    return bindMainButton(webApp, 'Subscribe · 100 Stars', onSubscribe)
  }, [subscribed, webApp, onSubscribe])

  const formatPointType = (type: string) =>
    POINT_LABELS[type] || type.replace(/_/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase())

  const copyReferralCode = async () => {
    try {
      await navigator.clipboard.writeText(gameState.referralCode)
      setCopied(true)
      hapticFeedback('light')
      setTimeout(() => setCopied(false), 2000)
    } catch (error) {
      console.error('Failed to copy:', error)
    }
  }

  const stats = [
    {
      label: 'Total Points Earned',
      value: gameState.totalPointsEarned.toLocaleString(),
      icon: Coins,
      color: 'text-yellow-600',
      bgColor: 'bg-yellow-100',
    },
    {
      label: 'Total Taps',
      value: gameState.totalTaps.toLocaleString(),
      icon: Zap,
      color: 'text-blue-600',
      bgColor: 'bg-blue-100',
    },
    {
      label: 'Referral Earnings',
      value: gameState.referralEarnings.toLocaleString(),
      icon: Users,
      color: 'text-purple-600',
      bgColor: 'bg-purple-100',
    },
  ]

  const upgrades = [
    {
      name: 'Tap Power',
      level: gameState.tapPower,
      maxLevel: 5,
      icon: Zap,
      color: 'from-blue-500 to-blue-600',
    },
    {
      name: 'Energy Regen',
      level: Math.max(0, gameState.energyRegenRate - 3),
      maxLevel: 7,
      icon: TrendingUp,
      color: 'from-purple-500 to-purple-600',
    },
  ]

  return (
    <div className="min-h-screen p-4">
      <div className="text-center mb-6">
        <h1 className="text-2xl font-bold text-gray-800 mb-2">You</h1>
      </div>

      <div className="tg-card p-4 mb-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-semibold">
              {subscribed ? 'Member' : '100 Stars / 30 days'}
            </h3>
            <p className="text-sm text-gray-600 mt-1">
              {subscribed
                ? `Until ${
                    gameState.tonSubscription?.expiresAt
                      ? new Date(gameState.tonSubscription.expiresAt).toLocaleDateString()
                      : '—'
                  }. 2× tap, 2,000 energy.`
                : '2× tap power, 2,000 energy, and a member badge.'}
            </p>
          </div>
          {subscribed ? (
            <span className="text-[10px] uppercase tracking-wider bg-[#e8c547] text-[#050505] rounded-full px-2 py-1 font-semibold">
              Badge
            </span>
          ) : (
            <button
              type="button"
              onClick={onSubscribe}
              disabled={subscribeBusy}
              className="tg-button text-sm px-3 py-2 whitespace-nowrap disabled:opacity-50"
            >
              {subscribeBusy ? '…' : 'Subscribe'}
            </button>
          )}
        </div>
        {!subscribed && gameState.hasReferrer && !gameState.referrerCanReceiveTon && (
          <p className="text-xs text-white/60 mt-3">
            Your inviter has no verified wallet, so this first month does not create a TON payout.
          </p>
        )}
      </div>

      <Link
        to="/connect-wallet"
        className="tg-card p-4 mb-4 flex items-center justify-between hover:bg-gray-50 transition-colors"
      >
        <div className="flex items-center space-x-3">
          <div className="w-10 h-10 bg-indigo-100 rounded-full flex items-center justify-center">
            <Wallet className="w-5 h-5 text-indigo-600" />
          </div>
          <div>
            <h3 className="font-semibold text-gray-800">TON Wallet</h3>
            <p className="text-sm text-gray-600">
              {gameState.walletVerified
                ? 'Verified for TON payouts'
                : gameState.walletConnected
                  ? 'Connected — verify to receive TON'
                  : 'Connect a wallet to receive referral TON'}
            </p>
          </div>
        </div>
        <ChevronRight className="w-5 h-5 text-gray-400" />
      </Link>

      <div className="tg-card p-6 mb-6">
        <div className="flex items-center space-x-4 mb-4">
          <div className="w-16 h-16 bg-gradient-to-br from-blue-400 to-indigo-600 rounded-full flex items-center justify-center">
            <User className="w-8 h-8 text-white" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold text-gray-800">{user?.firstName || 'Player'}</h2>
              {clanTag && <ClanTagBadge tag={clanTag} primary={clanPrimary} />}
            </div>
            <p className="text-gray-600">@{user?.username || 'player'}</p>
          </div>
        </div>

        <Link
          to="/clans"
          className="mt-4 flex items-center justify-between border border-white/10 px-3 py-2 hover:bg-white/[0.03]"
        >
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-[#e8c547]" />
            <span className="text-sm text-white/80">
              {clanTag ? `Clan [${clanTag}]` : 'Join or create a clan'}
            </span>
          </div>
          <ChevronRight className="w-4 h-4 text-white/40" />
        </Link>

        <Link
          to="/invite-friends"
          className="mt-2 flex items-center justify-between border border-white/10 px-3 py-2 hover:bg-white/[0.03]"
        >
          <div className="flex items-center gap-2">
            <Users className="w-4 h-4 text-[#e8c547]" />
            <span className="text-sm text-white/80">Invite friends</span>
          </div>
          <ChevronRight className="w-4 h-4 text-white/40" />
        </Link>

        <div className="bg-gradient-to-r from-purple-500 to-pink-500 p-4 rounded-lg text-white">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm opacity-90">Referral Code</p>
              <p className="text-xl font-bold font-mono">{gameState.referralCode}</p>
            </div>
            <button
              onClick={copyReferralCode}
              className="p-2 bg-white/20 rounded-lg hover:bg-white/30 transition-colors"
            >
              {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-4 mb-6">
        {stats.map((stat, index) => {
          const IconComponent = stat.icon
          return (
            <motion.div
              key={stat.label}
              initial={{ opacity: 0, y: 20 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: index * 0.1 }}
              className="tg-card p-4 text-center"
            >
              <div
                className={`w-12 h-12 ${stat.bgColor} rounded-full flex items-center justify-center mx-auto mb-3`}
              >
                <IconComponent className={`w-6 h-6 ${stat.color}`} />
              </div>
              <div className="text-2xl font-bold text-gray-800 mb-1">{stat.value}</div>
              <div className="text-sm text-gray-600">{stat.label}</div>
            </motion.div>
          )
        })}
      </div>

      <div className="tg-card p-4 mb-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-4 flex items-center">
          <History className="w-5 h-5 mr-2 text-blue-600" />
          Earning History
        </h3>
        {historyLoading ? (
          <p className="text-sm text-gray-500">Loading recent earnings...</p>
        ) : pointHistory.length === 0 ? (
          <p className="text-sm text-gray-500">No earnings yet — tap, complete quests, or invite friends.</p>
        ) : (
          <div className="space-y-3">
            {pointHistory.map((entry) => (
              <div
                key={entry.id}
                className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
              >
                <div>
                  <p className="font-medium text-gray-800">{formatPointType(entry.type)}</p>
                  <p className="text-xs text-gray-500">
                    {entry.description || new Date(entry.createdAt).toLocaleString()}
                  </p>
                </div>
                <span className="font-bold text-[#e8c547]">
                  {entry.amount >= 0 ? '+' : ''}
                  {entry.amount.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>

      <div className="tg-card p-4">
        <h3 className="text-lg font-semibold text-gray-800 mb-4 flex items-center">
          <Trophy className="w-5 h-5 mr-2 text-yellow-600" />
          Current Upgrades
        </h3>
        <div className="space-y-3">
          {upgrades.map((upgrade, index) => {
            const IconComponent = upgrade.icon
            return (
              <motion.div
                key={upgrade.name}
                initial={{ opacity: 0, x: -20 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: index * 0.1 }}
                className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
              >
                <div className="flex items-center space-x-3">
                  <div
                    className={`w-8 h-8 bg-gradient-to-r ${upgrade.color} rounded-full flex items-center justify-center`}
                  >
                    <IconComponent className="w-4 h-4 text-white" />
                  </div>
                  <span className="font-medium text-gray-700">{upgrade.name}</span>
                </div>
                <div className="text-sm font-bold text-gray-800">
                  Lv {upgrade.level}/{upgrade.maxLevel}
                </div>
              </motion.div>
            )
          })}
        </div>
      </div>
    </div>
  )
}

export default ProfileScreen
