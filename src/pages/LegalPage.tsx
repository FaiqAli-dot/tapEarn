import React from 'react'

const copy = {
  terms: {
    title: 'Terms',
    body: [
      'YORZA Points (YP) are a closed-loop, off-chain in-app score. They are not cash, not a token, and they are not redeemable for TON.',
      'A subscription is 100 Telegram Stars for 30 days. It sets tap power to twice the stored upgrade, raises the energy cap to 2,000, and shows a Member badge. Those perks end when the subscription expires.',
      'Stars are confirmed only by Telegram. Closing the payment sheet does not activate a subscription.',
      'If the subscriber’s inviter has a verified TON wallet at the time of the first Stars payment, that inviter is owed 50 Stars from that first month only, paid later in TON after YORZA withdraws Stars through Fragment (about 21 days for clearance). Renewals stay with YORZA. If the inviter has no verified wallet, no TON payout is created.',
    ],
  },
  privacy: {
    title: 'Privacy',
    body: [
      'YORZA stores your Telegram id, username, game progress, referral link, and the TON address you verify for payouts. YP stays closed-loop and off-chain.',
      'Wallet proof is a ton_proof signature. YORZA does not receive or store your seed phrase.',
      'Stars payments are processed by Telegram. YORZA stores the charge id so a payment can be applied once.',
    ],
  },
} as const

const LegalPage: React.FC<{ kind: 'terms' | 'privacy' }> = ({ kind }) => {
  const page = copy[kind]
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
      </main>
    </div>
  )
}

export default LegalPage
