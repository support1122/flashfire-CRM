import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { afterEach, describe, expect, it, vi } from 'vitest';
import AnniversaryView from './AnniversaryView';
import type { ChristmasStatus } from '../types/christmas';

vi.mock('../auth/CrmAuthContext', () => ({ useCrmAuth: () => ({ token: 'tok', user: { email: 'a@x', name: 'A', role: 'admin', isAdmin: true, permissions: [] } }) }));

const seg = (audience: number, handled: number) => ({ audience, handled, waiting: audience - handled });
const status = (over: Partial<ChristmasStatus> = {}): ChristmasStatus => ({
  success: true,
  settings: { enabled: true, dailyLimit: 500, sendTime: '21:00', startDay: '2026-12-23', endDay: null, segments: ['noshow', 'other'], monthFrom: null, monthTo: null, reminders: true, whatsapp: true },
  offerEnd: '2026-12-25',
  whatsapp: { audience: 945, sent: 0, failed: 0, waiting: 945 },
  templates: [
    { key: 'hot', number: '01', subject: 'Your Christmas offer: Get 20% OFF Flashfire', segment: 'hot', scheduled: 245, sent: 0, failed: 0, visits: 6, people: 5 },
    { key: 'noshow', number: '04', subject: 'Missed your Flashfire consultation?', segment: 'noshow', scheduled: 0, sent: 0, failed: 0, visits: 0, people: 0 },
  ],
  audience: {
    total: 16000,
    segments: { hot: seg(245, 245), warm: seg(635, 635), cold: seg(231, 231), noshow: seg(1928, 0), other: seg(13909, 0) },
    skipped: { badEmail: 4, paid: 1166, unsubscribed: 5 },
  },
  queue: { total: 15837, hot: 0, warm: 0, cold: 0, noshow: 1928, other: 13909 },
  months: [
    { key: '2026-06', hot: 2, warm: 1, cold: 1, noshow: 300, other: 1200, handled: 4, waiting: 1500 },
    { key: '2026-08', hot: 69, warm: 103, cold: 18, noshow: 400, other: 2000, handled: 190, waiting: 2400 },
  ],
  sent: { total: 0, scheduled: 1111, failed: 0, today: 0 },
  scheduled: { count: 1111, sendAt: '2026-12-23T06:30:00.000Z' },
  results: {
    visits: 12, people: 9, booked: 2, paid: 1, tagged: 3,
    bySegment: { hot: { sent: 245, booked: 1, paid: 1 }, warm: { sent: 635, booked: 1, paid: 0 }, cold: { sent: 231, booked: 0, paid: 0 }, noshow: { sent: 0, booked: 0, paid: 0 }, other: { sent: 0, booked: 0, paid: 0 } },
  },
  lastRunDay: null,
  nextSend: { day: '2026-12-23', time: '21:00' },
  ...over,
});

function setup(initial: ChristmasStatus) {
  let current = initial;
  const calls: Array<{ method: string; url: string; body: unknown }> = [];
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: RequestInit) => {
    const method = init?.method ?? 'GET';
    calls.push({ method, url, body: init?.body ? JSON.parse(String(init.body)) : null });
    if (url.includes('/christmas')) {
      if (method === 'PUT') current = { ...current, settings: { ...current.settings, ...JSON.parse(String(init?.body)) } };
      return new Response(JSON.stringify(current), { status: 200, headers: { 'content-type': 'application/json' } });
    }
    return new Response(JSON.stringify({ success: false, error: { code: 'x', message: 'not stubbed' } }), { status: 500, headers: { 'content-type': 'application/json' } });
  }));
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  render(<QueryClientProvider client={client}><AnniversaryView /></QueryClientProvider>);
  return calls;
}

async function openEmail() {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('tab', { name: 'Christmas email' }));
  await screen.findByText('Christmas email campaign');
  return user;
}

afterEach(() => vi.unstubAllGlobals());

