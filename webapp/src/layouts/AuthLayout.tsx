/**
 * Shared layout for /login and /signup screens.
 * Clean white surface with violet brand identity.
 */
import type { ReactNode } from 'react';
import { BrandLogo } from '../components/ui';
import { PageBackdrop } from '../components/ui';

export interface AuthLayoutProps {
  title: string;
  subtitle?: string;
  children: ReactNode;
}

export function AuthLayout({ title, subtitle, children }: AuthLayoutProps) {
  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center bg-background px-4 py-10">
      <PageBackdrop variant="auth" mode="rich" />

      <div className="relative z-10 w-full max-w-[460px]">
        <div className="mb-6 flex justify-center">
          <BrandLogo to="/" size="lg" />
        </div>

        <div className="rounded-lg border border-border bg-surface p-6 shadow-card sm:p-8">
          <div className="mb-6 text-center">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-[0.12em] text-primary">EventHub</p>
            <h1 className="text-title font-bold text-textprimary">{title}</h1>
            {subtitle && <p className="mt-2 text-body text-textmuted">{subtitle}</p>}
          </div>
          {children}
        </div>

        <p className="mt-6 text-center text-caption text-textmuted">
          Plan, discover, and celebrate with confidence.
        </p>
      </div>
    </div>
  );
}
