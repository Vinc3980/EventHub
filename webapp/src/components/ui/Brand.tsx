import { Link } from 'react-router-dom';

type BrandTone = 'light' | 'dark';
type BrandSize = 'sm' | 'md' | 'lg';

const SIZES: Record<BrandSize, { mark: number; word: string; gap: string; sub: string }> = {
  sm: { mark: 32, word: 'text-[18px]', gap: 'gap-2', sub: 'text-[10px]' },
  md: { mark: 38, word: 'text-[22px]', gap: 'gap-2.5', sub: 'text-[11px]' },
  lg: { mark: 46, word: 'text-[28px]', gap: 'gap-3', sub: 'text-[12px]' },
};

export function BrandMark({ size = 38, decorative = true }: { size?: number; decorative?: boolean }) {
  const id = `ehg-${size}`;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 48 48"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      role={decorative ? undefined : 'img'}
      aria-hidden={decorative ? 'true' : undefined}
      aria-label={decorative ? undefined : 'EventHub'}
      className="shrink-0"
    >
      <defs>
        <linearGradient id={id} x1="6" y1="6" x2="42" y2="42" gradientUnits="userSpaceOnUse">
          <stop stopColor="#7C3AED" />
          <stop offset="1" stopColor="#4C1D95" />
        </linearGradient>
      </defs>
      <rect x="2" y="2" width="44" height="44" rx="14" fill={`url(#${id})`} />
      <rect x="2.5" y="2.5" width="43" height="43" rx="13.5" stroke="white" strokeOpacity="0.12" />
      {/* Gathering spark mark: four petals converging to a hub */}
      <path d="M24 11.5C25.933 11.5 27.5 13.067 27.5 15C27.5 16.52 26.53 17.82 25.16 18.32L24 24L22.84 18.32C21.47 17.82 20.5 16.52 20.5 15C20.5 13.067 22.067 11.5 24 11.5Z" fill="white" fillOpacity="0.96"/>
      <path d="M36.5 24C36.5 25.933 34.933 27.5 33 27.5C31.48 27.5 30.18 26.53 29.68 25.16L24 24L29.68 22.84C30.18 21.47 31.48 20.5 33 20.5C34.933 20.5 36.5 22.067 36.5 24Z" fill="white" fillOpacity="0.96"/>
      <path d="M24 36.5C22.067 36.5 20.5 34.933 20.5 33C20.5 31.48 21.47 30.18 22.84 29.68L24 24L25.16 29.68C26.53 30.18 27.5 31.48 27.5 33C27.5 34.933 25.933 36.5 24 36.5Z" fill="white" fillOpacity="0.96"/>
      <path d="M11.5 24C11.5 22.067 13.067 20.5 15 20.5C16.52 20.5 17.82 21.47 18.32 22.84L24 24L18.32 25.16C17.82 26.53 16.52 27.5 15 27.5C13.067 27.5 11.5 25.933 11.5 24Z" fill="white" fillOpacity="0.96"/>
      <circle cx="24" cy="24" r="2.3" fill="white"/>
      <circle cx="24" cy="24" r="5.2" stroke="white" strokeOpacity="0.28" strokeWidth="1.2"/>
    </svg>
  );
}

export function BrandWordmark({
  tone = 'light',
  size = 'md',
  showWordmark = true,
}: {
  tone?: BrandTone;
  size?: BrandSize;
  showWordmark?: boolean;
}) {
  const s = SIZES[size];
  const textColor = tone === 'dark' ? 'text-white' : 'text-textprimary';
  const hubColor = tone === 'dark' ? 'text-[#C4B5FD]' : 'text-primary';
  return (
    <span className={`inline-flex items-center ${s.gap}`}>
      <BrandMark size={s.mark} />
      {showWordmark && (
        <span className={`font-extrabold tracking-tight ${s.word} ${textColor} leading-none`}>
          Event<span className={hubColor}>Hub</span>
        </span>
      )}
    </span>
  );
}

export function BrandLogo({
  to = '/',
  tone = 'light',
  size = 'md',
  showWordmark = true,
  className = '',
  ariaLabel = 'EventHub home',
}: {
  to?: string;
  tone?: BrandTone;
  size?: BrandSize;
  showWordmark?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <Link to={to} aria-label={ariaLabel} className={`inline-flex shrink-0 items-center ${className}`}>
      <BrandWordmark tone={tone} size={size} showWordmark={showWordmark} />
    </Link>
  );
}
