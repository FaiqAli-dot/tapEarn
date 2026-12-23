import React from 'react'
import { Link } from 'react-router-dom'
import { motion } from 'framer-motion'
import { Home, Coins, Users, Medal, Shield, User } from 'lucide-react'

interface NavItem {
  path: string
  label: string
  icon: React.ComponentType<{ className?: string }>
}

/** Invite + Clans both stay in bottom nav (owner-confirmed). */
const navItems: NavItem[] = [
  { path: '/', label: 'Home', icon: Home },
  { path: '/daily-earn', label: 'Earn', icon: Coins },
  { path: '/invite-friends', label: 'Invite', icon: Users },
  { path: '/clans', label: 'Clans', icon: Shield },
  { path: '/leagues', label: 'Leagues', icon: Medal },
  { path: '/profile', label: 'You', icon: User },
]

const BottomNavigation: React.FC<{ currentPath: string }> = ({ currentPath }) => {
  return (
    <nav
      className="fixed bottom-0 left-0 right-0 z-50 border-t border-white/10 bg-[#050505]/95 px-2 pt-1"
      style={{ paddingBottom: 'calc(0.4rem + env(safe-area-inset-bottom))' }}
    >
      <div className="flex justify-around items-center max-w-md mx-auto">
        {navItems.map((item) => {
          const IconComponent = item.icon
          const isActive = currentPath === item.path

          return (
            <Link key={item.path} to={item.path} className="nav-item relative min-w-0 flex-1">
              {isActive && (
                <motion.div
                  layoutId="activeTab"
                  className="absolute inset-0 bg-[#e8c547]/15 rounded-lg"
                  initial={false}
                  transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                />
              )}
              <div className="relative z-10 flex flex-col items-center justify-center py-1.5 px-0.5">
                <IconComponent className={`w-[18px] h-[18px] ${isActive ? 'text-[#e8c547]' : 'text-white/45'}`} />
                <span className={`text-[9px] mt-0.5 truncate max-w-full ${isActive ? 'text-[#e8c547] font-medium' : 'text-white/45'}`}>
                  {item.label}
                </span>
              </div>
            </Link>
          )
        })}
      </div>
    </nav>
  )
}

export default BottomNavigation
