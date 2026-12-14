/**
 * Help category page (`/help/category/:group`) — a violet hero over an
 * editorial list of every article in one group. Rows are whole-row links with
 * a hairline between them.
 */
import { Link, useParams } from 'react-router-dom';
import { motion, useReducedMotion } from 'framer-motion';
import { Information } from 'iconsax-react';
import { EmptyState } from '../../components/ui';
import { helpArticlesIn, helpCategoryFor } from './helpArticles';
import { HelpArticleRow, HelpCta, HelpHero } from './helpKit';
import { HELP_EASE, HELP_PAGE_DURATION, enter, stagger } from './motion';

export default function HelpCategoryScreen() {
  const { group } = useParams<{ group: string }>();
  const reduced = useReducedMotion();
  const category = group ? helpCategoryFor(group) : undefined;

  if (!category) {
    return (
      <EmptyState
        icon={<Information size={26} />}
        title="Category not found"
        body="That help category does not exist."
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

  const articles = helpArticlesIn(category.group);

  return (
    <motion.div
      className="-mt-6 w-full"
      initial={reduced ? false : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: HELP_PAGE_DURATION, ease: HELP_EASE }}
    >
      <HelpHero
        trail={[{ label: 'Home', to: '/' }, { label: 'Help', to: '/help' }, { label: category.label }]}
        icon={category.icon}
        eyebrow="Help centre"
        title={category.label}
        lede={category.description}
        backTo="/help"
      />

      <div className="mx-auto w-full max-w-[1080px] pt-10">
        <p className="text-[12px] font-bold uppercase tracking-[0.08em] text-textmuted">
          {articles.length} {articles.length === 1 ? 'article' : 'articles'}
        </p>

        <motion.div
          className="mt-4 max-w-[880px] border-t border-helpdivider"
          {...enter(reduced, stagger)}
        >
          {articles.map((article) => (
            <HelpArticleRow
              key={article.slug}
              to={`/help/${article.slug}`}
              title={article.title}
              summary={article.summary}
            />
          ))}
        </motion.div>

        <div className="max-w-[880px]">
          <HelpCta />
        </div>
      </div>
    </motion.div>
  );
}
