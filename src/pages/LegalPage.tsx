import React, { useEffect, useState } from 'react'
import { apiService } from '../services/api'
import {
  resolvePublicTreasuryAddress,
  tonviewerAddressUrl,
} from '../config/ton'

const copy = {
  terms: {
    title: 'Terms',
    body: [
      'Operator (placeholder): YORZA is operated by [OPERATOR LEGAL NAME], [JURISDICTION]. Replace this placeholder before public marketing that relies on these Terms.',
      'YORZA Points (YP) are a closed-loop, off-chain in-app score. They are not cash, not a cryptocurrency or token, not redeemable for TON or Stars, and they carry no cash value outside the Mini App. There is no airdrop, token sale, passive-income promise, or guaranteed earnings.',
      'Paid features (Telegram Stars membership and any future Stars items) are for users 18 years of age or older. If you are under 18, do not purchase.',
      'A membership is 100 Telegram Stars for 30 days. It sets tap power to twice the stored upgrade, raises the energy cap to 2,000, and shows a Member badge. Perks end when the subscription expires. Stars are confirmed only by Telegram; closing the payment sheet does not activate membership.',
      'When auto-renew is enabled for your bot, Telegram may charge Stars every 30 days until you cancel in Telegram Stars settings. Manual non-recurring purchases may extend expiry; a second auto-renewing subscription invoice is refused while one is already active.',
      'Refund policy: request help with /paysupport in the bot. Refunds of Stars, if approved by an admin, use Telegram refundStarPayment for that charge id, revoke remaining membership days covered by that charge, and void any unpaid first-month referral share tied to that charge. YP grants are not cashed out as Stars.',
      'Referral program (one level only): sharing an invite link is free; affiliates never deposit with YORZA. When a referred friend pays their first Stars membership month and the inviter has a verified TON wallet at payment time, the inviter is owed 50% of the Stars charged — 50 Stars on a 100-Star month — paid later in TON after Fragment clearance (about 21 days). Renewals stay with YORZA. If the inviter has no verified wallet at payment time, no TON payout is created. YORZA may change or end the referral program at any time.',
      'You are solely responsible for any taxes that apply to referral TON you receive. YORZA does not provide tax advice.',
      'By using paid features you agree to these Terms and Telegram’s terms for Stars.',
    ],
  },
  privacy: {
    title: 'Privacy',
    body: [
      'Operator (placeholder): [OPERATOR LEGAL NAME], [JURISDICTION].',
      'YORZA stores your Telegram id, username, game progress, referral link, and the TON address you verify for payouts. YP stays closed-loop and off-chain — not cash and not a token.',
      'Wallet proof is a ton_proof signature. YORZA does not receive or store your seed phrase.',
      'Stars payments are processed by Telegram. YORZA stores the charge id so a payment can be applied once and so admins can process approved refunds.',
      'The public verified-payouts feed shows only a masked payout wallet, the Stars share label, and an on-chain settlement transaction link. It does not publish Telegram identities.',
      'Paid features are for users 18+. Contact /paysupport in the bot for payment questions.',
    ],
  },
} as const

const LegalPage: React.FC<{ kind: 'terms' | 'privacy' }> = ({ kind }) => {
  const page = copy[kind]
  const [treasuryAddress, setTreasuryAddress] = useState<string | null>(
    resolvePublicTreasuryAddress()
  )
  const [treasuryExplorerUrl, setTreasuryExplorerUrl] = useState<string | null>(
    resolvePublicTreasuryAddress()
      ? tonviewerAddressUrl(resolvePublicTreasuryAddress() as string)
      : null
  )

  useEffect(() => {
    if (kind !== 'terms') return
    let cancelled = false
    ;(async () => {
      try {
        const cfg = await apiService.getPublicConfig()
        if (cancelled || !cfg?.treasuryAddress) return
        setTreasuryAddress(cfg.treasuryAddress)
        setTreasuryExplorerUrl(
          cfg.treasuryExplorerUrl || tonviewerAddressUrl(cfg.treasuryAddress)
        )
      } catch {
        /* keep build-time VITE fallback / empty state */
      }
    })()
    return () => {
      cancelled = true
    }
  }, [kind])

  return (
    <div className="yorza-public min-h-screen">
      <div className="yorza-public__bg" aria-hidden />
      <main className="relative z-10 max-w-xl mx-auto px-6 py-16">
        <a href={`${import.meta.env.BASE_URL}home`} className="text-sm text-white/50">
          YORZA
        </a>
        <h1 className="font-yorza-display text-4xl text-[#e8c547] mt-6 mb-6">{page.title}</h1>
        <div className="space-y-4 text-white/75 leading-relaxed">
          {page.body.map((paragraph) => (
            <p key={paragraph}>{paragraph}</p>
          ))}
        </div>

        {kind === 'terms' && (
          <section className="mt-10 pt-8 border-t border-white/10">
            <h2 className="font-yorza-display text-2xl text-[#e8c547] mb-3">Official treasury</h2>
            <p className="text-white/75 leading-relaxed mb-3">
              Referral TON settlements are sent from YORZA’s published treasury wallet. Verify
              payouts on Tonviewer using settlement transaction links in the Mini App Invite tab.
            </p>
            {treasuryAddress ? (
              <p className="text-sm">
                <span className="text-white/50 block mb-1">TON address</span>
                <a
                  href={treasuryExplorerUrl || tonviewerAddressUrl(treasuryAddress)}
                  target="_blank"
                  rel="noreferrer"
                  className="font-mono text-[#e8c547] break-all underline"
                >
                  {treasuryAddress}
                </a>
              </p>
            ) : (
              <p className="text-sm text-white/50">
                Treasury address not published yet. Ops: set{' '}
                <span className="font-mono text-white/70">PUBLIC_TON_TREASURY_ADDRESS</span> on the
                API and optionally{' '}
                <span className="font-mono text-white/70">VITE_PUBLIC_TON_TREASURY_ADDRESS</span> for
                GitHub Pages builds.
              </p>
            )}
          </section>
        )}
      </main>
    </div>
  )
}

export default LegalPage
