import { useEffect, useMemo, useState } from 'react';
import { format, parseISO } from 'date-fns';
import { Mail } from 'lucide-react';
import { useCrmAuth } from '../auth/CrmAuthContext';
import { useChristmas, useSaveChristmas } from '../api/christmas';
import type { ChristmasSegment, ChristmasSettings } from '../types/christmas';

const nice = (n: number) => n.toLocaleString('en-IN');
const SEGMENTS: { key: ChristmasSegment; label: string; hint: string }[] = [
  { key: 'hot', label: 'Hot', hint: 'rated hot after a call' },
  { key: 'warm', label: 'Warm', hint: 'rated warm after a call' },
  { key: 'cold', label: 'Cold', hint: 'rated cold after a call' },
  { key: 'noshow', label: 'No-show', hint: 'missed the call' },
  { key: 'other', label: 'Everyone else', hint: 'any other status' },
];
const LIMITED: ChristmasSegment[] = ['noshow', 'other'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthName = (key: string) => `${MONTHS[Number(key.slice(5, 7)) - 1] ?? key} ${key.slice(0, 4)}`;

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

function istWhen(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return `${d.toLocaleDateString('en-IN', { timeZone: 'Asia/Kolkata', day: 'numeric', month: 'long', year: 'numeric' })}, ${d.toLocaleTimeString('en-US', { timeZone: 'Asia/Kolkata', hour: 'numeric', minute: '2-digit' })} IST`;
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

const inputCls = 'mt-1 w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:border-orange-500 focus:outline-none focus:ring-1 focus:ring-orange-500';

/** Admin: the Christmas email campaign. Who it goes to, which months, when, how many a day, and what it produced. */
export default function ChristmasEmailPanel() {
  const { token } = useCrmAuth();
  const query = useChristmas(token);
  const save = useSaveChristmas(token);
  const data = query.data;

  const [form, setForm] = useState<ChristmasSettings | null>(null);
  const [saved, setSaved] = useState(false);

  // Fill the form from the server once, and again after each save. A background refresh must not wipe an edit in progress.
  useEffect(() => {
    if (data && form === null) setForm(data.settings);
  }, [data, form]);

  const dirty = useMemo(() => !!data && !!form && JSON.stringify(data.settings) !== JSON.stringify(form), [data, form]);
  const limitOk = form !== null && Number.isInteger(form.dailyLimit) && form.dailyLimit >= 1 && form.dailyLimit <= 5000;
  const rangeOk = form !== null && !(form.monthFrom && form.monthTo && form.monthFrom > form.monthTo);
  const daysOk = form !== null && Boolean(form.startDay) && !(form.endDay && form.endDay < form.startDay);
  const canSave = dirty && limitOk && rangeOk && daysOk && form!.segments.length > 0 && Boolean(form!.sendTime) && !save.isPending;

  function edit(patch: Partial<ChristmasSettings>) {
    setSaved(false);
    save.reset();
    setForm((f) => (f ? { ...f, ...patch } : f));
  }
  function toggleSegment(key: ChristmasSegment) {
    if (!form) return;
    const next = form.segments.includes(key) ? form.segments.filter((k) => k !== key) : [...form.segments, key];
    edit({ segments: SEGMENTS.map((g) => g.key).filter((k) => next.includes(k)) });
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
        <p className="text-sm font-medium text-rose-700">Could not load the Christmas email campaign.</p>
        <p className="mt-1 text-sm text-slate-600">{query.error instanceof Error ? query.error.message : 'Try refreshing the page.'}</p>
      </div>
    );
  }
  if (!data || !form) return <div className="p-6 text-sm text-slate-500">Loading…</div>;

  const s = data.settings;
  const state = !s.enabled ? { label: 'Paused', cls: 'bg-amber-100 text-amber-800' } : !data.nextSend ? { label: 'Nothing left to send', cls: 'bg-slate-100 text-slate-700' } : { label: 'Sending daily', cls: 'bg-emerald-100 text-emerald-800' };
  const monthKeys = data.months.map((m) => m.key);
  // Keep a saved month choosable even when no booking falls in it any more.
  const monthOptions = [...new Set([...monthKeys, ...(form.monthFrom ? [form.monthFrom] : []), ...(form.monthTo ? [form.monthTo] : [])])].sort();
  const limitedPicked = form.segments.some((k) => LIMITED.includes(k));
  const waitingForm = data.queue.total;
  const daysToFinish = limitedPicked && form.dailyLimit > 0 ? Math.ceil((data.queue.noshow + data.queue.other) / form.dailyLimit) : 0;
  const r = data.results;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-orange-100 text-orange-600" aria-hidden="true">
            <Mail size={20} />
          </span>
          <div>
            <h2 className="text-xl font-bold text-slate-900">Christmas email campaign</h2>
            <p className="text-sm text-slate-500">20% off eligible plans until {words(data.offerEnd)}. Paid and unsubscribed leads are never emailed.</p>
          </div>
        </div>
        <span className={`rounded-full px-3 py-1 text-xs font-semibold ${state.cls}`} data-testid="christmas-state">{state.label}</span>
      </header>

      <section aria-label="Email numbers" className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat label="Sent today" value={nice(data.sent.today)} />
        <Stat label="Sent in total" value={nice(data.sent.total)} />
        <Stat label="Scheduled" value={nice(data.sent.scheduled)} hint={data.scheduled ? `goes ${istWhen(data.scheduled.sendAt)}` : 'nothing waiting for its time'} />
        <Stat label="Waiting" value={nice(waitingForm)} hint="under the settings below" />
        <Stat label="Failed" value={nice(data.sent.failed)} hint="retried on later days" />
      </section>

      <section aria-label="Email results" className="space-y-3">
        <h3 className="text-base font-semibold text-slate-900">Results so far</h3>
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="Opened the link" value={nice(r.people)} hint={`${nice(r.visits)} visits`} />
          <Stat label="Booked a call" value={nice(r.booked)} hint="new booking after the email" />
          <Stat label="Paid" value={nice(r.paid)} hint="emailed, now a paid client" />
          <Stat label="Tagged bookings" value={nice(r.tagged)} hint="booking carries the campaign tag" />
        </div>
        <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white p-5">
          <table className="w-full text-sm" aria-label="Results by group">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th scope="col" className="py-2 pr-4 font-semibold">Group</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Emailed</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Booked</th>
                <th scope="col" className="py-2 text-right font-semibold">Paid</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {SEGMENTS.map((g) => (
                <tr key={g.key}>
                  <th scope="row" className="py-2 pr-4 text-left font-medium text-slate-800">{g.label}</th>
                  <td className="py-2 pr-4 text-right">{nice(r.bySegment[g.key].sent)}</td>
                  <td className="py-2 pr-4 text-right">{nice(r.bySegment[g.key].booked)}</td>
                  <td className="py-2 text-right">{nice(r.bySegment[g.key].paid)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="Email settings" className="rounded-xl border border-slate-200 bg-white p-5">
        <div className="flex items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-slate-900">Send settings</h3>
          <button
            type="button"
            role="switch"
            aria-checked={form.enabled}
            aria-label="Send the Christmas emails"
            onClick={() => edit({ enabled: !form.enabled })}
            className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-orange-500 focus-visible:ring-offset-2 ${form.enabled ? 'bg-orange-500' : 'bg-slate-300'}`}
          >
            <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${form.enabled ? 'translate-x-5' : 'translate-x-0.5'}`} />
          </button>
        </div>
        <p className="mt-1 text-sm text-slate-500">{form.enabled ? 'On. A batch goes out every day at the time below.' : 'Paused. Nothing is sent until you turn it back on.'}</p>

        <fieldset className="mt-5">
          <legend className="text-sm font-medium text-slate-700">Who gets the daily send</legend>
          <div className="mt-2 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
            {SEGMENTS.map((g) => {
              const a = data.audience.segments[g.key];
              const on = form.segments.includes(g.key);
              return (
                <label key={g.key} className={`flex cursor-pointer items-start gap-2 rounded-lg border p-3 text-sm ${on ? 'border-orange-400 bg-orange-50' : 'border-slate-200 bg-white'}`}>
                  <input type="checkbox" checked={on} onChange={() => toggleSegment(g.key)} className="mt-0.5 h-4 w-4 accent-orange-500" aria-label={g.label} />
                  <span>
                    <span className="block font-medium text-slate-900">{g.label}</span>
                    <span className="block text-xs text-slate-500">{g.hint}</span>
                    <span className="mt-1 block text-xs tabular-nums text-slate-600">{nice(a.waiting)} waiting of {nice(a.audience)}</span>
                  </span>
                </label>
              );
            })}
          </div>
          {form.segments.length === 0 && <p className="mt-2 text-xs text-rose-600">Pick at least one group</p>}
          <p className="mt-2 text-xs text-slate-500">Hot, warm and cold are not limited. No-show and everyone else share the daily number. Someone already emailed is never emailed the same message again.</p>
        </fieldset>

        <div className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <label className="block text-sm font-medium text-slate-700">
            Bookings made from
            <select value={form.monthFrom ?? ''} onChange={(e) => edit({ monthFrom: e.target.value || null })} className={inputCls}>
              <option value="">Any month</option>
              {monthOptions.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
            </select>
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Bookings made to
            <select value={form.monthTo ?? ''} onChange={(e) => edit({ monthTo: e.target.value || null })} className={inputCls}>
              <option value="">Any month</option>
              {monthOptions.map((m) => <option key={m} value={m}>{monthName(m)}</option>)}
            </select>
            {!rangeOk && <span className="mt-1 block text-xs text-rose-600">Must not be before the start month</span>}
          </label>
          <label className="block text-sm font-medium text-slate-700">
            People per day
            <input
              type="number"
              min={1}
              max={5000}
              step={1}
              inputMode="numeric"
              value={Number.isNaN(form.dailyLimit) ? '' : form.dailyLimit}
              onChange={(e) => edit({ dailyLimit: e.target.value === '' ? NaN : Number(e.target.value) })}
              aria-invalid={!limitOk}
              className={inputCls}
            />
            {!limitOk && <span className="mt-1 block text-xs text-rose-600">Whole number from 1 to 5000</span>}
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Send time (IST)
            <input type="time" value={form.sendTime} onChange={(e) => edit({ sendTime: e.target.value })} className={inputCls} />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            First day
            <input type="date" value={form.startDay} onChange={(e) => edit({ startDay: e.target.value })} className={inputCls} />
          </label>
          <label className="block text-sm font-medium text-slate-700">
            Last day (optional)
            <input type="date" value={form.endDay ?? ''} onChange={(e) => edit({ endDay: e.target.value || null })} className={inputCls} />
            {!daysOk && form.startDay && <span className="mt-1 block text-xs text-rose-600">Must not be before the first day</span>}
          </label>
          <div className="flex flex-col justify-end gap-2 sm:col-span-2">
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" checked={form.whatsapp} onChange={(e) => edit({ whatsapp: e.target.checked })} className="h-4 w-4 accent-orange-500" />
              WhatsApp to completed hot, warm and cold leads who have not paid (once, at the send time)
            </label>
            <p className="pl-6 text-xs text-slate-500" data-testid="christmas-whatsapp">
              WhatsApp: {data.whatsapp.sent.toLocaleString()} sent, {data.whatsapp.failed.toLocaleString()} failed, {data.whatsapp.waiting.toLocaleString()} waiting of {data.whatsapp.audience.toLocaleString()}
            </p>
            <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-slate-700">
              <input type="checkbox" checked={form.reminders} onChange={(e) => edit({ reminders: e.target.checked })} className="h-4 w-4 accent-orange-500" />
              Reminders on 24 and 25 Dec to hot and warm leads who have not paid
            </label>
          </div>
        </div>

        <p className="mt-4 rounded-lg bg-slate-50 p-3 text-sm text-slate-700" data-testid="christmas-summary">
          Every day at <strong>{clock12(form.sendTime)} IST</strong> from <strong>{form.startDay ? words(form.startDay) : '...'}</strong>
          {form.endDay ? <> to <strong>{words(form.endDay)}</strong></> : ' until nobody is left'}, to{' '}
          <strong>{form.segments.length ? SEGMENTS.filter((g) => form.segments.includes(g.key)).map((g) => g.label.toLowerCase()).join(', ') : 'nobody'}</strong>
          {form.monthFrom || form.monthTo ? <>, bookings from {form.monthFrom ? monthName(form.monthFrom) : 'the start'} to {form.monthTo ? monthName(form.monthTo) : 'now'}</> : ''}.
          {limitedPicked ? <> Up to {nice(form.dailyLimit)} a day{daysToFinish > 0 ? `, about ${nice(daysToFinish)} ${daysToFinish === 1 ? 'day' : 'days'} for the ${nice(data.queue.noshow + data.queue.other)} waiting` : ''}.</> : null}
          {' '}
          {data.nextSend && s.enabled ? <>Next send: <strong>{words(data.nextSend.day)}, {clock12(data.nextSend.time)} IST</strong>.</> : null}
        </p>
        {dirty && <p className="mt-2 text-xs text-slate-500">Changes are not live until you save.</p>}

        <div className="mt-4 flex flex-wrap items-center gap-3">
          <button type="button" onClick={onSave} disabled={!canSave} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white hover:bg-orange-600 disabled:cursor-not-allowed disabled:opacity-50">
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

      <section aria-label="Emails" className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-base font-semibold text-slate-900">The emails</h3>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm" aria-label="Emails sent by template">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th scope="col" className="py-2 pr-4 font-semibold">#</th>
                <th scope="col" className="py-2 pr-4 font-semibold">Subject</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Scheduled</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Sent</th>
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Failed</th>
                <th scope="col" className="py-2 text-right font-semibold">Opened link</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {data.templates.map((t) => (
                <tr key={t.key}>
                  <td className="py-2 pr-4 font-medium text-slate-800">{t.number}</td>
                  <td className="py-2 pr-4 text-slate-700">{t.subject}</td>
                  <td className="py-2 pr-4 text-right">{nice(t.scheduled)}</td>
                  <td className="py-2 pr-4 text-right">{nice(t.sent)}</td>
                  <td className="py-2 pr-4 text-right">{nice(t.failed)}</td>
                  <td className="py-2 text-right">{nice(t.people)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      <section aria-label="Email by month" className="rounded-xl border border-slate-200 bg-white p-5">
        <h3 className="text-base font-semibold text-slate-900">By month of the booking</h3>
        <p className="mt-1 text-sm text-slate-500">Everyone who can be emailed (not paid, not unsubscribed), by the month their booking was made and the group they are in.</p>
        <div className="mt-2 overflow-x-auto">
          <table className="w-full text-sm" aria-label="Audience by month">
            <thead>
              <tr className="text-left text-xs uppercase tracking-wide text-slate-500">
                <th scope="col" className="py-2 pr-4 font-semibold">Month</th>
                {SEGMENTS.map((g) => <th key={g.key} scope="col" className="py-2 pr-4 text-right font-semibold">{g.label}</th>)}
                <th scope="col" className="py-2 pr-4 text-right font-semibold">Emailed</th>
                <th scope="col" className="py-2 text-right font-semibold">Waiting</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 tabular-nums">
              {data.months.map((m) => (
                <tr key={m.key}>
                  <th scope="row" className="py-2 pr-4 text-left font-medium text-slate-800">{monthName(m.key)}</th>
                  {SEGMENTS.map((g) => <td key={g.key} className="py-2 pr-4 text-right">{nice(m[g.key])}</td>)}
                  <td className="py-2 pr-4 text-right">{nice(m.handled)}</td>
                  <td className="py-2 text-right">{nice(m.waiting)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-3 text-xs text-slate-500">
          Left out: {nice(data.audience.skipped.paid)} booking rows from people who already paid, {nice(data.audience.skipped.unsubscribed)} unsubscribed, {nice(data.audience.skipped.badEmail)} with a bad email.
        </p>
      </section>
    </div>
  );
}