describe('Christmas email tab', () => {
  it('sits next to WhatsApp in the Anniversary tab and opens from it', async () => {
    setup(status());
    expect(await screen.findByRole('tab', { name: 'WhatsApp' })).toHaveAttribute('aria-selected', 'true');
    await openEmail();
    expect(screen.getByRole('tab', { name: 'Christmas email' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByTestId('christmas-state')).toHaveTextContent('Sending daily');
  });

  it('shows the numbers, the scheduled batch and the results', async () => {
    setup(status());
    await openEmail();
    const nums = within(screen.getByRole('region', { name: 'Email numbers' }));
    expect(nums.getByText('Scheduled').parentElement).toHaveTextContent('1,111');
    expect(nums.getByText('Scheduled').parentElement?.textContent).toMatch(/23 December 2026, 12:00 PM IST/);
    expect(nums.getByText('Waiting').parentElement).toHaveTextContent('15,837');
    const results = screen.getByRole('region', { name: 'Email results' });
    expect(within(results).getByText('Booked a call').parentElement).toHaveTextContent('2');
    expect(within(results).getByRole('row', { name: /Hot 245 1 1/ })).toBeInTheDocument();
    const emails = screen.getByRole('table', { name: 'Emails sent by template' });
    expect(within(emails).getByRole('row', { name: /01 Your Christmas offer.* 245 0 0 5/ })).toBeInTheDocument();
  });

  it('shows who is in each month', async () => {
    setup(status());
    await openEmail();
    const months = screen.getByRole('table', { name: 'Audience by month' });
    expect(within(months).getByRole('row', { name: /Jun 2026 2 1 1 300 1,200 4 1,500/ })).toBeInTheDocument();
    expect(within(months).getByRole('row', { name: /Aug 2026 69 103 18 400 2,000 190 2,400/ })).toBeInTheDocument();
  });

  it('saves the chosen groups, months, limit, time and days in one request', async () => {
    const calls = setup(status());
    const user = await openEmail();
    await user.click(screen.getByRole('checkbox', { name: 'Hot' }));
    await user.click(screen.getByRole('checkbox', { name: 'Everyone else' }));
    await user.selectOptions(screen.getByLabelText('Bookings made from'), '2026-08');
    await user.selectOptions(screen.getByLabelText('Bookings made to'), '2026-08');
    const limit = screen.getByLabelText('People per day');
    await user.clear(limit);
    await user.type(limit, '250');
    const time = screen.getByLabelText('Send time (IST)');
    await user.clear(time);
    await user.type(time, '10:30');
    await user.click(screen.getByRole('checkbox', { name: /Reminders on 24 and 25 Dec/ }));
    expect(screen.getByTestId('christmas-summary').textContent).toMatch(/10:30 AM IST.*hot, no-show.*Aug 2026 to Aug 2026.*250 a day/);
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(calls.filter((c) => c.method === 'PUT')).toHaveLength(1));
    const put = calls.find((c) => c.method === 'PUT')!;
    expect(put.url).toMatch(/\/api\/crm\/admin\/christmas$/);
    expect(put.body).toMatchObject({ segments: ['hot', 'noshow'], monthFrom: '2026-08', monthTo: '2026-08', dailyLimit: 250, sendTime: '10:30', reminders: false });
    expect(await screen.findByRole('status')).toHaveTextContent('Saved');
  });

  it('blocks a save with a bad limit, no group, or a backwards range', async () => {
    setup(status());
    const user = await openEmail();
    const limit = screen.getByLabelText('People per day');
    await user.clear(limit);
    await user.type(limit, '9000');
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.clear(limit);
    await user.type(limit, '100');
    await user.click(screen.getByRole('checkbox', { name: 'No-show' }));
    await user.click(screen.getByRole('checkbox', { name: 'Everyone else' }));
    expect(screen.getByText('Pick at least one group')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: 'Hot' }));
    await user.selectOptions(screen.getByLabelText('Bookings made from'), '2026-08');
    await user.selectOptions(screen.getByLabelText('Bookings made to'), '2026-06');
    expect(screen.getByText('Must not be before the start month')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save' })).toBeDisabled();
  });

  it('shows a paused campaign', async () => {
    setup(status({ settings: { ...status().settings, enabled: false } }));
    await openEmail();
    expect(screen.getByTestId('christmas-state')).toHaveTextContent('Paused');
  });
});
