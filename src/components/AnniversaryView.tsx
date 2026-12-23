import { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Gift } from 'lucide-react';
import ChristmasEmailPanel from './ChristmasEmailPanel';
import { useCrmAuth } from '../auth/CrmAuthContext';
import { useAnniversary, useSaveAnniversary } from '../api/anniversary';
import type { AnniversaryInsights, AnniversarySettings } from '../types/anniversary';

const nice = (n: number) => n.toLocaleString('en-IN');

function words(day: string): string {
  try {
    return format(parseISO(day), 'd MMMM yyyy');
  } catch {
    return day;
  }
}

function clock12(hhmm: string): string {
  const [h, m] = hhmm.split(':').map(Number);
  if (!Number.isFinite(h) || !Number.isFinite(m)) return hhmm;
  return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
}

function Stat({ label, value, hint }: { label: string; value: string; hint?: string }) {
  return (
    <div className="rounded-xl border border-slate-200 bg-white p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
      <p className="mt-1 text-2xl font-bold tabular-nums text-slate-900">{value}</p>
      {hint && <p className="mt-1 text-xs text-slate-500">{hint}</p>}
    </div>
  );
}

const MONTH_NAMES = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
const monthName = (key: string) => MONTH_NAMES[Number(key.slice(5, 7)) - 1] ?? key;
const pct = (part: number, whole: number) => (whole > 0 ? `${Math.round((part / whole) * 1000) / 10}%` : '0%');

