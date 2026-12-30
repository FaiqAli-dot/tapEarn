import React from 'react'

interface ClanTagBadgeProps {
  tag: string
  primary?: string
  className?: string
}

const ClanTagBadge: React.FC<ClanTagBadgeProps> = ({
  tag,
  primary = '#e8c547',
  className = '',
}) => {
  if (!tag) return null
  return (
    <span
      className={`inline-flex items-center px-1.5 py-0.5 text-[10px] font-semibold tracking-wider border border-white/15 ${className}`}
      style={{ color: primary, background: `${primary}18` }}
    >
      [{tag}]
    </span>
  )
}

export default ClanTagBadge
