/**
 * Site footer. Columns come from `navConfig`.
 * Uses a deep violet brand field (brand identity) with white text.
 */
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight2 } from 'iconsax-react';
import { BrandWordmark } from '../components/ui';
import { FOOTER_COLUMNS, entryHref } from './nav/navConfig';

export function Footer({ uid }: { uid: string | null }) {
  const year = new Date().getFullYear();

  return (
    <footer className="print-hide brand-field mt-16 bg-deepviolet text-white">
      <div className="mx-auto w-full max-w-[1440px] px-4 py-12 tablet:px-6 wide:px-8">
        <div className="mb-10 flex flex-col gap-6 border-b border-white/12 pb-8 tablet:flex-row tablet:items-end tablet:justify-between">
          <div>
            <BrandWordmark tone="dark" size="md" />
            <p className="mt-3 max-w-md text-body leading-relaxed text-white/72">
              Discover, organize, and celebrate meaningful events across Ghana, from weddings and memorials to corporate gatherings and social experiences.
            </p>
          </div>
          <p className="text-caption text-white/60">Made for Ghana · Prices in GHS · Pay with MoMo or card</p>
        </div>

        <div className="grid grid-cols-1 gap-2 tablet:grid-cols-2 tablet:gap-8 wide:grid-cols-4">
          {FOOTER_COLUMNS.map((column) => (
            <FooterColumn key={column.id} title={column.title} items={column.items} uid={uid} />
          ))}
        </div>

        <div className="mt-10 flex flex-col gap-2 border-t border-white/12 pt-6 text-caption text-white/56 tablet:flex-row tablet:items-center tablet:justify-between">
          <p>© {year} EventHub · v{__APP_VERSION__} ({__COMMIT_HASH__})</p>
          <p>Built for reliable, local-first event experiences.</p>
        </div>
      </div>
    </footer>
  );
}

function FooterColumn({
  title,
  items,
  uid,
}: {
  title: string;
  items: (typeof FOOTER_COLUMNS)[number]['items'];
  uid: string | null;
}) {
  const [open, setOpen] = useState(false);

  const links = (
    <ul className="space-y-2.5">
      {items.map((entry) => {
        const href = entryHref(entry, uid) ?? entry.to ?? '/help';
        return (
          <li key={entry.id}>
            <Link
              to={href}
              className="inline-block max-w-full truncate py-1 text-body text-white/72 transition-colors duration-200 hover:text-white"
            >
              {entry.label}
            </Link>
          </li>
        );
      })}
    </ul>
  );

  return (
    <div className="border-b border-white/10 tablet:border-b-0">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 py-3 text-left text-body font-bold text-white tablet:cursor-default tablet:py-0 tablet:pb-4"
      >
        <span className="min-w-0 truncate">{title}</span>
        <ArrowRight2
          size={16}
          className={`shrink-0 text-white/50 transition-transform duration-200 tablet:hidden ${open ? 'rotate-90' : ''}`}
        />
      </button>
      <div className={`${open ? 'block' : 'hidden'} pb-4 tablet:block`}>{links}</div>
    </div>
  );
}
