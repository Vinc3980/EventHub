/**
 * Single help article (`/help/:slug`).
 *
 * A full-bleed violet hero carries the breadcrumb, back link, category badge,
 * title and lede; below it a 720px reading column runs beside a sticky
 * "On this page" rail. Copy lives in `helpArticles.ts`.
 */
import { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Information } from 'iconsax-react';
import { EmptyState } from '../../components/ui';
import {
  HELP_ARTICLES,
  HELP_GROUP_TITLES,
  headingId,
  helpArticleFor,
} from './helpArticles';
import { Callout, FeedbackBlock, HelpCta, HelpHero, RelatedList } from './helpKit';
import { HELP_EASE, HELP_PAGE_DURATION, inView } from './motion';

export default function HelpArticleScreen() {
  const { slug } = useParams<{ slug: string }>();
  const reduced = useReducedMotion();
  const article = slug ? helpArticleFor(slug) : undefined;

  const sectionIds = useMemo(
    () =>
      article
        ? article.sections.flatMap((section) => (section.heading ? [headingId(section.heading)] : []))
        : [],
    [article],
  );
  const [activeId, setActiveId] = useState(sectionIds[0] ?? '');
  const sectionKey = sectionIds.join('|');

  useEffect(() => {
    if (!sectionKey || typeof IntersectionObserver === 'undefined') return;
    const nodes = sectionKey
      .split('|')
      .map((id) => document.getElementById(id))
      .filter((node): node is HTMLElement => node !== null);
    if (nodes.length === 0) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((entry) => entry.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        const first = visible[0];
        if (first) setActiveId(first.target.id);
      },
      { rootMargin: '-110px 0px -65% 0px', threshold: 0 },
    );
    nodes.forEach((node) => observer.observe(node));
    return () => observer.disconnect();
  }, [sectionKey]);

  if (!article) {
    return (
      <EmptyState
        icon={<Information size={26} />}
        title="Article not found"
        body="That help article does not exist (yet)."
        action={
          <Link
            to="/help"
            className="rounded-base bg-primary px-4 py-2 text-button text-white hover:brightness-95"
          >
            Back to Help
          </Link>
        }
      />
    );
  }

  const groupLabel = HELP_GROUP_TITLES[article.group];
  const toc = article.sections.flatMap((section) =>
    section.heading ? [{ id: headingId(section.heading), heading: section.heading }] : [],
  );
  const related = HELP_ARTICLES.filter(
    (other) => other.group === article.group && other.slug !== article.slug,
  ).slice(0, 4);

  function jumpTo(id: string) {
    setActiveId(id);
    const node = document.getElementById(id);
    if (!node) return;
    node.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    window.history.replaceState(null, '', `#${id}`);
  }

  return (
    <motion.div
      className="-mt-6 w-full"
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: HELP_PAGE_DURATION, ease: HELP_EASE }}
    >
      <HelpHero
        trail={[
          { label: 'Home', to: '/' },
          { label: 'Help', to: '/help' },
          { label: groupLabel, to: `/help/category/${article.group}` },
          { label: article.title },
        ]}
        icon={article.icon}
        eyebrow={groupLabel}
        eyebrowHref={`/help/category/${article.group}`}
        title={article.title}
        lede={article.summary}
        backTo="/help"
      />

      <div className="mx-auto w-full max-w-[1080px] pt-10">
        <div className="grid grid-cols-1 gap-10 desktop:grid-cols-[minmax(0,720px)_200px] desktop:gap-12">
          <article className="min-w-0">
            {article.sections.map((section, index) => (
              <motion.section
                key={index}
                className={index === 0 ? '' : 'mt-10'}
                {...inView(reduced)}
              >
                {section.heading && (
                  <h2
                    id={headingId(section.heading)}
                    className="mb-3 flex scroll-mt-24 items-center gap-3 text-[20px] font-bold tracking-[-0.01em] text-textprimary tablet:text-[22px]"
                  >
                    <span
                      aria-hidden="true"
                      className="h-[18px] w-[3px] shrink-0 rounded-full bg-primary"
                    />
                    {section.heading}
                  </h2>
                )}
                <p className="text-[16px] leading-[1.75] text-textprimary tablet:text-[17px]">
                  {section.body}
                </p>
                {section.bullets && section.bullets.length > 0 && (
                  <ul className="mt-4 space-y-2.5">
                    {section.bullets.map((bullet, bulletIndex) => (
                      <li
                        key={bulletIndex}
                        className="relative pl-6 text-[16px] leading-[1.7] text-textprimary tablet:text-[17px]"
                      >
                        <span
                          aria-hidden="true"
                          className="absolute left-1 top-[0.65em] h-2 w-2 -translate-y-1/2 rounded-full bg-primary ring-4 ring-primary/10"
                        />
                        {bullet}
                      </li>
                    ))}
                  </ul>
                )}
                {section.callout && (
                  <Callout tone={section.callout.tone}>{section.callout.text}</Callout>
                )}
              </motion.section>
            ))}

            <RelatedList articles={related} />
            <FeedbackBlock />
            <HelpCta />
          </article>

          {toc.length > 0 && (
            <aside className="hidden desktop:block" aria-label="On this page">
              <div className="sticky top-[96px]">
                <p className="text-[11px] font-bold uppercase tracking-[0.08em] text-textmuted">
                  On this page
                </p>
                <ul className="mt-3 space-y-1">
                  {toc.map((item) => {
                    const isActive = item.id === activeId;
                    return (
                      <li key={item.id} className="relative">
                        {isActive && (
                          <motion.span
                            layoutId={reduced ? undefined : 'help-toc-active'}
                            className="absolute left-0 top-0 h-full w-[2px] rounded-full bg-primary"
                            transition={{ duration: 0.28, ease: HELP_EASE }}
                          />
                        )}
                        <a
                          href={`#${item.id}`}
                          aria-current={isActive ? 'location' : undefined}
                          onClick={(event) => {
                            event.preventDefault();
                            jumpTo(item.id);
                          }}
                          className={`block py-1.5 pl-4 text-[13px] leading-snug no-underline transition-colors duration-200 ${
                            isActive
                              ? 'font-semibold text-primary'
                              : 'text-textmuted hover:text-primary hover:underline'
                          }`}
                        >
                          {item.heading}
                        </a>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </aside>
          )}
        </div>
      </div>
    </motion.div>
  );
}
