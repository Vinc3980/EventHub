/**
 * Compact chrome for <1024px: slim top bar and bottom tab bar.
 */
import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { Menu as MenuIcon, SearchNormal } from 'iconsax-react';
import { useAuth } from '../../app/AuthProvider';
import { BrandLogo } from '../../components/ui';
import { BOTTOM_TABS } from './navConfig';
import { NotificationBell } from './NotificationBell';
import { SearchOverlay } from './SearchOverlay';

/** Slim top bar shown below the desktop breakpoint. */
export function CompactTopBar({ onOpenMenu }: { onOpenMenu: () => void }) {
  const { user } = useAuth();
  const [searchOpen, setSearchOpen] = useState(false);

  return (
    <>
      <header className="print-hide sticky top-0 z-40 flex h-14 shrink-0 items-center gap-2 border-b border-border bg-surface/95 px-3 backdrop-blur desktop:hidden">
        <BrandLogo to={user ? '/home' : '/'} size="sm" showWordmark={false} ariaLabel="EventHub home" />
        <button
          type="button"
          onClick={() => setSearchOpen(true)}
          className="ml-1 flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full border border-border bg-surface px-4 text-left text-caption text-textmuted transition-colors duration-200 hover:border-primary/40 hover:bg-primary-6/30"
        >
          <SearchNormal size={16} className="shrink-0" />
          <span className="min-w-0 truncate">Search events</span>
        </button>
        {user && <NotificationBell />}
        <button
          type="button"
          aria-label="Open menu"
          onClick={onOpenMenu}
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-textprimary transition-colors duration-200 hover:bg-primary-6"
        >
          <MenuIcon size={22} />
        </button>
      </header>
      <SearchOverlay open={searchOpen} onClose={() => setSearchOpen(false)} />
    </>
  );
}

/** Bottom tab bar â€” exactly four anchors plus the Menu button. */
export function BottomTabs({ onOpenMenu }: { onOpenMenu: () => void }) {
  return (
    <nav
      className="print-hide fixed inset-x-0 bottom-0 z-40 flex h-[68px] items-stretch border-t border-border bg-surface/95 pb-[env(safe-area-inset-bottom)] backdrop-blur tablet:hidden"
      aria-label="Primary"
    >
      {BOTTOM_TABS.map(({ to, label, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === '/home'}
          className={({ isActive }) =>
            `flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold transition-colors duration-200 ${
              isActive ? 'text-primary' : 'text-textmuted'
            }`
          }
        >
          {({ isActive }) => (
            <>
              <Icon size={22} variant={isActive ? 'Bold' : 'Linear'} />
              <span className="truncate">{label}</span>
            </>
          )}
        </NavLink>
      ))}
      <button
        type="button"
        onClick={onOpenMenu}
        className="flex min-w-0 flex-1 flex-col items-center justify-center gap-1 text-[11px] font-semibold text-textmuted transition-colors duration-200 hover:text-textprimary"
      >
        <MenuIcon size={22} />
        <span className="truncate">Menu</span>
      </button>
    </nav>
  );
}

