import { Gamepad2, LifeBuoy, Search, Shield, User as UserIcon } from 'lucide-react';
import type { User } from '../types';

interface MobileBottomNavProps {
  currentPath: string;
  user: User | null;
  onNavigate: (path: string) => void;
}

export function MobileBottomNav({ currentPath, user, onNavigate }: MobileBottomNavProps) {
  const isOwner = user?.role === 'owner';

  const items = [
    {
      label: 'Games',
      path: '/',
      active: currentPath === '/' || currentPath.startsWith('/game/'),
      icon: Gamepad2,
    },
    {
      label: 'Track',
      path: '/track',
      active: currentPath === '/track' || currentPath.startsWith('/track/'),
      icon: Search,
    },
    {
      label: 'Support',
      path: '/support',
      active: currentPath === '/support',
      icon: LifeBuoy,
    },
    {
      label: isOwner ? 'Owner' : user ? 'Account' : 'Sign In',
      path: isOwner ? '/owner' : '/account',
      active: isOwner ? currentPath === '/owner' : currentPath === '/account',
      icon: isOwner ? Shield : UserIcon,
    },
  ];

  return (
    <nav
      aria-label="Mobile app navigation"
      className="md:hidden fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-[#07080D]/95 backdrop-blur-md pb-[env(safe-area-inset-bottom)]"
    >
      <div className="grid grid-cols-4 h-16">
        {items.map((item) => {
          const Icon = item.icon;
          return (
            <button
              key={item.label}
              type="button"
              onClick={() => onNavigate(item.path)}
              className={`flex flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors cursor-pointer ${
                item.active ? 'text-blue-400' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              <Icon className="w-5 h-5" strokeWidth={item.active ? 2.2 : 1.8} />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}
