/**
 * Application shell. A horizontal top nav carries desktop navigation, a compact
 * bar + drawer + bottom tabs carry phone/tablet, and a footer closes every
 * default-layout page.
 *
 * Three layouts, selected from route metadata:
 *  - `default` — top nav + PageHeader + footer + bottom tabs;
 *  - `focused` — checkout-style: slim back header only (no footer, no tabs);
 *  - `bare`    — full-height tool (chat thread, QR scanner): slim back header.
 */
import { Suspense, useCallback, useState } from 'react';
import { Link, Outlet, useLocation } from 'react-router-dom';
import { ArrowLeft } from 'iconsax-react';
import { useAuth } from '../app/AuthProvider';
import { BrandMark, LoadingBlock, OfflineBanner, PageBackdrop } from '../components/ui';
import { EventPickerSheet } from '../components/EventPickerSheet';
import { EventToolProvider } from '../components/EventToolContext';
import { useOnline } from '../hooks/useBreakpoint';
import { usePresenceHeartbeat } from '../hooks/useChatPresence';
import { backdropFor, fullBleedFor, layoutFor, routeMeta } from '../routes/routeMeta';
import { Footer } from './Footer';
import { PageHeader } from './PageHeader';
import { NavDrawer } from './nav/NavDrawer';
import { BottomTabs, CompactTopBar } from './nav/MobileChrome';
import { TopNav } from './nav/TopNav';

const FALLBACK = (
  <div className="min-h-[40vh]" aria-busy="true" aria-label="Loading">
    <LoadingBlock label="Loading..." />
  </div>
);

export function AppShell() {
  const { uid } = useAuth();
  const online = useOnline();
  const location = useLocation();
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [toolTemplate, setToolTemplate] = useState<string | null>(null);
  const layout = layoutFor(location.pathname);
  const backdrop = backdropFor(location.pathname);
  const meta = routeMeta(location.pathname);
  const fullBleed = fullBleedFor(location.pathname);
  usePresenceHeartbeat(uid);

  // Event-scoped nav entries hand over a `/organizer/events/:id/<tool>`
  // template — the picker sheet asks which event, then navigates.
  const onEventTool = useCallback((template: string) => {
    setToolTemplate(template);
  }, []);

  // ---- full-bleed workspace (chat): fills the viewport edge-to-edge ------
  if (layout !== 'default' && fullBleed) {
    return (
      <div
        className="flex h-[100dvh] flex-col overflow-hidden bg-background"
        data-backdrop={backdrop}
      >
        {!online && <OfflineBanner />}
        <main className="min-h-0 min-w-0 flex-1 overflow-hidden">
          <div key={location.key} className="motion-page-enter h-full min-h-0">
            <Suspense fallback={FALLBACK}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    );
  }

  // ---- focused / bare: slim back header, no footer, no bottom tabs -------
  if (layout !== 'default') {
    return (
      <div
        className={`flex min-h-screen flex-col bg-background ${layout === 'bare' ? 'h-screen' : ''}`}
        data-backdrop={backdrop}
      >
        <header className="print-hide sticky top-0 z-40 flex h-14 shrink-0 items-center gap-3 border-b border-border bg-surface/95 px-4 backdrop-blur">
          <button
            type="button"
            aria-label="Go back"
            onClick={() => window.history.back()}
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-textprimary transition-colors duration-200 hover:bg-primary-6"
          >
            <ArrowLeft size={22} />
          </button>
          <Link to={uid ? '/home' : '/'} className="flex min-w-0 items-center gap-2.5">
            <BrandMark size={30} />
            <span className="min-w-0 truncate text-subtitle font-extrabold tracking-tight text-textprimary">
              {meta.title}
            </span>
          </Link>
        </header>
        {!online && <OfflineBanner />}
        <main className={`min-w-0 flex-1 px-4 pb-8 pt-4 ${layout === 'bare' ? 'overflow-hidden' : ''}`}>
          <div key={location.key} className="motion-page-enter mx-auto w-full max-w-[960px] min-w-0">
            <Suspense fallback={FALLBACK}>
              <Outlet />
            </Suspense>
          </div>
        </main>
      </div>
    );
  }

  // ---- default: top nav + page header + footer + bottom tabs -------------
  return (
    <EventToolProvider value={{ openEventTool: onEventTool }}>
      <div className="relative flex min-h-screen flex-col bg-background" data-backdrop={backdrop}>
        <a
          href="#main-content"
          className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-[9999] focus:rounded-base focus:bg-primary focus:px-4 focus:py-2 focus:font-bold focus:text-white focus:shadow-popover"
        >
          Skip to content
        </a>
        <PageBackdrop variant="app" mode={backdrop} />
        <TopNav onEventTool={onEventTool} />
        <CompactTopBar onOpenMenu={() => setDrawerOpen(true)} />
        {!online && <OfflineBanner />}

        <main id="main-content" className="app-main page-container min-w-0 flex-1 pb-24 pt-6 tablet:pb-12">
          <div key={location.key} className="motion-page-enter">
            <PageHeader />
            <Suspense fallback={FALLBACK}>
              <Outlet />
            </Suspense>
          </div>
        </main>

        <Footer uid={uid} />
        <BottomTabs onOpenMenu={() => setDrawerOpen(true)} />
        <NavDrawer
          open={drawerOpen}
          onClose={() => setDrawerOpen(false)}
          onEventTool={onEventTool}
        />
        <EventPickerSheet template={toolTemplate} onClose={() => setToolTemplate(null)} />
      </div>
    </EventToolProvider>
  );
}
