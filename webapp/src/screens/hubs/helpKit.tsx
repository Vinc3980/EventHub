/**
 * Editorial primitives shared by the help index, category pages and article
 * pages. Flat by design: tints, 1px dividers, violet accents — no bordered
 * cards or shadows (the only glow is the icon badge).
 *
 * Motion is deliberately small and shared: every component reads
 * `useReducedMotion()` and falls back to a static render.
 */
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import {
  ArrowLeft2,
  ArrowRight2,
  Dislike,
  DocumentText,
  Information,
  Lamp,
  Like1,
  ShieldTick,
  TickCircle,
  type Icon,
} from 'iconsax-react';
import type { HelpArticle } from './helpArticles';
import {
  arrowBackNudge,
  buttonMotion,
  chevronNudge,
  enter,
  fadeUp,
  inView,
  rowMotion,
  stagger,
} from './motion';

// ---------------------------------------------------------------------------
// Breadcrumb + labels
// ---------------------------------------------------------------------------

export interface HelpCrumb {
  label: string;
  to?: string;
}

export function HelpBreadcrumb({ trail }: { trail: HelpCrumb[] }) {
  return (
    <nav aria-label="Breadcrumb" className="mb-5">
      <ol className="flex flex-wrap items-center gap-1.5 text-[13px] text-textmuted">
        {trail.map((crumb, index) => (
          <li key={`${crumb.label}-${index}`} className="flex items-center gap-1.5">
            {index > 0 && <ArrowRight2 size={12} className="text-neutral" aria-hidden="true" />}
            {crumb.to ? (
              <Link
                to={crumb.to}
                className="inline-block rounded-sm py-1 no-underline transition-colors duration-200 hover:text-primary hover:underline"
              >
                {crumb.label}
              </Link>
            ) : (
              <span aria-current="page" className="py-1 text-textprimary">
                {crumb.label}
              </span>
            )}
          </li>
        ))}
      </ol>
    </nav>
  );
}

/** Small uppercase eyebrow that labels an editorial section. */
export function HelpSectionLabel({ children }: { children: ReactNode }) {
  return (
    <h2 className="text-[12px] font-bold uppercase tracking-[0.08em] text-textmuted">{children}</h2>
  );
}

// ---------------------------------------------------------------------------
// Hero band (article + category pages)
// ---------------------------------------------------------------------------

const BADGE_SHADOW = '0 8px 24px -8px rgba(109, 40, 217, 0.45)';

