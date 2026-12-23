import React, { useState, useEffect } from 'react'
import { motion } from 'framer-motion'
import { useTelegram } from '../hooks/useTelegram'
import { GameState, Referral } from '../types/game'
import { apiService } from '../services/api'
import {
  resolvePublicTreasuryAddress,
  tonExplorerTxUrl,
  tonviewerAddressUrl,
  tonviewerTxUrl,
} from '../config/ton'
import {
  Copy,
  Check,
  Users,
  MessageCircle,
  ExternalLink,
  User,
  Loader2,
  Coins,
  ShieldCheck,
  Link2,
} from 'lucide-react'

interface InviteFriendsScreenProps {
  gameState: GameState
  referralLink: string | null
}

interface PublicSettledPayout {
  maskedWallet: string
  referrerShareStars: number
  amountLabel: string
  settlementTxHash: string
  explorerUrl: string
  settledAt: string | null
}

const InviteFriendsScreen: React.FC<InviteFriendsScreenProps> = ({ gameState, referralLink }) => {
  const { hapticFeedback, openTelegramLink, showAlert } = useTelegram()
  const [copied, setCopied] = useState(false)
  const [referrals, setReferrals] = useState<Referral[]>([])
  const [referredBy, setReferredBy] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [tonPayouts, setTonPayouts] = useState<any[]>([])
  const [starsPayouts, setStarsPayouts] = useState<any[]>([])
  const [subscriptions, setSubscriptions] = useState<any[]>([])
  const [settledFeed, setSettledFeed] = useState<PublicSettledPayout[]>([])
  const [feedLoading, setFeedLoading] = useState(true)
  const [treasuryAddress, setTreasuryAddress] = useState<string | null>(
    resolvePublicTreasuryAddress()
  )
  const [treasuryExplorerUrl, setTreasuryExplorerUrl] = useState<string | null>(
    resolvePublicTreasuryAddress()
      ? tonviewerAddressUrl(resolvePublicTreasuryAddress() as string)
      : null
  )

  const botUsername = (
    (import.meta as any).env?.VITE_TELEGRAM_BOT_USERNAME || 'YORZAEARNBOT'
  ).replace(/^@/, '')
  const link =
    referralLink || `https://t.me/${botUsername}?start=ref_${gameState.referralCode}`
  const referralText = `Join YORZA. Tap, invite, and subscribe for 100 Stars.\n\n${link}`

  useEffect(() => {
    const load = async () => {
      try {
        const result = await apiService.getUserProfile()
        const user = result.data
        setReferrals(user.referrals || [])
        setReferredBy(user.referredBy || user.referrerId || null)
        try {
          const history = await apiService.getPaymentHistory()
          setTonPayouts(history.data?.referralTonPayouts || [])
          setStarsPayouts(history.data?.starsReferralPayouts || [])
          setSubscriptions(history.data?.subscriptions || [])
        } catch {
          /* payment history optional until wallet flow used */
        }
      } catch (error) {
        console.error('Failed to load referral profile:', error)
      } finally {
        setLoading(false)
      }
    }
    load()
  }, [])

  useEffect(() => {
    const loadTrust = async () => {
      try {
        const trust = await apiService.getPublicAffiliateTrust(20)
        setSettledFeed(trust.settledPayouts || [])
        if (trust.treasuryAddress) {
          setTreasuryAddress(trust.treasuryAddress)
          setTreasuryExplorerUrl(
            trust.treasuryExplorerUrl || tonviewerAddressUrl(trust.treasuryAddress)
          )
        }
      } catch (error) {
        console.error('Failed to load public affiliate trust feed:', error)
      } finally {
        setFeedLoading(false)
      }
    }
    loadTrust()
  }, [])

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(link)
      setCopied(true)
      hapticFeedback('light')
      setTimeout(() => setCopied(false), 2000)
      showAlert('Referral link copied!')
    } catch {
      showAlert('Failed to copy link.')
    }
  }

  const handleShareTelegram = () => {
    hapticFeedback('light')
    const shareUrl = `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(referralText)}`
    openTelegramLink(shareUrl)
  }

  const handleShareWhatsApp = () => {
    hapticFeedback('light')
    window.open(`https://wa.me/?text=${encodeURIComponent(referralText)}`, '_blank')
  }

  return (
    <div className="min-h-screen p-4">
      <div className="text-center mb-6">
        <h1 className="text-2xl font-bold text-gray-800 mb-2">Invite Friends</h1>
        <p className="text-gray-600">One-level referrals — your referrer is locked after signup</p>
      </div>

      <div className="tg-card p-4 mb-6 border border-[#e8c547]/35 bg-[#e8c547]/5">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-full bg-[#e8c547]/20 flex items-center justify-center shrink-0">
            <ShieldCheck className="w-5 h-5 text-[#b8860b]" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-gray-800 mb-1">Zero upfront risk</h2>
            <p className="text-sm text-gray-600 leading-relaxed">
              Affiliates never deposit. Share your free invite link. Friends pay with Telegram Stars
              checkout. YORZA shares 50% of the Stars charged from each friend’s first Stars month —
              50 Stars on a 100-Star month — paid later in TON after Fragment clearance.
            </p>
          </div>
        </div>
      </div>

      <div className="tg-card p-6 mb-6">
        <div className="text-center mb-4">
          <div className="w-16 h-16 bg-gradient-to-r from-purple-500 to-pink-500 rounded-full flex items-center justify-center mx-auto mb-3">
            <Users className="w-8 h-8 text-white" />
          </div>
          <h2 className="text-2xl font-bold text-gray-800">{gameState.referralCount}</h2>
          <p className="text-gray-600">Friends Referred</p>
        </div>

        <div className="grid grid-cols-2 gap-4">
          <div className="text-center p-3 bg-gray-50 rounded-lg">
            <div className="text-lg font-bold text-green-600">
              +{gameState.referralEarnings.toLocaleString()}
            </div>
            <div className="text-xs text-gray-500">Referral Earnings</div>
          </div>
          <div className="text-center p-3 bg-gray-50 rounded-lg">
            <div className="text-lg font-bold text-blue-600 font-mono">{gameState.referralCode}</div>
            <div className="text-xs text-gray-500">Your Code</div>
          </div>
        </div>

        {referredBy && (
          <p className="text-sm text-gray-500 text-center mt-4">
            Referred by code: <span className="font-mono font-medium">{referredBy}</span> (cannot be
            changed)
          </p>
        )}
      </div>

      <div className="tg-card p-4 mb-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">Telegram Deep Link</h3>
        <div className="flex items-center space-x-2 p-3 bg-gray-50 rounded-lg mb-3">
          <input
            type="text"
            value={link}
            readOnly
            className="flex-1 bg-transparent text-sm font-mono text-gray-800 focus:outline-none"
          />
          <button onClick={handleCopyLink} className="p-2 text-gray-500 hover:text-gray-700">
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          </button>
        </div>
        <button
          onClick={handleShareTelegram}
          className="tg-button w-full flex items-center justify-center space-x-2 py-3"
        >
          <MessageCircle className="w-4 h-4" />
          <span>Share on Telegram</span>
        </button>
        <button
          onClick={handleShareWhatsApp}
          className="tg-button-secondary w-full mt-2 flex items-center justify-center space-x-2 py-3"
        >
          <ExternalLink className="w-4 h-4" />
          <span>WhatsApp</span>
        </button>
      </div>

      <div className="tg-card p-4 mb-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-3 flex items-center gap-2">
          <Coins className="w-5 h-5 text-amber-600" />
          Verified payouts
        </h3>
        <p className="text-xs text-gray-500 mb-3">
          Recent settled referral TON payouts with public Tonviewer proof. Same settlement data can
          power weekly @YORZA “Payouts Sent” receipts.
        </p>
        {feedLoading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="w-6 h-6 text-blue-500 animate-spin" />
          </div>
        ) : settledFeed.length > 0 ? (
          <div className="space-y-2">
            {settledFeed.map((p) => (
              <div
                key={p.settlementTxHash}
                className="flex items-center justify-between gap-3 p-3 bg-gray-50 rounded-lg text-sm"
              >
                <div className="min-w-0">
                  <div className="font-mono text-gray-800 truncate">{p.maskedWallet}</div>
                  <div className="text-xs text-gray-500">{p.amountLabel || '50 Stars in TON'}</div>
                </div>
                <button
                  className="text-blue-600 text-xs underline shrink-0 flex items-center gap-1"
                  onClick={() =>
                    window.open(p.explorerUrl || tonviewerTxUrl(p.settlementTxHash), '_blank')
                  }
                >
                  Tonviewer
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        ) : (
          <div className="text-center py-6 text-gray-500 text-sm">
            <p>No settled referral payouts yet.</p>
            <p className="mt-1">Settled transfers will appear here with Tonviewer links.</p>
          </div>
        )}

        <div className="mt-4 pt-4 border-t border-gray-100">
          <div className="flex items-start gap-2">
            <Link2 className="w-4 h-4 text-gray-400 mt-0.5 shrink-0" />
            <div className="min-w-0">
              <p className="text-xs font-medium text-gray-700">YORZA treasury</p>
              {treasuryAddress ? (
                <button
                  className="text-xs font-mono text-blue-600 underline break-all text-left"
                  onClick={() =>
                    window.open(
                      treasuryExplorerUrl || tonviewerAddressUrl(treasuryAddress),
                      '_blank'
                    )
                  }
                >
                  {treasuryAddress}
                </button>
              ) : (
                <p className="text-xs text-gray-500">
                  Official treasury address coming soon. Configure{' '}
                  <span className="font-mono">PUBLIC_TON_TREASURY_ADDRESS</span> on the API (or{' '}
                  <span className="font-mono">VITE_PUBLIC_TON_TREASURY_ADDRESS</span> for Pages).
                </p>
              )}
            </div>
          </div>
        </div>
      </div>

      <div className="tg-card p-4 mb-6">
        <h3 className="text-lg font-semibold text-gray-800 mb-4">Your Referrals</h3>
        {loading ? (
          <div className="flex justify-center py-6">
            <Loader2 className="w-6 h-6 text-blue-500 animate-spin" />
          </div>
        ) : referrals.length > 0 ? (
          <div className="space-y-3">
            {referrals.map((referral, index) => (
              <motion.div
                key={referral.userId}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: index * 0.05 }}
                className="flex items-center justify-between p-3 bg-gray-50 rounded-lg"
              >
                <div className="flex items-center space-x-3">
                  <div className="w-8 h-8 bg-purple-100 rounded-full flex items-center justify-center">
                    <User className="w-4 h-4 text-purple-600" />
                  </div>
                  <div>
                    <div className="font-medium text-gray-800">{referral.username || 'User'}</div>
                    <div className="text-xs text-gray-500">
                      Joined{' '}
                      {new Date(referral.joinedAt).toLocaleDateString(undefined, {
                        month: 'short',
                        day: 'numeric',
                        year: 'numeric',
                      })}
                    </div>
                  </div>
                </div>
              </motion.div>
            ))}
          </div>
        ) : (
          <div className="text-center py-8 text-gray-500">
            <Users className="w-12 h-12 mx-auto mb-3 text-gray-300" />
            <p>No referrals yet</p>
            <p className="text-sm">Share your link to start earning referral rewards</p>
          </div>
        )}
      </div>

      <div className="tg-card p-4">
        <h3 className="text-lg font-semibold text-gray-800 mb-3">How It Works</h3>
        <div className="space-y-2 text-sm text-gray-600">
          <p>1. Share your free Telegram deep link — you never deposit or prepay.</p>
          <p>2. When friends open @YORZAEARNBOT with your link, they are locked as your referral.</p>
          <p>
            3. Friends subscribe with Telegram Stars (100★ / month). On their first month, YORZA
            shares 50% of the Stars charged with you — 50 Stars on a 100-Star month, paid in TON
            after Fragment clearance (~21 days) — only if your wallet is verified at payment time.
          </p>
          <p>4. Referrer assignment is permanent and cannot be changed.</p>
        </div>
        {!gameState.walletVerified && (
          <p className="mt-3 text-sm text-[#e8c547]/90 border border-[#e8c547]/30 rounded-lg px-3 py-2">
            Your wallet is not verified. Connect and verify on the payout wallet screen or friends’
            first-month Stars payments will not create a TON payout for you.
          </p>
        )}
      </div>

      {(starsPayouts.length > 0 || tonPayouts.length > 0 || subscriptions.length > 0) && (
        <div className="tg-card p-4 mt-4">
          <h3 className="text-lg font-semibold text-gray-800 mb-3 flex items-center gap-2">
            <Coins className="w-5 h-5 text-amber-600" />
            Your Referral Payout History
          </h3>
          {starsPayouts.length > 0 && (
            <div className="space-y-2 mb-4">
              <p className="text-xs text-gray-500">50-Star referral shares (paid in TON after settlement)</p>
              {starsPayouts.map((p) => (
                <div key={p.id} className="p-3 bg-gray-50 rounded-lg text-sm">
                  <div className="flex justify-between gap-2">
                    <span>
                      {p.label ||
                        (p.status === 'SETTLED'
                          ? '50 Stars settled'
                          : '50 Stars owed (pending settlement)')}
                    </span>
                    <span
                      className={`text-[10px] uppercase tracking-wide font-semibold shrink-0 px-2 py-0.5 rounded ${
                        p.status === 'SETTLED'
                          ? 'bg-[#e8c547]/20 text-[#e8c547]'
                          : 'bg-white/10 text-white/70'
                      }`}
                    >
                      {p.status === 'SETTLED' ? 'SETTLED' : 'PENDING'}
                    </span>
                  </div>
                  {p.status === 'SETTLED' && (p.settlementTxHash || p.explorerUrl) && (
                    <button
                      className="text-blue-600 text-xs underline mt-1"
                      onClick={() =>
                        window.open(
                          p.settlementTxHash
                            ? tonviewerTxUrl(p.settlementTxHash)
                            : p.explorerUrl || tonExplorerTxUrl(p.settlementTxHash),
                          '_blank'
                        )
                      }
                    >
                      View on Tonviewer
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {tonPayouts.length > 0 && (
            <div className="space-y-2 mb-4">
              <p className="text-xs text-gray-500">Legacy on-chain TON referral payouts</p>
              {tonPayouts.map((p) => (
                <div key={p.id} className="p-3 bg-gray-50 rounded-lg text-sm">
                  <div className="flex justify-between">
                    <span>{(Number(p.amountNanoton) / 1e9).toFixed(4)} TON</span>
                    <span className="text-xs font-medium">{p.status}</span>
                  </div>
                  {p.txHash && (
                    <button
                      className="text-blue-600 text-xs underline mt-1"
                      onClick={() => window.open(p.explorerUrl || tonExplorerTxUrl(p.txHash), '_blank')}
                    >
                      Explorer
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
          {subscriptions.length > 0 && (
            <div className="space-y-2">
              <p className="text-xs text-gray-500">Your subscription payments</p>
              {subscriptions.slice(0, 5).map((s) => (
                <div key={s.id} className="p-3 bg-gray-50 rounded-lg text-sm flex justify-between">
                  <span>{(Number(s.grossAmountNanoton) / 1e9).toFixed(4)} TON gross</span>
                  <span className="text-xs">{s.status}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

export default InviteFriendsScreen
