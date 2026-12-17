/**
 * Desktop top navigation (>=1024px). Sticky, white surface, violet brand identity.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import {
  Add,
  ArrowDown2,
  Bookmark,
  Calendar1,
  Heart,
  Logout,
  Message,
  MessageQuestion,
  SearchNormal,
  Setting2,
  ShieldTick,
  Star,
  Ticket,
} from 'iconsax-react';
import { effectiveRole, useAuth } from '../../app/AuthProvider';
import { Avatar, BrandLogo } from '../../components/ui';
import { useChats, useChatMeta } from '../../components/SocialData';
import { navGroupFor } from '../../routes/routeMeta';
import { NavMenu } from './NavMenu';
import { NavSearch } from './NavSearch';
import { NotificationBell } from './NotificationBell';
import { ListDropdown } from './ListDropdown';
import { SearchOverlay } from './SearchOverlay';
import { useHoverIntent } from './useHoverIntent';
import { HELP_MENU_ITEMS, NAV_MENUS, LOGGED_OUT_MENUS } from './navConfig';

const CREATE_EVENT_OPTIONS = [
  { id: 'wedding', label: 'Create Wedding Event', icon: Heart, description: 'Ceremonies and receptions' },
  { id: 'funeral', label: 'Create Funeral Event', icon: Calendar1, description: 'Memorials and gatherings' },
  { id: 'corporate', label: 'Create Corporate Event', icon: Ticket, description: 'Conferences and company events' },
  { id: 'social', label: 'Create Social Event', icon: Star, description: 'Parties, concerts and meetups' },
] as const;

function CreateEventDropdown() {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();
  const location = useLocation();

  useEffect(() => { setOpen(false); }, [location.pathname, location.search]);

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: MouseEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={rootRef} className="relative shrink-0">
      <button
        type="button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-label="Create event"
        onClick={() => setOpen((v) => !v)}
        className="inline-flex h-10 items-center gap-2 rounded-md bg-primary px-4 text-button font-bold text-white transition-colors duration-200 hover:bg-primarystrong"
      >
        <Add size={18} variant="Bold" className="shrink-0" />
        <span className="hidden whitespace-nowrap xl:inline">Create event</span>
        <ArrowDown2 size={14} className={`shrink-0 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Create event type"
          className="absolute left-0 top-full z-50 mt-2 w-[280px] overflow-hidden rounded-base border border-border bg-surface p-2 shadow-popover animate-panelin motion-reduce:animate-none"
        >
          <p className="px-3 pb-2 pt-1 text-[11px] font-bold uppercase tracking-[0.08em] text-textmuted">
            Choose event type
          </p>
          {CREATE_EVENT_OPTIONS.map((opt) => {
            const Icon = opt.icon;
            return (
              <button
                key={opt.id}
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  navigate(`/organizer/events/new?category=${opt.id}`);
                }}
                className="flex w-full items-center gap-3 rounded-md px-3 py-2.5 text-left transition-colors duration-150 hover:bg-primary-6"
              >
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-md bg-primary-8 text-primary">
                  <Icon size={18} />
                </span>
                <span className="min-w-0">
                  <span className="block text-body font-semibold text-textprimary">{opt.label}</span>
                  <span className="block truncate text-caption text-textmuted">{opt.description}</span>
                </span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

export interface TopNavProps {
  /** Event-scoped nav entries hand their template here (opens the event picker). */
  onEventTool?: (template: string) => void;
}

