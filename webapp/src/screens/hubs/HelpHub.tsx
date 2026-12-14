/**
 * Help centre index (`/help`).
 *
 * Editorial layout: a centred hero with a live-filtering search, a violet
 * tinted support banner, a three-column featured list and four borderless
 * category tiles. No card grid, no shadows — text, tints and 1px dividers.
 */
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { CloseCircle, Lock1, SearchNormal, Ticket } from 'iconsax-react';
import {
  HELP_ARTICLES,
  HELP_CATEGORIES,
  HELP_FEATURED_SLUGS,
  HELP_GROUP_TITLES,
  helpArticleFor,
} from './helpArticles';
import { HelpCta, HelpDocLink, HelpSectionLabel } from './helpKit';
import {
  HELP_EASE,
  buttonMotion,
  enter,
  fadeIn,
  fadeUp,
  quickStagger,
  stagger,
} from './motion';

const PRIMARY_LINK =
  'inline-flex h-11 items-center justify-center rounded-md bg-primary px-5 text-[14px] font-bold text-white no-underline transition-colors duration-200 hover:bg-primarystrong';
const OUTLINE_LINK =
  'inline-flex h-11 items-center justify-center rounded-md border border-primary bg-transparent px-5 text-[14px] font-bold text-primary no-underline transition-colors duration-200 hover:bg-primary-6';

