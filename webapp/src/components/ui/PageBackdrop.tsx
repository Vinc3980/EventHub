/**
 * Page backdrop layer.
 *
 * Brand direction: the main interface sits on a clean white / light-neutral
 * ground. "rich" adds a very soft violet-tinted atmosphere (subtle, no dark
 * photo wash). "soft" is a plain light ground. "none" renders nothing.
 *
 * This keeps the route-level backdrop API stable while aligning the visual
 * system to a white, professional surface with violet brand accents.
 */
export interface PageBackdropProps {
  variant?: 'app' | 'auth';
  mode?: 'rich' | 'soft' | 'none';
  className?: string;
}

export function PageBackdrop({
  variant = 'app',
  mode = 'rich',
  className = '',
}: PageBackdropProps) {
  if (mode === 'none') {
    return null;
  }

  // "rich" = gentle violet atmosphere on a light ground (used for landing/home hubs).
  // "soft" = plain clean ground.
  const rich = mode === 'rich';

  return (
    <div
      aria-hidden="true"
      className={`print-hide pointer-events-none fixed inset-0 -z-10 overflow-hidden ${className}`}
      style={{ backgroundColor: 'var(--eh-background)' }}
    >
      {rich && (
        <>
          <div
            className="absolute inset-0"
            style={{
              backgroundImage: `
                radial-gradient(ellipse 70% 45% at 12% 0%, rgba(109, 40, 217, 0.10) 0%, transparent 70%),
                radial-gradient(ellipse 55% 40% at 88% 8%, rgba(139, 92, 246, 0.08) 0%, transparent 70%)
              `,
            }}
          />
          <div
            className="absolute inset-x-0 top-0 h-[420px]"
            style={{
              backgroundImage:
                'linear-gradient(180deg, rgba(109, 40, 217, 0.05) 0%, rgba(252, 250, 253, 0) 100%)',
            }}
          />
        </>
      )}
      {/* Auth gets a slightly more composed neutral/violet wash, still light. */}
      {variant === 'auth' && (
        <div
          className="absolute inset-0"
          style={{
            backgroundImage: `
              radial-gradient(ellipse 60% 50% at 20% 10%, rgba(109, 40, 217, 0.10) 0%, transparent 70%),
              radial-gradient(ellipse 50% 45% at 80% 90%, rgba(139, 92, 246, 0.08) 0%, transparent 70%),
              linear-gradient(180deg, #F8F5FC 0%, #FCFAFD 100%)
            `,
          }}
        />
      )}
    </div>
  );
}