export function HelpHero({
  trail,
  icon: Icon,
  eyebrow,
  eyebrowHref,
  title,
  lede,
  backTo,
  backLabel = 'All help articles',
}: {
  trail: HelpCrumb[];
  icon: Icon;
  eyebrow?: string;
  eyebrowHref?: string;
  title: string;
  lede: string;
  backTo?: string;
  backLabel?: string;
}) {
  const reduced = useReducedMotion();

  return (
    <motion.header
      className="relative -mx-4 overflow-hidden border-b border-helpdivider pb-10 pt-6 tablet:-mx-6 tablet:pb-12 tablet:pt-8 wide:-mx-8"
      style={{
        backgroundImage: 'linear-gradient(180deg, var(--eh-help-hero) 0%, var(--eh-background) 100%)',
      }}
      {...enter(reduced, stagger)}
    >
      {/* faint dotted grid + soft violet bloom */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 opacity-[0.06]"
        style={{
          backgroundImage: 'radial-gradient(var(--eh-primary) 1px, transparent 1px)',
          backgroundSize: '22px 22px',
        }}
      />
      <div
        aria-hidden="true"
        className="pointer-events-none absolute -right-24 -top-32 h-[420px] w-[420px] rounded-full bg-primary/10 blur-3xl"
      />

      <div className="relative mx-auto w-full max-w-[1112px] px-4 tablet:max-w-[1128px] tablet:px-6 wide:max-w-[1144px] wide:px-8">
        <div className="mx-auto w-full max-w-[1080px]">
          <motion.div variants={fadeUp}>
            <HelpBreadcrumb trail={trail} />
          </motion.div>

          {backTo && (
            <motion.div variants={fadeUp} className="mb-5">
              <motion.div
                className="inline-flex"
                initial="rest"
                animate="rest"
                whileHover={reduced ? undefined : 'hover'}
              >
                <Link
                  to={backTo}
                  className="inline-flex min-h-[44px] items-center gap-1.5 text-[13px] font-semibold text-textmuted no-underline transition-colors duration-200 hover:text-primary"
                >
                  <motion.span
                    className="inline-flex"
                    variants={reduced ? undefined : arrowBackNudge}
                  >
                    <ArrowLeft2 size={14} aria-hidden="true" />
                  </motion.span>
                  {backLabel}
                </Link>
              </motion.div>
            </motion.div>
          )}

          <motion.div variants={fadeUp}>
            <span
              className="mb-5 flex h-14 w-14 items-center justify-center rounded-2xl text-white"
              style={{ backgroundImage: 'var(--eh-help-badge-gradient)', boxShadow: BADGE_SHADOW }}
              aria-hidden="true"
            >
              <Icon size={26} variant="Bold" />
            </span>

            <div className="max-w-[720px]">
              {eyebrow &&
                (eyebrowHref ? (
                  <Link
                    to={eyebrowHref}
                    className="text-[12px] font-bold uppercase tracking-[0.08em] text-primary no-underline hover:underline"
                  >
                    {eyebrow}
                  </Link>
                ) : (
                  <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-primary">
                    {eyebrow}
                  </p>
                ))}
              <h1 className="mt-2 text-[32px] font-extrabold leading-[1.1] tracking-[-0.03em] text-textprimary tablet:text-[40px]">
                {title}
              </h1>
            </div>
          </motion.div>

          <motion.p
            variants={fadeUp}
            className="mt-4 max-w-[620px] text-[16px] leading-relaxed text-textmuted tablet:text-[18px]"
          >
            {lede}
          </motion.p>

          <motion.span
            aria-hidden="true"
            className="mt-6 block h-1 rounded-full"
            style={{ backgroundImage: 'var(--eh-help-badge-gradient)' }}
            initial={reduced ? false : { width: 0 }}
            animate={{ width: 48 }}
            transition={{ duration: 0.5, delay: 0.35, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>
      </div>
    </motion.header>
  );
}

// ---------------------------------------------------------------------------
// Callout
// ---------------------------------------------------------------------------

export type CalloutTone = 'info' | 'tip' | 'safety';

const CALLOUT_ICON: Record<CalloutTone, Icon> = {
  info: Information,
  tip: Lamp,
  safety: ShieldTick,
};

/** A slim violet note: left border, tinted fill, small icon. Never a card. */
export function Callout({ tone = 'info', children }: { tone?: CalloutTone; children: ReactNode }) {
  const Icon = CALLOUT_ICON[tone];
  return (
    <aside className="my-6 flex gap-3 rounded-r-md border-l-[3px] border-primary bg-helptint px-5 py-4">
      <Icon size={18} className="mt-0.5 shrink-0 text-primary" aria-hidden="true" />
      <p className="min-w-0 text-[15px] leading-relaxed text-textprimary">{children}</p>
    </aside>
  );
}

// ---------------------------------------------------------------------------
// Lists
// ---------------------------------------------------------------------------

/** A featured-article line: document icon + title, hairline underneath. */
export function HelpDocLink({ to, label }: { to: string; label: string }) {
  return (
    <Link
      to={to}
      className="group flex min-h-[44px] items-center gap-3 border-b border-helpdivider py-3 no-underline"
    >
      <DocumentText size={18} className="shrink-0 text-brandviolet" aria-hidden="true" />
      <span className="min-w-0 truncate text-[15px] font-semibold text-textprimary transition-colors duration-200 group-hover:text-primary group-hover:underline">
        {label}
      </span>
    </Link>
  );
}

/** A category row: title + summary on the left, chevron on the right. */
export function HelpArticleRow({
  to,
  title,
  summary,
}: {
  to: string;
  title: string;
  summary: string;
}) {
  const reduced = useReducedMotion();

  return (
    <motion.div variants={fadeUp} className="border-b border-helpdivider">
      <motion.div
        initial="rest"
        animate="rest"
        whileHover={reduced ? undefined : 'hover'}
        {...rowMotion(reduced)}
      >
        <Link
          to={to}
          className="group flex min-h-[44px] items-start gap-4 rounded-sm px-2 py-5 no-underline transition-colors duration-200 hover:bg-helptint"
        >
          <span className="min-w-0 flex-1">
            <span className="block text-[17px] font-semibold leading-snug text-textprimary no-underline transition-colors duration-200 group-hover:text-primary">
              {title}
            </span>
            <span className="mt-1 block text-[14px] leading-relaxed text-textmuted">{summary}</span>
          </span>
          <motion.span
            className="mt-1 shrink-0 text-neutral transition-colors duration-200 group-hover:text-primary"
            variants={reduced ? undefined : chevronNudge}
          >
            <ArrowRight2 size={18} aria-hidden="true" />
          </motion.span>
        </Link>
      </motion.div>
    </motion.div>
  );
}

/** Related articles: violet icon chip, near-black title, sliding chevron. */
export function RelatedList({ articles }: { articles: HelpArticle[] }) {
  const reduced = useReducedMotion();
  if (articles.length === 0) return null;

  return (
    <section className="mt-14">
      <HelpSectionLabel>Related articles</HelpSectionLabel>
      <motion.div className="mt-3 border-t border-helpdivider" {...enter(reduced, stagger)}>
        {articles.map((article) => {
          const Icon = article.icon;
          return (
            <motion.div key={article.slug} variants={fadeUp} className="border-b border-helpdivider">
              <motion.div
                initial="rest"
                animate="rest"
                whileHover={reduced ? undefined : 'hover'}
                {...rowMotion(reduced)}
              >
                <Link
                  to={`/help/${article.slug}`}
                  className="group flex min-h-[56px] items-center gap-3 rounded-sm px-2 py-3 no-underline transition-colors duration-200 hover:bg-helptint hover:no-underline"
                >
                  <span
                    className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary-6 text-primary"
                    aria-hidden="true"
                  >
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0 flex-1 text-[15px] font-semibold text-textprimary no-underline transition-colors duration-200 group-hover:text-primary">
                    {article.title}
                  </span>
                  <motion.span
                    className="shrink-0 text-neutral transition-colors duration-200 group-hover:text-primary"
                    variants={reduced ? undefined : chevronNudge}
                  >
                    <ArrowRight2 size={16} aria-hidden="true" />
                  </motion.span>
                </Link>
              </motion.div>
            </motion.div>
          );
        })}
      </motion.div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Feedback + closing CTA
// ---------------------------------------------------------------------------

export function FeedbackBlock() {
  const reduced = useReducedMotion();
  const [helpful, setHelpful] = useState<boolean | null>(null);

  return (
    <section className="mt-12 border-t border-helpdivider pt-8">
      <p className="text-[16px] font-semibold text-textprimary">Was this article helpful?</p>

      {helpful === null ? (
        <div className="mt-3 flex flex-wrap gap-3">
          <motion.button
            type="button"
            onClick={() => setHelpful(true)}
            className="inline-flex h-11 items-center gap-2 rounded-md border border-border bg-surface px-5 text-[14px] font-semibold text-textprimary transition-colors duration-200 hover:border-primary hover:bg-helptint hover:text-primary"
            {...buttonMotion(reduced)}
          >
            <Like1 size={16} aria-hidden="true" />
            Yes
          </motion.button>
          <motion.button
            type="button"
            onClick={() => setHelpful(false)}
            className="inline-flex h-11 items-center gap-2 rounded-md border border-border bg-surface px-5 text-[14px] font-semibold text-textprimary transition-colors duration-200 hover:border-primary hover:bg-helptint hover:text-primary"
            {...buttonMotion(reduced)}
          >
            <Dislike size={16} aria-hidden="true" />
            No
          </motion.button>
        </div>
      ) : (
        <motion.div
          role="status"
          className="mt-4 flex items-center gap-2 text-[14px] font-semibold text-primary"
          initial={reduced ? false : { opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
        >
          <motion.span
            className="flex h-6 w-6 items-center justify-center rounded-full bg-primary-10 text-primary"
            initial={reduced ? false : { scale: 0.5, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 320, damping: 22 }}
          >
            <TickCircle size={16} aria-hidden="true" />
          </motion.span>
          <span>Thanks for the feedback.</span>
        </motion.div>
      )}
    </section>
  );
}

/** Closing strip: tinted band with a single violet action. */
export function HelpCta() {
  const reduced = useReducedMotion();

  return (
    <motion.section
      className="mt-10 flex flex-col items-start justify-between gap-4 rounded-lg bg-helptint px-6 py-5 tablet:flex-row tablet:items-center"
      {...inView(reduced)}
    >
      <div className="min-w-0">
        <p className="text-[16px] font-bold text-textprimary">Still need help?</p>
        <p className="mt-1 text-[14px] leading-relaxed text-textmuted">
          Send us the details and we will get back to you.
        </p>
      </div>
      <motion.div className="shrink-0" {...buttonMotion(reduced)}>
        <Link
          to="/help/contact-support"
          className="inline-flex h-11 items-center rounded-md bg-primary px-5 text-[14px] font-bold text-white no-underline transition-colors duration-200 hover:bg-primarystrong"
        >
          Contact support
        </Link>
      </motion.div>
    </motion.section>
  );
}