function HelpSearch() {
  const navigate = useNavigate();
  const reduced = useReducedMotion();
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);

  const results = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return HELP_ARTICLES.filter(
      (article) =>
        article.title.toLowerCase().includes(q) || article.summary.toLowerCase().includes(q),
    ).slice(0, 6);
  }, [query]);

  const showList = open && query.trim().length > 0;

  useEffect(() => {
    function onPointerDown(event: MouseEvent) {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, []);

  useEffect(() => {
    setActive(0);
  }, [query]);

  function go(slug: string) {
    setOpen(false);
    setQuery('');
    navigate(`/help/${slug}`);
  }

  function onKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.key === 'Escape') {
      setOpen(false);
      return;
    }
    if (!showList) return;
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (results.length > 0) setActive((index) => Math.min(index + 1, results.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      if (results.length > 0) setActive((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter') {
      const match = results[active];
      if (match) {
        event.preventDefault();
        go(match.slug);
      }
    }
  }

  const activeId = showList && results[active] ? `help-result-${results[active].slug}` : undefined;

  return (
    <div ref={rootRef} className="relative">
      <SearchNormal
        size={20}
        className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 text-textmuted"
        aria-hidden="true"
      />
      <input
        ref={inputRef}
        type="search"
        role="combobox"
        aria-label="Search help articles"
        aria-expanded={showList}
        aria-controls={showList ? 'help-search-results' : undefined}
        aria-autocomplete="list"
        aria-activedescendant={activeId}
        autoComplete="off"
        placeholder="Search help articles"
        value={query}
        onChange={(event) => {
          setQuery(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onKeyDown={onKeyDown}
        className="h-14 w-full rounded-pill border border-border bg-surface pl-14 pr-14 text-[16px] text-textprimary placeholder:text-neutral transition-colors duration-200 focus:border-primary focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
      />
      {query && (
        <button
          type="button"
          aria-label="Clear search"
          onClick={() => {
            setQuery('');
            inputRef.current?.focus();
          }}
          className="absolute right-1.5 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full text-textmuted transition-colors duration-200 hover:text-textprimary"
        >
          <CloseCircle size={18} />
        </button>
      )}

      <AnimatePresence>
        {showList && (
          <motion.div
            key="help-results"
            initial={reduced ? false : { opacity: 0, scale: 0.98, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={
              reduced
                ? { opacity: 0, transition: { duration: 0 } }
                : { opacity: 0, scale: 0.98, y: -4 }
            }
            transition={{ duration: 0.16, ease: HELP_EASE }}
            className="absolute inset-x-0 top-full z-30 mt-2 origin-top overflow-hidden rounded-md border border-border bg-surface text-left shadow-popover"
          >
            {results.length > 0 ? (
              <motion.ul
                id="help-search-results"
                role="listbox"
                aria-label="Help articles"
                className="max-h-[320px] overflow-y-auto py-1"
                variants={quickStagger}
                initial={reduced ? false : 'hidden'}
                animate="show"
              >
                {results.map((article, index) => (
                  <motion.li
                    key={article.slug}
                    id={`help-result-${article.slug}`}
                    role="option"
                    aria-selected={index === active}
                    variants={fadeIn}
                    onMouseEnter={() => setActive(index)}
                    onMouseDown={(event) => event.preventDefault()}
                    onClick={() => go(article.slug)}
                    className={`cursor-pointer px-4 py-2.5 ${
                      index === active ? 'bg-primary-6' : ''
                    }`}
                  >
                    <span className="block text-[14px] font-semibold text-textprimary">
                      {article.title}
                    </span>
                    <span className="block truncate text-[12px] text-textmuted">
                      {HELP_GROUP_TITLES[article.group]} · {article.summary}
                    </span>
                  </motion.li>
                ))}
              </motion.ul>
            ) : (
              <p
                id="help-search-results"
                role="status"
                className="px-4 py-4 text-[14px] leading-relaxed text-textmuted"
              >
                No articles match “{query.trim()}”. Try “tickets”, “refunds” or{' '}
                <Link
                  to="/help/contact-support"
                  className="font-semibold text-primary hover:underline"
                  onClick={() => setOpen(false)}
                >
                  contact support
                </Link>
                .
              </p>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function HelpHub() {
  const reduced = useReducedMotion();

  const featured = HELP_FEATURED_SLUGS.flatMap((slug) => {
    const article = helpArticleFor(slug);
    return article ? [article] : [];
  });

  return (
    <div className="mx-auto w-full max-w-[1080px] pb-4">
      {/* Hero + search */}
      <motion.section className="px-1 text-center tablet:px-0 tablet:pt-4" {...enter(reduced, stagger)}>
        <motion.h1
          variants={fadeUp}
          className="text-[36px] font-extrabold leading-[1.08] tracking-[-0.03em] text-textprimary tablet:text-[46px]"
        >
          How can we help?
        </motion.h1>
        <motion.p
          variants={fadeUp}
          className="mx-auto mt-3 max-w-[560px] text-[16px] leading-relaxed text-textmuted tablet:mt-4 tablet:text-[17px]"
        >
          Find answers about tickets, payments, hosting and staying safe on EventHub.
        </motion.p>
        <motion.div variants={fadeUp} className="mx-auto mt-7 max-w-[640px] tablet:mt-8">
          <HelpSearch />
        </motion.div>
      </motion.section>

      {/* Support banner */}
      <motion.section
        className="mt-10 tablet:mt-12"
        aria-label="Support shortcuts"
        {...enter(reduced)}
      >
        <div className="grid grid-cols-1 divide-y divide-helpdivider overflow-hidden rounded-md bg-helptint tablet:grid-cols-2 tablet:divide-x tablet:divide-y-0">
          <div className="flex flex-col items-start gap-4 px-6 py-6 tablet:px-8 tablet:py-7 wide:flex-row wide:items-center wide:justify-between">
            <div className="flex items-start gap-3">
              <Ticket size={22} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <p className="text-[16px] font-bold leading-snug text-textprimary">
                  Bought a ticket or registered for an event?
                </p>
                <p className="mt-1 text-[14px] leading-relaxed text-textmuted">
                  Manage your bookings, tickets and refunds.
                </p>
              </div>
            </div>
            <motion.div className="shrink-0" {...buttonMotion(reduced)}>
              <Link to="/tickets" className={PRIMARY_LINK}>
                Find my tickets
              </Link>
            </motion.div>
          </div>

          <div className="flex flex-col items-start gap-4 px-6 py-6 tablet:px-8 tablet:py-7 wide:flex-row wide:items-center wide:justify-between">
            <div className="flex items-start gap-3">
              <Lock1 size={22} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
              <div>
                <p className="text-[16px] font-bold leading-snug text-textprimary">
                  Sign in for personalized help
                </p>
                <p className="mt-1 text-[14px] leading-relaxed text-textmuted">
                  See your bookings and get help with your account.
                </p>
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-4">
              <motion.div {...buttonMotion(reduced)}>
                <Link to="/login" className={OUTLINE_LINK}>
                  Sign in
                </Link>
              </motion.div>
              <Link
                to="/help/account-security"
                className="text-[13px] font-semibold text-primary underline decoration-primary/40 underline-offset-2 transition-colors duration-200 hover:decoration-primary"
              >
                Can’t log in?
              </Link>
            </div>
          </div>
        </div>
      </motion.section>

      {/* Featured articles */}
      <section className="mt-14">
        <HelpSectionLabel>Featured articles</HelpSectionLabel>
        <motion.div
          className="mt-3 grid grid-cols-1 gap-x-10 tablet:grid-cols-2 desktop:grid-cols-3"
          {...enter(reduced, stagger)}
        >
          {featured.map((article) => (
            <motion.div key={article.slug} variants={fadeUp}>
              <HelpDocLink to={`/help/${article.slug}`} label={article.title} />
            </motion.div>
          ))}
        </motion.div>
      </section>

      {/* Browse by category */}
      <section className="mt-14">
        <HelpSectionLabel>Browse by category</HelpSectionLabel>
        <motion.div
          className="mt-3 grid grid-cols-2 gap-4 desktop:grid-cols-4"
          {...enter(reduced, stagger)}
        >
          {HELP_CATEGORIES.map((category) => {
            const Icon = category.icon;
            return (
              <motion.div
                key={category.group}
                variants={fadeUp}
                className="h-full"
                whileHover={reduced ? undefined : { y: -3 }}
                whileTap={reduced ? undefined : { scale: 0.98 }}
              >
                <Link
                  to={`/help/category/${category.group}`}
                  className="group flex h-full min-h-[168px] flex-col rounded-md bg-helpsurface p-5 no-underline transition-[background-color,box-shadow] duration-200 hover:bg-helptinthover hover:shadow-[0_12px_30px_-18px_rgba(109,40,217,0.55)]"
                >
                  <Icon size={28} className="text-primary" aria-hidden="true" />
                  <h3 className="mt-4 text-[15px] font-bold leading-snug text-textprimary transition-colors duration-200 group-hover:text-primary">
                    {category.label}
                  </h3>
                  <p className="mt-1.5 text-[13px] leading-relaxed text-textmuted">
                    {category.description}
                  </p>
                </Link>
              </motion.div>
            );
          })}
        </motion.div>

        <div className="mt-5 flex flex-wrap items-center gap-x-2.5 gap-y-1 text-[13px] text-textmuted">
          <span className="text-[11px] font-bold uppercase tracking-[0.08em]">Legal</span>
          <span aria-hidden="true">·</span>
          <Link
            to="/help/terms"
            className="font-medium text-textprimary transition-colors duration-200 hover:text-primary hover:underline"
          >
            Terms of service
          </Link>
          <span aria-hidden="true">·</span>
          <Link
            to="/help/privacy"
            className="font-medium text-textprimary transition-colors duration-200 hover:text-primary hover:underline"
          >
            Privacy policy
          </Link>
        </div>
      </section>

      {/* Contact */}
      <div className="mt-16">
        <HelpCta />
      </div>
    </div>
  );
}
