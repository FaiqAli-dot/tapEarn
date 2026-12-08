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
      'YORZA Points (YP) are a closed-loop, off-chain in-app score. They are not cash, not a token, and they are not redeemable for TON.',
      'A subscription is 100 Telegram Stars for 30 days. It sets tap power to twice the stored upgrade, raises the energy cap to 2,000, and shows a Member badge. Those perks end when the subscription expires.',
      'Stars are confirmed only by Telegram. Closing the payment sheet does not activate a subscription.',
      'If the subscriber’s inviter has a verified TON wallet at the time of the first Stars payment, that inviter is owed 50 Stars from that first month only, paid later in TON after YORZA withdraws Stars through Fragment (about 21 days for clearance). Renewals stay with YORZA. If the inviter has no verified wallet, no TON payout is created.',
      'Affiliates never deposit funds with YORZA. Sharing an invite link is free. Friends pay through Telegram Stars checkout; YORZA shares 50% of net proceeds from each friend’s first Stars month as described above.',
    ],
  },
  privacy: {
    title: 'Privacy',
    body: [
      'YORZA stores your Telegram id, username, game progress, referral link, and the TON address you verify for payouts. YP stays closed-loop and off-chain.',
      'Wallet proof is a ton_proof signature. YORZA does not receive or store your seed phrase.',
      'Stars payments are processed by Telegram. YORZA stores the charge id so a payment can be applied once.',
      'The public verified-payouts feed shows only a masked payout wallet, the Stars share label, and an on-chain settlement transaction link. It does not publish Telegram identities.',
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