function Results({ ins, sent }: { ins: AnniversaryInsights; sent: number }) {
  const wa = ins.clicks.channels.whatsapp ?? { visits: 0, people: 0 };
  const em = ins.clicks.channels.email ?? { visits: 0, people: 0 };
  const hasNoClickData = ins.clicks.clickedLeads === 0;
  return (
    <>
      <section aria-label="Results" className="space-y-3">
        <h2 className="text-base font-semibold text-slate-900">Results so far</h2>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Opened the link" value={nice(wa.people + em.people)} hint={`${pct(wa.people + em.people, sent)} of ${nice(sent)} sent`} />
          <Stat label="Booked a call" value={nice(ins.booked)} hint="new booking after the message" />
          <Stat label="Paid" value={nice(ins.paid)} hint="messaged, now a paid client" />
          <Stat label="Tagged bookings" value={nice(ins.clicks.tagged)} hint="booking carries the anniversary tag" />
        </div>
        <p className="text-xs text-slate-500">
          Link opens: WhatsApp {nice(wa.visits)} visits from {nice(wa.people)} people, email {nice(em.visits)} visits from {nice(em.people)} people.
          {hasNoClickData && ' We cannot say which lead opened it for messages already sent, only how many people. Messages sent from now on carry a per-lead tag, so those show up by name.'}
        </p>
      </section>

      <section aria-label="By rating" className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">By rating</h2>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th scope="col" className="py-2 pr-4 font-semibold">Rating</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Sent</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Opened (named)</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Booked</th>
                <th scope="col" className="py-2 text-right font-semibold">Paid</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {(['hot', 'warm', 'cold'] as const).map((t) => (
                <tr key={t}>
                  <th scope="row" className="py-2 pr-4 text-left font-medium capitalize text-slate-800">{t}</th>
                  <td className="py-2 pr-4 text-right">{nice(ins.byTemp[t].sent)}</td>
                  <td className="py-2 pr-4 text-right">{nice(ins.byTemp[t].clicked)}</td>
                  <td className="py-2 pr-4 text-right">{nice(ins.byTemp[t].booked)}</td>
                  <td className="py-2 text-right">{nice(ins.byTemp[t].paid)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="By month" className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">By month of the call</h2>
        <p className="mt-1 text-sm text-slate-500">Completed calls, how many were rated hot, warm or cold, and how many of those were sent or are still waiting. Calls nobody rated cannot be sent to.</p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th scope="col" className="py-2 pr-4 font-semibold">Month</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Completed</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Hot</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Warm</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Cold</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Not rated</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Sent</th>
                <th scope="col" className="py-2 text-right font-semibold">Waiting</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {ins.months.map((m) => (
                <tr key={m.key}>
                  <th scope="row" className="py-2 pr-4 text-left font-medium text-slate-800">{monthName(m.key)}</th>
                  <td className="py-2 pr-4 text-right">{nice(m.completed)}</td>
                  <td className="py-2 pr-4 text-right">{nice(m.hot)}</td>
                  <td className="py-2 pr-4 text-right">{nice(m.warm)}</td>
                  <td className="py-2 pr-4 text-right">{nice(m.cold)}</td>
                  <td className="py-2 pr-4 text-right text-slate-500">{nice(m.unrated)}</td>
                  <td className="py-2 pr-4 text-right">{nice(m.sent)}</td>
                  <td className="py-2 text-right">{nice(m.pending)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}

/** The anniversary WhatsApp send, with its daily limit, time and last day. */
function AnniversaryWhatsApp() {
  const { token } = useCrmAuth();
  const query = useAnniversary(token);
  const save = useSaveAnniversary(token);
  const data = query.data;

  const [form, setForm] = useState<AnniversarySettings | null>(null);
  const [saved, setSaved] = useState(false);

  // Fill the form from the server once, and again after each save. A background refresh must not wipe an edit in progress.
  useEffect(() => {
    if (data && form === null) setForm(data.settings);
  }, [data, form]);

  const dirty = useMemo(() => {
    if (!data || !form) return false;
    const s = data.settings;
    return s.enabled !== form.enabled || s.dailyLimit !== form.dailyLimit || s.sendTime !== form.sendTime || s.endDate !== form.endDate;
  }, [data, form]);

  const limitOk = form !== null && Number.isInteger(form.dailyLimit) && form.dailyLimit >= 1 && form.dailyLimit <= 1000;
  const canSave = dirty && limitOk && Boolean(form?.sendTime) && Boolean(form?.endDate) && !save.isPending;

  function edit(patch: Partial<AnniversarySettings>) {
    setSaved(false);
    save.reset();
    setForm((f) => (f ? { ...f, ...patch } : f));
  }

  async function onSave() {
    if (!form) return;
    try {
      const out = await save.mutateAsync(form);
      setForm(out.settings);
      setSaved(true);
    } catch {
      /* the error shows under the button from save.error */
    }
  }

  if (query.isError && !data) {
    return (
      <div className="p-6" role="alert">
        <p className="text-sm font-medium text-rose-700">Could not load the anniversary send.</p>
        <p className="mt-1 text-sm text-slate-600">{query.error instanceof Error ? query.error.message : 'Try refreshing the page.'}</p>
      </div>
    );
  }
  if (!data || !form) {
    return <div className="p-6 text-sm text-slate-500">Loading…</div>;
  }

  const s = data.settings;
  const finished = !data.nextSend;
  const state = !s.enabled ? { label: 'Paused', cls: 'bg-amber-100 text-amber-800' } : finished ? { label: 'Nothing left to send', cls: 'bg-slate-100 text-slate-700' } : { label: 'Sending daily', cls: 'bg-emerald-100 text-emerald-800' };
  const daysLeft = data.pending.total > 0 && s.dailyLimit > 0 ? Math.ceil(data.pending.total / s.dailyLimit) : 0;

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-orange-100 text-orange-600" aria-hidden="true">
            <Gift size={20} />
          </span>
          <div>
            <h1 className="text-xl font-bold text-slate-900">Anniversary offer</h1>
            <p className="text-sm text-slate-500">
              WhatsApp template <code className="rounded bg-slate-100 px-1 py-0.5 text-xs">{data.template}</code>: asks them to book a call. Sent to leads rated Aug to Nov.
            </p>
          </div>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${state.cls}`} data-testid="anniversary-state">{state.label}</span>
      </header>

      <section aria-label="Numbers" className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Sent today" value={nice(data.sent.today)} hint={`limit ${nice(s.dailyLimit)} a day`} />
        <Stat label="Sent in total" value={nice(data.sent.total)} />
        <Stat
          label="Left to send"
          value={nice(data.pending.total)}
          hint={`${nice(data.pending.hot)} hot, ${nice(data.pending.warm)} warm, ${nice(data.pending.cold)} cold`}
        />
        <Stat label="Failed" value={nice(data.sent.failed)} hint="retried on later days" />
      </section>

      {data.insights && <Results ins={data.insights} sent={data.sent.total} />}

      <section aria-label="Settings" className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-base font-semibold text-slate-900">Send settings</h2>
          <button
            type="button"
            role="switch"
            aria-checked={form.enabled}
            aria-label="Send the anniversary message"
            onClick={() => edit({ enabled: !form.enabled })}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 ${form.enabled ? 'bg-orange-500' : 'bg-slate-300'}`}
          >
            <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${form.enabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
          </button>
        </div>
        <p className="mt-1 text-sm text-slate-500">{form.enabled ? 'On. A batch goes out every day at the time below.' : 'Paused. Nothing is sent until you turn it back on.'}</p>

        <div className="mt-5 grid gap-4 sm:grid-cols-3">
          <label className="block text-sm font-medium text-slate-700">
            People per day
            <input
              type="number"
              min={1}
              max={1000}
              step={1}
              inputMode="numeric"
              value={Number.isNaN(form.dailyLimit) ? '' : form.dailyLimit}
              onChange={(e) => edit({ dailyLimit: e.target.value === '' ? NaN : Number(e.target.value) })}
              aria-invalid={!limitOk}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500"
            />
            {!limitOk && <span className="mt-1 block text-xs text-rose-600">Whole number from 1 to 1000</span>}
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Send time (IST)
            <input
              type="time"
              value={form.sendTime}
              onChange={(e) => edit({ sendTime: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500"
            />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Last day
            <input
              type="date"
              value={form.endDate}
              onChange={(e) => edit({ endDate: e.target.value })}
              className="mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500"
            />
          </label>
        </div>

        <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-700">
          Messages go out until <strong>{form.endDate ? words(form.endDate) : '...'}</strong>, then it stops on its own.
          {' '}
          {data.nextSend && s.enabled
            ? <>Next send: <strong>{words(data.nextSend.day)}, {clock12(data.nextSend.time)} IST</strong>{daysLeft > 0 ? `, about ${daysLeft} ${daysLeft === 1 ? 'day' : 'days'} to finish the list at ${nice(s.dailyLimit)} a day` : ''}.</>
            : null}
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onSave}
            disabled={!canSave}
            className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {save.isPending ? 'Saving…' : 'Save'}
          </button>
          {dirty && (
            <button type="button" onClick={() => { setForm(s); setSaved(false); save.reset(); }} className="text-sm font-medium text-slate-600 hover:text-slate-900">
              Undo changes
            </button>
          )}
          {saved && !dirty && <span className="text-sm font-medium text-emerald-700" role="status">Saved</span>}
          {save.isError && (
            <span className="text-sm font-medium text-rose-700" role="alert">
              {save.error instanceof Error ? save.error.message : 'Could not save'}
            </span>
          )}
        </div>
      </section>

      <section aria-label="Audience" className="rounded-xl border border-slate-200 bg-white p-5">
        <h2 className="text-base font-semibold text-slate-900">Who gets it</h2>
        <p className="mt-1 text-sm text-slate-600">
          {nice(data.audience.total)} people, from {nice(data.audience.rated)} leads rated hot, warm or cold between 1 Aug and 30 Nov.
          Skipped: {nice(data.audience.paidSkipped)} who already paid, and {nice(data.audience.badPhone)} with no usable phone.
          Hot goes first, then warm, then cold. Nobody is messaged twice.
        </p>
      </section>

      {data.recentFailures.length > 0 && (
        <section aria-label="Recent failures" className="rounded-xl border border-slate-200 bg-white p-5">
          <h2 className="text-base font-semibold text-slate-900">Recent failures</h2>
          <ul className="mt-2 divide-y divide-slate-100 text-sm">
            {data.recentFailures.map((f) => (
              <li key={f.phone} className="flex flex-wrap items-baseline justify-between gap-2 py-2">
                <span className="font-mono text-slate-800">{f.phone}</span>
                <span className="text-slate-500">{f.error || 'unknown error'} (attempt {f.attempts})</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}

type Channel = 'whatsapp' | 'email';
const CHANNELS: { key: Channel; label: string }[] = [
  { key: 'whatsapp', label: 'WhatsApp' },
  { key: 'email', label: 'Christmas email' },
];

/** Admin tab: both offer sends, WhatsApp and the Christmas email campaign, with their settings and numbers. */
export default function AnniversaryView() {
  const [channel, setChannel] = useState<Channel>('whatsapp');
  return (
    <div>
      <div className="mx-auto max-w-5xl px-4 pt-4 sm:px-6 sm:pt-6">
        <div role="tablist" aria-label="Offer channel" className="inline-flex rounded-lg border border-slate-200 bg-slate-100 p-1">
          {CHANNELS.map((c) => (
            <button
              key={c.key}
              type="button"
              role="tab"
              id={`offer-tab-${c.key}`}
              aria-selected={channel === c.key}
              aria-controls={`offer-panel-${c.key}`}
              onClick={() => setChannel(c.key)}
              className={`rounded-md px-4 py-1.5 text-sm font-semibold focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 ${channel === c.key ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'}`}
            >
              {c.label}
            </button>
          ))}
        </div>
      </div>
      <div role="tabpanel" id={`offer-panel-${channel}`} aria-labelledby={`offer-tab-${channel}`}>
        {channel === 'whatsapp' ? (
          <AnniversaryWhatsApp />
        ) : (
          <div className="mx-auto max-w-5xl p-4 sm:p-6">
            <ChristmasEmailPanel />
          </div>
        )}
      </div>
    </div>
  );
}
