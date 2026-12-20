import { Menu, X } from 'lucide-react';
import { useState } from 'react';
import type { User } from '../types';
import { PWAInstallButton } from './PWAInstallButton';

interface HeaderProps {
  currentPath: string;
  user: User | null;
  onNavigate: (path: string) => void;
}

const NAV_LINKS = [
  { label: 'Games', path: '/#games' },
  { label: 'Offers', path: '/#offers' },
  { label: 'Track Order', path: '/track' },
  { label: 'Support', path: '/support' },
  { label: 'Owner', path: '/owner' },
];

export function Header({ currentPath, user, onNavigate }: HeaderProps) {
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLinkClick = (path: string) => {
    setMobileOpen(false);
    onNavigate(path);
  };

  const isActive = (path: string) => {
    if (path.startsWith('/#')) return currentPath === '/';
    return currentPath === path || currentPath.startsWith(`${path}/`);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#07080D]/90 backdrop-blur-md pt-[env(safe-area-inset-top)]">
      <div className="mx-auto flex max-w-[1280px] items-center justify-between gap-8 px-4 sm:px-6 h-14 md:h-16">
        {/* Zone 1: Brand wordmark only */}
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault();
            handleLinkClick('/');
          }}
          className="flex items-center gap-2.5 font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded"
        >
          <img
            src="/pwa-192x192.png"
            alt=""
            aria-hidden="true"
            className="h-7 w-7 rounded-md border border-white/10 object-cover"
          />
          <span>SENGRA TOP-UP</span>
        </a>

        {/* Zone 2: 5 clean single-line navigation links */}
        <nav aria-label="Primary navigation" className="hidden md:flex items-center gap-7">
          {NAV_LINKS.map((link) => {
            const active = isActive(link.path);
            return (
              <a
                key={link.label}
                href={link.path}
                onClick={(e) => {
                  e.preventDefault();
                  handleLinkClick(link.path);
                }}
                className={`relative text-sm font-medium transition-colors whitespace-nowrap shrink-0 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 rounded ${
                  active ? 'text-white' : 'text-slate-400 hover:text-white'
                }`}
              >
                {link.label}
              </a>
            );
          })}
        </nav>

        {/* Zone 3: 1 primary action */}
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => handleLinkClick(user ? (user.role === 'owner' ? '/owner' : '/account') : '/account')}
            className="sengra-gradient-btn hidden sm:inline-flex items-center justify-center rounded-lg px-4 py-2 text-sm font-semibold text-white whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
          >
            {user ? (user.role === 'owner' ? 'Owner Console' : user.name.split(' ')[0]) : 'Sign In'}
          </button>

          <button
            type="button"
            aria-label={mobileOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={mobileOpen}
            onClick={() => setMobileOpen((prev) => !prev)}
            className="inline-flex md:hidden items-center justify-center min-w-[44px] min-h-[44px] rounded-lg border border-white/10 p-2 text-slate-300 hover:text-white hover:border-white/20 cursor-pointer"
          >
            {mobileOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>
      </div>

      {mobileOpen && (
        <div className="md:hidden border-t border-white/[0.08] bg-[#0B0E17] px-4 py-4">
          <nav className="flex flex-col gap-1">
            {NAV_LINKS.map((link) => (
              <a
                key={link.label}
                href={link.path}
                onClick={(e) => {
                  e.preventDefault();
                  handleLinkClick(link.path);
                }}
                className="flex items-center min-h-[44px] rounded-lg px-3 py-2.5 text-sm font-medium text-slate-200 hover:bg-white/[0.05] hover:text-white"
              >
                {link.label}
              </a>
            ))}
            <div className="mt-3 space-y-2.5">
              <button
                type="button"
                onClick={() => handleLinkClick(user ? (user.role === 'owner' ? '/owner' : '/account') : '/account')}
                className="sengra-gradient-btn w-full min-h-[44px] rounded-lg px-4 py-2.5 text-sm font-semibold text-white cursor-pointer"
              >
                {user ? (user.role === 'owner' ? 'Owner Console' : `Account (${user.name.split(' ')[0]})`) : 'Sign In / Sign Up'}
              </button>
              <PWAInstallButton variant="block" />
            </div>
          </nav>
        </div>
      )}
    </header>
  );
}
