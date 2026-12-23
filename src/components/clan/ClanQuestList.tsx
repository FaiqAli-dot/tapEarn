import React from 'react'
import { motion } from 'framer-motion'
import { Check, Gift, Loader2 } from 'lucide-react'
import type { ClanQuestView } from '../../types/game'

interface ClanQuestListProps {
  quests: ClanQuestView[]
  claimingId: string | null
  onClaim: (questId: string) => void
}

const ClanQuestList: React.FC<ClanQuestListProps> = ({
  quests,
  claimingId,
  onClaim,
}) => {
  if (!quests.length) {
    return <p className="text-sm text-white/50">No weekly clan quests yet.</p>
  }

  return (
    <div className="space-y-3">
      {quests.map((q, index) => {
        const pct = q.target > 0 ? Math.min(100, Math.round((q.progress / q.target) * 100)) : 0
        return (
          <motion.div
            key={q.questId}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.05 }}
            className="border border-white/10 bg-white/[0.03] p-3"
          >
            <div className="flex items-start justify-between gap-2 mb-2">
              <div>
                <h4 className="text-sm font-semibold text-white/90">{q.title}</h4>
                <p className="text-xs text-white/50 mt-0.5">{q.description}</p>
              </div>
              <span className="text-[10px] text-[#e8c547] whitespace-nowrap">
                +{q.ypReward} YP
              </span>
            </div>
            <div className="h-1.5 bg-white/10 rounded-full overflow-hidden mb-2">
              <div
                className="h-full bg-[#e8c547] transition-all"
                style={{ width: `${pct}%` }}
              />
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[11px] text-white/45">
                {q.progress.toLocaleString()} / {q.target.toLocaleString()}
              </span>
              {q.claimed ? (
                <span className="inline-flex items-center gap-1 text-[11px] text-emerald-400">
                  <Check className="w-3 h-3" /> Claimed
                </span>
              ) : q.claimable ? (
                <button
                  type="button"
                  disabled={claimingId === q.questId}
                  onClick={() => onClaim(q.questId)}
                  className="inline-flex items-center gap-1 text-[11px] px-2 py-1 bg-[#e8c547] text-black font-semibold disabled:opacity-50"
                >
                  {claimingId === q.questId ? (
                    <Loader2 className="w-3 h-3 animate-spin" />
                  ) : (
                    <Gift className="w-3 h-3" />
                  )}
                  Claim
                </button>
              ) : (
                <span className="text-[11px] text-white/35">{pct}%</span>
              )}
            </div>
          </motion.div>
        )
      })}
    </div>
  )
}

export default ClanQuestList