export function TopNav({ onEventTool }: TopNavProps) {
  const { user, uid, signOut } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const activeGroup = navGroupFor(location.pathname);
  const role = effectiveRole(user);
  const [searchOverlayOpen, setSearchOverlayOpen] = useState(false);

  const hoverIntent = useHoverIntent();
  const {
    openMenu,
    isPinned,
    onPointerEnterItem,
    onPointerLeaveItem,
    onPointerLeaveNav,
    onPointerEnterPanel,
    onTriggerClick,
    onOpenChange,
    closeAll,
  } = hoverIntent;

  // Close any open submenu on navigation.
  useEffect(() => closeAll(), [location.pathname, location.search, closeAll]);

  const { data: chats } = useChats(uid);
  const chatMeta = useChatMeta(chats, uid);
  const hasUnreadChats = (chats ?? []).some((chat) => chatMeta[chat.id]?.unread);

  const menus = useMemo(() => (user ? NAV_MENUS : LOGGED_OUT_MENUS), [user]);

  const joinedLabel = useMemo(() => {
    const createdAt = user?.createdAt;
    if (!createdAt || Number.isNaN(createdAt.getTime())) return '';
    return `Joined ${createdAt.toLocaleDateString('en-GB', { month: 'short', year: 'numeric' })}`;
  }, [user]);

  const openEventTool = (template: string) => {
    if (onEventTool) onEventTool(template);
    else navigate('/organizer/events');
  };

  return (
    <header className="print-hide sticky top-0 z-40 hidden h-[72px] shrink-0 border-b border-border bg-surface/95 backdrop-blur desktop:block">
      <div className="page-container flex h-full items-center gap-5">
        {/* Left: Brand + primary action */}
        <div className="flex shrink-0 items-center gap-4">
          <BrandLogo to={user ? '/home' : '/'} size="md" />
          {user && <CreateEventDropdown />}
        </div>

        {/* Center: Primary Navigation */}
        <nav
          className="flex min-w-0 flex-1 items-center justify-center gap-1"
          aria-label="Primary"
          onPointerLeave={(e) => {
            if (e.pointerType !== 'touch') {
              onPointerLeaveNav(e.pointerType);
            }
          }}
        >
          {menus.map((menu) =>
            menu.adminOnly && role !== 'admin' ? null : (
              <NavMenu
                key={menu.id}
                menu={menu}
                active={activeGroup === menu.id}
                uid={uid}
                open={openMenu === menu.id}
                isPinned={isPinned(menu.id)}
                onOpenChange={(next) => onOpenChange(menu.id, next)}
                onTriggerClick={onTriggerClick}
                onPointerEnterItem={onPointerEnterItem}
                onPointerLeaveItem={onPointerLeaveItem}
                onPointerEnterPanel={onPointerEnterPanel}
                onEventTool={openEventTool}
              />
            ),
          )}

          <ListDropdown
            id="help"
            label="Help"
            icon={<MessageQuestion size={18} />}
            items={HELP_MENU_ITEMS}
            widthClass="w-[340px]"
            hoverable={true}
            open={openMenu === 'help'}
            onOpenChange={(next) => onOpenChange('help', next)}
            onTriggerClick={onTriggerClick}
            onPointerEnterItem={onPointerEnterItem}
            onPointerLeaveItem={onPointerLeaveItem}
            onPointerEnterPanel={onPointerEnterPanel}
          />
        </nav>

        {/* Right cluster */}
        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            aria-label="Search events"
            title="Search events"
            onClick={() => setSearchOverlayOpen(true)}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-textprimary transition-colors duration-200 hover:bg-primary-6 wide:hidden"
          >
            <SearchNormal size={20} />
          </button>

          <NavSearch className="hidden items-center wide:flex" />

          {user ? (
            <>
              <Link
                to="/chats"
                aria-label="Chats"
                title="Chats"
                className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-textprimary transition-colors duration-200 hover:bg-primary-6"
              >
                <Message size={22} />
                {hasUnreadChats && (
                  <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-accent" aria-hidden="true" />
                )}
              </Link>

              <NotificationBell />

              <ListDropdown
                id="account"
                label="Account"
                align="right"
                widthClass="w-[280px]"
                hoverable={false}
                triggerClassName="flex h-10 w-10 shrink-0 items-center justify-center rounded-full transition-colors duration-200 hover:bg-primary-6"
                triggerContent={
                  <>
                    <Avatar name={user?.name ?? 'Guest'} url={user?.avatarUrl} size={36} className="transition-all duration-200" />
                    <span className="sr-only">{role === 'admin' ? 'Admin' : joinedLabel}</span>
                  </>
                }
              >
                <div className="border-b border-border px-4 py-3">
                  <p className="min-w-0 truncate text-body font-bold text-textprimary">{user?.name ?? 'Guest'}</p>
                  {role === 'admin' ? (
                    <p className="min-w-0 truncate text-caption text-textmuted">Admin</p>
                  ) : (
                    joinedLabel !== '' && <p className="min-w-0 truncate text-caption text-textmuted">{joinedLabel}</p>
                  )}
                </div>
                <Link to="/profile" className="flex items-center gap-3 px-4 py-2.5 text-body font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6">
                  <Avatar name={user?.name ?? 'Guest'} url={user?.avatarUrl} size={28} />
                  <span className="min-w-0 truncate">Profile</span>
                </Link>
                <Link to="/tickets" className="flex items-center gap-3 px-4 py-2.5 text-body font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6">
                  <Ticket size={20} className="shrink-0 text-textmuted" />
                  <span className="min-w-0 truncate">My tickets</span>
                </Link>
                <Link to="/saved" className="flex items-center gap-3 px-4 py-2.5 text-body font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6">
                  <Bookmark size={20} className="shrink-0 text-textmuted" />
                  <span className="min-w-0 truncate">Saved</span>
                </Link>
                <Link to="/settings" className="flex items-center gap-3 px-4 py-2.5 text-body font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6">
                  <Setting2 size={20} className="shrink-0 text-textmuted" />
                  <span className="min-w-0 truncate">Settings</span>
                </Link>
                {role === 'admin' && (
                  <Link to="/admin" className="flex items-center gap-3 px-4 py-2.5 text-body font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6">
                    <ShieldTick size={20} className="shrink-0 text-textmuted" />
                    <span className="min-w-0 truncate">Admin console</span>
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => { void signOut(); }}
                  className="flex w-full items-center gap-3 border-t border-border px-4 py-2.5 text-left text-body font-semibold text-danger transition-colors duration-200 hover:bg-primary-6"
                >
                  <Logout size={20} className="shrink-0" />
                  <span className="min-w-0 truncate">Sign out</span>
                </button>
              </ListDropdown>
            </>
          ) : (
            <>
              <Link to="/login" className="inline-flex h-10 items-center rounded-md px-4 text-button font-semibold text-textprimary transition-colors duration-200 hover:bg-primary-6 hover:text-primary">
                Log in
              </Link>
              <Link to="/signup" className="inline-flex h-10 items-center rounded-md bg-primary px-4 text-button font-bold text-white transition-colors duration-200 hover:bg-primarystrong">
                Sign up
              </Link>
            </>
          )}
        </div>
      </div>

      <SearchOverlay open={searchOverlayOpen} onClose={() => setSearchOverlayOpen(false)} />
    </header>
  );
}

