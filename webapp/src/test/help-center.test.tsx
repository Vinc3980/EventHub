/**
 * Help center (section 3.6): the editorial index, the category pages and the
 * article pages. These are the three public help routes, so they must render
 * without a session and stay navigable from one another.
 */
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeEach, describe, expect, it } from 'vitest';
import App from '../App';
import { seedIfEmpty } from '../services/seedService';
import { resetDatabase } from './setup';

beforeEach(async () => {
  await resetDatabase();
  await seedIfEmpty();
});

async function open(path: string) {
  window.history.pushState({}, '', path);
  return render(<App />);
}

describe('help center', () => {
  it('lists nine featured articles and the four browse categories', async () => {
    const view = await open('/help');
    expect(
      await screen.findByRole('heading', { name: 'How can we help?' }, { timeout: 10_000 }),
    ).toBeInTheDocument();

    const featuredHeading = screen.getByRole('heading', { name: 'Featured articles' });
    expect(featuredHeading.parentElement?.querySelectorAll('a')).toHaveLength(9);

    const categoryLinks = [...view.container.querySelectorAll('a[href^="/help/category/"]')];
    expect(categoryLinks.map((link) => link.getAttribute('href'))).toEqual([
      '/help/category/getting-started',
      '/help/category/tickets',
      '/help/category/hosting',
      '/help/category/safety',
    ]);

    view.unmount();
  }, 30_000);

  it('filters articles as you type and opens the match', async () => {
    const view = await open('/help');
    const user = userEvent.setup();
    const input = await screen.findByPlaceholderText('Search help articles', {}, { timeout: 10_000 });

    await user.type(input, 'refund');
    const option = await screen.findByRole('option', { name: /Tickets & payments/i });
    await user.click(option);

    expect(window.location.pathname).toBe('/help/tickets-payments');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Tickets & payments' }, { timeout: 10_000 }),
    ).toBeInTheDocument();

    view.unmount();
  }, 30_000);

  it('renders a category page with its articles', async () => {
    const view = await open('/help/category/hosting');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Hosting' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /Hosting basics/ })).toHaveAttribute(
      'href',
      '/help/hosting-basics',
    );
    expect(screen.getByRole('link', { name: /Venues & locations/ })).toHaveAttribute(
      'href',
      '/help/venues',
    );

    view.unmount();
  }, 30_000);

  it('records a helpful vote on an article', async () => {
    const view = await open('/help/tickets-payments');

    expect(
      await screen.findByRole('heading', { level: 1, name: 'Tickets & payments' }, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(screen.getByText('Was this article helpful?')).toBeInTheDocument();

    const user = userEvent.setup();
    await user.click(screen.getByRole('button', { name: 'Yes' }));
    expect(screen.getByText('Thanks for the feedback.')).toBeInTheDocument();

    view.unmount();
  }, 30_000);

  it('falls back for an unknown category', async () => {
    const view = await open('/help/category/not-a-category');

    expect(
      await screen.findByText('Category not found', {}, { timeout: 10_000 }),
    ).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Back to Help' })).toHaveAttribute('href', '/help');

    view.unmount();
  }, 30_000);
});
