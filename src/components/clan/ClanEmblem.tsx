import React from 'react'
import { Crown, Flame, Shield, Star, Sword } from 'lucide-react'
import type { ClanColors } from '../../types/game'

const ICONS: Record<string, React.ComponentType<{ className?: string; style?: React.CSSProperties }>> = {
  shield: Shield,
  sword: Sword,
  crown: Crown,
  flame: Flame,
  star: Star,
  wolf: Shield,
  eagle: Star,
  dragon: Flame,
}

interface ClanEmblemProps {
  emblem?: string
  colors?: ClanColors | null
  tag?: string
  size?: 'sm' | 'md' | 'lg'
}

const SIZE = {
  sm: 'w-9 h-9',
  md: 'w-14 h-14',
  lg: 'w-20 h-20',
}

const ICON_SIZE = {
  sm: 'w-4 h-4',
  md: 'w-6 h-6',
  lg: 'w-9 h-9',
}

const ClanEmblem: React.FC<ClanEmblemProps> = ({
  emblem = 'shield',
  colors,
  tag,
  size = 'md',
}) => {
  const Icon = ICONS[emblem] || Shield
  const primary = colors?.primary || '#e8c547'
  const secondary = colors?.secondary || '#1a1a1a'

  return (
    <div
      className={`${SIZE[size]} rounded-xl flex flex-col items-center justify-center border border-white/10`}
      style={{
        background: `linear-gradient(145deg, ${secondary} 0%, ${primary}33 100%)`,
      }}
    >
      <Icon className={ICON_SIZE[size]} style={{ color: primary }} />
      {tag && size !== 'sm' && (
        <span className="text-[9px] font-semibold tracking-widest mt-0.5" style={{ color: primary }}>
          [{tag}]
        </span>
      )}
    </div>
  )
}

export default ClanEmblem
