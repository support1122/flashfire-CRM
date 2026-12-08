import { useEffect, useMemo, useRef, useState } from 'react';
import { AlertTriangle, ChevronLeft, ChevronRight, ClipboardList, FileWarning, Flag, Info, MailWarning, Search, X, Loader2, RefreshCw, UserX, ArrowRightLeft } from 'lucide-react';
import { useCrmAuth } from '../../auth/CrmAuthContext';
import { useAbsenceReports } from '../../api/absence';
import { useWarningLetters } from '../../api/warningLetter';
import { useDeductionSummary, useDeductions, useResolveDeduction, useWaiveDeductionsBatch, useReviewQueues } from '../../api/attendanceAdmin';
import type { Deduction } from '../../types/attendance';
import type { DeductionsMode } from '../../types/attendanceAdmin';
import AbsenceNotice from './AbsenceNotice';
import AbsenceReportsView from './AbsenceReportsView';
import WarningLettersView from './WarningLettersView';
import AttendanceReviewQueues from './AttendanceReviewQueues';
import MarkAbsentDialog from './MarkAbsentDialog';
import TransferMeetingsDialog from './TransferMeetingsDialog';
import DeductionEvidenceDrawer from './DeductionEvidenceDrawer';
import WaiveDialog from './WaiveDialog';
import { JoinDeviceChip } from './AttendanceCells';
import { PENDING_REPORTS, outcomeNotice } from './absenceHelpers';
import {
  AMOUNT_LABEL,
  RAISED_BY_LABEL,
  SOURCE_LABEL,
  markedByText,
  rowSource,
  rowOrigin,
  seenFacts,
  RULE_REASON_TITLE,
  CONTACT_LINE,
  RULES,
  STATUS_CHIP,
  currentMonthKey,
  deriveTotals,
  emptyRuleTotals,
  deriveTotalsByBda,
  dayRangeLabel,
  countsTowardsPay,
  isCrmAdminUser,
  monthLabel,
  shiftMonth,
  statusLabel,
  tierText,
  voidReasonText,
  DEFAULT_FILTERS,
  DATE_PRESET_LABEL,
  monthDayBounds,
  presetRange,
  type DatePreset,
  SORT_LABEL,
  applyLedgerFilters,
  countByStatus,
  hasActiveFilters,
  type LedgerFilters,
  type AmountFilter,
  type LedgerSort,
  type RaisedByFilter,
  type RuleFilter,
  type SourceFilter,
  type StatusFilter,
} from './deductionHelpers';
import { RULE_LABEL, fmtDayTime, fmtMeetingTime, fmtWeekdayDate, fmtWorkDay, formatInr } from './format';

type View = 'ledger' | 'queues' | 'absences' | 'warnings';

interface DialogState {
  kind: 'waive' | 'activate';
  deduction: Deduction;
  trigger: HTMLElement | null;
}

interface EvidenceState {
  deduction: Deduction;
  trigger: HTMLElement | null;
}

/** The trigger if it is still on the page, else the same row's Evidence button (a waived row loses its Waive button). */
function focusAfterClose(trigger: HTMLElement | null, deductionId: string) {
  return () =>
    trigger && trigger.isConnected
      ? trigger
      : (Array.from(document.querySelectorAll<HTMLElement>('[data-evidence-for]')).find(
          (el) => el.getAttribute('data-evidence-for') === deductionId,
        ) ?? null);
}

// ---------------------------------------------------------------------------
// Small pieces
// ---------------------------------------------------------------------------

function ModeBanner({ mode, admin }: { mode: DeductionsMode; admin: boolean }) {
  if (mode === 'live') return null;
  const body = admin
    ? mode === 'shadow'
      ? 'Shadow mode: rows are recorded for admins only. They are labelled Shadow, are not counted in any total and BDAs cannot see them.'
      : 'The deduction engine is switched off, so no rows are being created.'
    : 'These rules are being tested. Nothing below is deducted from your pay for now.';
  return (
    <div role="status" className="flex items-start gap-3 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-amber-950">
      <AlertTriangle size={18} className="mt-0.5 shrink-0 text-amber-600" aria-hidden="true" />
      <div>
        <p className="text-sm font-bold">Fines are not active yet</p>
        <p className="mt-0.5 text-sm text-amber-900">{body}</p>
      </div>
    </div>
  );
}

function PolicyDetails() {
  return (
    <details className="group rounded-xl border border-slate-200 bg-white">
      <summary className="flex cursor-pointer list-none items-center gap-2 rounded-xl px-4 py-3 text-sm font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-orange-500 [&::-webkit-details-marker]:hidden">
        <Info size={16} className="text-slate-500" aria-hidden="true" />
        How deductions work
        <ChevronRight size={16} className="ml-auto text-slate-400 transition-transform group-open:rotate-90" aria-hidden="true" />
      </summary>
      <div className="space-y-3 border-t border-slate-200 px-4 py-3 text-sm text-slate-700">
        <ul className="list-disc space-y-1.5 pl-5">
          <li>
            <strong>Missed meeting:</strong> {formatInr(500)} each, however many in a month. (Meetings before 22 Oct 2026 were {formatInr(500)} for the
            first 5 misses of a month and {formatInr(1000)} from the 6th, and those charges stay.) You
            are present if any signal reaches the server by one minute after the start: Mark Present in the CRM or the Meet page,
            the extension seeing you in the call, or Google Meet records.
          </li>
          <li>
            <strong>No-show not called:</strong> {formatInr(100)} when the client is a no-show and you placed no outbound call to them within 30
            minutes of the start.
          </li>
          <li>
            <strong>Status not updated:</strong> {formatInr(50)} when the booking is still marked scheduled 2 hours after the start.
          </li>
        </ul>
        <p>
          A day means the working day, which is the shift, not the calendar day. A shift that crosses midnight belongs to the day it began. The miss count restarts on the 1st of each month for the working day, so a shift that crosses midnight on the 1st counts in the month it began. An admin can waive any deduction with a written reason, and a waived one
          no longer counts. A deduction marked under review does not count until an admin decides.
        </p>
      </div>
    </details>
  );
}

function StatusChip({ status, admin }: { status: Deduction['status']; admin: boolean }) {
  return (
    <span className={`inline-flex whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] font-semibold ${STATUS_CHIP[status]}`}>
      {statusLabel(status, admin)}
    </span>
  );
}

function AmountCell({ d }: { d: Deduction }) {
  if (countsTowardsPay(d)) return <span className="font-bold text-slate-900">{formatInr(d.amountInr)}</span>;
  if (d.status === 'waived' || d.status === 'voided') {
    return (
      <span className="text-slate-400 line-through">
        {formatInr(d.amountInr)}
        <span className="sr-only"> ({d.status})</span>
      </span>
    );
  }
  return (
    <span className="text-slate-500">
      <span className="italic">{formatInr(d.amountInr)}</span>
      <span className="block text-[10px] font-normal not-italic text-slate-500">not counted</span>
    </span>
  );
}

/** Where the fine came from, when it is not the usual automatic Calendly rule. */
function OriginTags({ d, admin }: { d: Deduction; admin: boolean }) {
  const marked = markedByText(d, admin);
  const allocation = rowSource(d) === 'allocation';
  if (!marked && !allocation) return null;
  return (
    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1">
      {allocation && (
        <span className="inline-flex items-center rounded bg-violet-100 px-1.5 py-0.5 text-[11px] font-semibold text-violet-800">
          Lead Allocation
        </span>
      )}
      {marked && (
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-slate-600" data-testid="marked-by">
          <UserX size={11} aria-hidden="true" />
          {marked}
        </span>
      )}
    </div>
  );
}

/** The reason for the fine, in the row itself, so nobody has to open the drawer to learn why. */
function WhyNote({ d, admin }: { d: Deduction; admin: boolean }) {
  const facts = seenFacts(d);
  const manualReason = d.manualAbsent?.reason;
  const device = d.attendance?.joinDevice;
  if (facts.length === 0 && !manualReason) return null;
  const dead = d.status === 'waived' || d.status === 'voided';
  return (
    <div className="mt-1.5 max-w-md text-[11px] leading-snug text-slate-600" data-testid="why-note">
      <p className="font-semibold text-slate-700">
        Why: {rowOrigin(d) === 'manual' ? 'marked absent' : RULE_REASON_TITLE[d.rule]}
      </p>
      {manualReason && <p>{manualReason}</p>}
      {facts.map((f) => (
        <p key={f}>{f}</p>
      ))}
      {device && (
        <div className="mt-1">
          <JoinDeviceChip device={device} />
        </div>
      )}
      {!admin && !dead && <p className="mt-1 text-slate-500">{CONTACT_LINE}</p>}
    </div>
  );
}

function ResolutionNote({ d }: { d: Deduction }) {
  if (d.status === 'waived') {
    return (
      <p className="mt-1 max-w-md text-[11px] leading-snug text-slate-500">
        Waived by <span className="font-medium text-slate-700">{d.waivedByName || d.waivedBy || 'an admin'}</span>
        {d.waivedAt ? `, ${fmtDayTime(d.waivedAt)}` : ''}. Reason: {d.waiverReason || 'none recorded'}
      </p>
    );
  }
  if (d.status === 'voided') {
    return (
      <p className="mt-1 max-w-md text-[11px] leading-snug text-slate-500">
        Voided{d.voidedAt ? `, ${fmtDayTime(d.voidedAt)}` : ''}. {voidReasonText(d.voidReason)}
      </p>
    );
  }
  return null;
}

function TotalsCards({
  totals,
  underReview,
  admin,
  filtered,
  rangeText,
}: {
  totals: ReturnType<typeof deriveTotals>;
  underReview: number;
  admin: boolean;
  filtered: boolean;
  /** "12 Oct to 20 Oct" while a meeting date range is applied, else null for the whole month. */
  rangeText: string | null;
}) {
  const label = admin
    ? `${filtered ? 'Active for this BDA' : 'Active, all BDAs'}${rangeText ? `, ${rangeText}` : ''}`
    : rangeText
      ? `Deducted, ${rangeText}`
      : 'Deducted this month';
  return (
    <section aria-label="Totals" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div className="col-span-2 rounded-xl border border-slate-200 bg-white px-4 py-3 lg:col-span-1">
        <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{label}</p>
        <p className="mt-1 text-2xl font-extrabold tabular-nums text-slate-900" data-testid="total-active">
          {formatInr(totals.activeAmountInr)}
        </p>
        <p className="mt-0.5 text-xs text-slate-500">
          {underReview > 0
            ? `${underReview} under review, not counted`
            : 'Active deductions only'}
        </p>
      </div>
      {RULES.map((rule) => (
        <div key={rule} className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">{RULE_LABEL[rule]}</p>
          <p className="mt-1 text-xl font-bold tabular-nums text-slate-900" data-testid={`total-${rule}`}>
            {formatInr(totals.byRule[rule].amountInr)}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {totals.byRule[rule].count} {totals.byRule[rule].count === 1 ? 'deduction' : 'deductions'}
          </p>
        </div>
      ))}
    </section>
  );
}

// ---------------------------------------------------------------------------
// Main view
// ---------------------------------------------------------------------------

export default function DeductionsView() {
  const { user, token } = useCrmAuth();
  const admin = isCrmAdminUser(user);
  const [view, setView] = useState<View>('ledger');
  const [month, setMonth] = useState(() => currentMonthKey());
  const [bdaEmail, setBdaEmail] = useState('');
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [evidence, setEvidence] = useState<EvidenceState | null>(null);
  const [transfer, setTransfer] = useState<{ bdaEmail: string; trigger: HTMLElement | null } | null>(null);
  const [filters, setFilters] = useState<LedgerFilters>(DEFAULT_FILTERS);
  const [absenceDialog, setAbsenceDialog] = useState<{ trigger: HTMLElement | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  // Bulk waive: ids ticked in the table, and whether the shared reason dialog is open.
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [bulkOpen, setBulkOpen] = useState<{ trigger: HTMLElement | null } | null>(null);
  const selectAllRef = useRef<HTMLInputElement>(null);

  const thisMonth = currentMonthKey();
  // A date range belongs to one month: the ledger is fetched a month at a time.
  useEffect(() => {
    setFilters((f) => (f.from || f.to ? { ...f, from: '', to: '' } : f));
  }, [month]);
  const bounds = monthDayBounds(month);
  const query = useDeductions(token, month, admin ? bdaEmail : '');
  const summary = useDeductionSummary(token, month, admin);
  const queues = useReviewQueues(token, admin);
  const resolve = useResolveDeduction(token);
  // Same request as the review queue, so the badge costs nothing extra. For a BDA it is their own pending reports.
  const pendingReports = useAbsenceReports(token, PENDING_REPORTS, { poll: true });
  const pendingReportCount = pendingReports.data?.pendingCount ?? pendingReports.data?.reports.length ?? 0;
  // Same request as the Warning letters tab, so the badge costs nothing extra. Only admins have a draft count.
  const warnings = useWarningLetters(token, '', { enabled: admin });
  const draftLetterCount = admin ? (warnings.data?.draftCount ?? 0) : 0;

  const data = query.data;
  // `rows` is the whole month as the server sent it (totals and counts come from it). `visibleRows` is what the
  // filters and the sort choose to show in the table.
  const rows = useMemo(() => data?.rows ?? [], [data]);
  const visibleRows = useMemo(() => applyLedgerFilters(rows, filters), [rows, filters]);
  const statusCounts = useMemo(() => countByStatus(rows), [rows]);
  const filtered = hasActiveFilters(filters);
  const waiveBatch = useWaiveDeductionsBatch(token);
  // Only rows an admin can still waive. The server takes at most 100 at a time.
  const WAIVE_BATCH_MAX = 100;
  const waivable = useMemo(() => (admin ? visibleRows.filter((d) => d.status === 'active' || d.status === 'needs_review') : []), [admin, visibleRows]);
  const selectedRows = useMemo(() => waivable.filter((d) => selected.has(d.deductionId)), [waivable, selected]);
  const allSelected = waivable.length > 0 && selectedRows.length === Math.min(waivable.length, WAIVE_BATCH_MAX);
  // A changed month, BDA or filter changes which rows are on screen, so a stale tick must never be waived by mistake.
  useEffect(() => {
    setSelected(new Set());
  }, [month, bdaEmail, filters]);
  useEffect(() => {
    if (selectAllRef.current) selectAllRef.current.indeterminate = selectedRows.length > 0 && !allSelected;
  }, [selectedRows.length, allSelected]);

  function toggleOne(id: string) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else if (next.size < WAIVE_BATCH_MAX) next.add(id);
      return next;
    });
  }
  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(waivable.slice(0, WAIVE_BATCH_MAX).map((d) => d.deductionId)));
  }
  async function submitBulk(reason: string) {
    const ids = selectedRows.map((d) => d.deductionId);
    const res = await waiveBatch.mutateAsync({ deductionIds: ids, reason });
    if (res.succeeded === 0) {
      throw new Error(res.results.map((r) => (r.ok ? '' : r.error.message)).filter(Boolean)[0] ?? 'Nothing was waived.');
    }
    setSelected(new Set());
    setNotice(
      res.failed === 0
        ? `Waived ${res.succeeded} ${res.succeeded === 1 ? 'deduction' : 'deductions'}.`
        : `Waived ${res.succeeded}. ${res.failed} could not be waived (already resolved by someone else).`,
    );
  }

  // A meeting date range changes the cards and the per-BDA table so they add up to what the range shows. The other
  // filters (status, rule, search...) only narrow the table: the cards stay a clean month or range figure.
  const ranged = filters.from !== '' || filters.to !== '';
  const rangeRows = useMemo(
    () => (ranged ? applyLedgerFilters(rows, { ...DEFAULT_FILTERS, from: filters.from, to: filters.to }) : rows),
    [ranged, rows, filters.from, filters.to]
  );
  const rangeText = ranged ? dayRangeLabel(filters.from, filters.to) : monthLabel(month);

  const totals = useMemo(() => {
    const derived = deriveTotals(rangeRows);
    if (ranged || !data?.totals) return derived;
    return {
      activeAmountInr: data.totals.activeAmountInr,
      byRule: { ...derived.byRule, ...data.totals.byRule },
    };
  }, [data, rangeRows, ranged]);

  const underReview = rows.filter((r) => r.status === 'needs_review').length;
  const queueCount = queues.data
    ? queues.data.needsReview.length +
      queues.data.markedNeverJoined.length +
      queues.data.stuckStatus.length +
      queues.data.needsReassignment.length
    : 0;
  const bdaOptions = useMemo(() => {
    const list = summary.data?.perBda ?? [];
    if (!ranged) return list;
    const byBda = deriveTotalsByBda(rangeRows);
    return list.map((b) => {
      const t = byBda.get(b.bdaEmail);
      return { ...b, byRule: t?.byRule ?? emptyRuleTotals(), activeAmountInr: t?.activeAmountInr ?? 0 };
    });
  }, [summary.data, ranged, rangeRows]);

  const dialogSubject = dialog && {
    heading: `${RULE_LABEL[dialog.deduction.rule]}, ${formatInr(dialog.deduction.amountInr)}`,
    details: [
      dialog.deduction.clientName,
      ...(admin && dialog.deduction.bdaName ? [dialog.deduction.bdaName] : []),
      fmtDayTime(dialog.deduction.evidence.scheduledStart),
    ],
  };

  return (
    <div className="mx-auto w-full max-w-6xl space-y-5 px-4 py-6 sm:px-6 lg:px-10">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Deductions</h1>
          <p className="mt-1 text-sm text-slate-600">
            {admin
              ? 'Every deduction with the evidence behind it. Waive one with a written reason.'
              : 'Every deduction against you, with the evidence behind it.'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={(e) => setAbsenceDialog({ trigger: e.currentTarget })}
            className={`inline-flex items-center gap-2 rounded-lg px-3.5 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 ${
              admin
                ? 'bg-red-600 hover:bg-red-700 focus-visible:outline-red-600'
                : 'bg-slate-800 hover:bg-slate-900 focus-visible:outline-slate-800'
            }`}
          >
            <UserX size={15} aria-hidden="true" />
            {admin ? 'Mark absent' : 'Report a missed call'}
          </button>
          {admin && (
            <button
              type="button"
              onClick={(e) => setTransfer({ bdaEmail: bdaEmail, trigger: e.currentTarget })}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-300 bg-white px-3.5 py-2 text-sm font-semibold text-slate-800 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-800"
            >
              <ArrowRightLeft size={15} aria-hidden="true" />
              Transfer meetings
            </button>
          )}
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Month">
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, -1))}
            aria-label="Previous month"
            className="rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
          >
            <ChevronLeft size={16} aria-hidden="true" />
          </button>
          <p className="min-w-36 text-center text-sm font-semibold text-slate-900" aria-live="polite" data-testid="month-label">
            {monthLabel(month)}
          </p>
          <button
            type="button"
            onClick={() => setMonth((m) => shiftMonth(m, 1))}
            disabled={month >= thisMonth}
            aria-label="Next month"
            className="rounded-lg border border-slate-300 bg-white p-2 text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 disabled:cursor-not-allowed disabled:opacity-40"
          >
            <ChevronRight size={16} aria-hidden="true" />
          </button>
          {month !== thisMonth && (
            <button
              type="button"
              onClick={() => setMonth(thisMonth)}
              className="rounded-lg px-3 py-2 text-sm font-semibold text-orange-700 hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
            >
              This month
            </button>
          )}
        </div>
        </div>
      </header>

      <nav aria-label="Deductions sections" className="flex flex-wrap gap-x-1 border-b border-slate-200">
        {(
          [
            { id: 'ledger', label: 'Ledger', show: true },
            { id: 'queues', label: 'Review queues', show: admin },
            { id: 'absences', label: admin ? 'Absence reports' : 'My reports', show: true },
            { id: 'warnings', label: admin ? 'Warning letters' : 'My warnings', show: true },
          ] as const
        )
          .filter((item) => item.show)
          .map((item) => {
            const badge = item.id === 'queues' ? queueCount : item.id === 'absences' ? pendingReportCount : item.id === 'warnings' ? draftLetterCount : 0;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setView(item.id);
                  setNotice(null);
                }}
                aria-current={view === item.id ? 'page' : undefined}
                className={`-mb-px inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-2.5 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-orange-500 ${
                  view === item.id
                    ? 'border-orange-500 text-slate-900'
                    : 'border-transparent text-slate-500 hover:text-slate-800'
                }`}
              >
                {item.id === 'queues' && <ClipboardList size={15} aria-hidden="true" />}
                {item.id === 'absences' && <FileWarning size={15} aria-hidden="true" />}
                {item.id === 'warnings' && <MailWarning size={15} aria-hidden="true" />}
                {item.label}
                {badge > 0 && (
                  <span className="rounded-full bg-amber-500 px-1.5 py-0.5 text-[10px] font-bold leading-none text-white" data-testid={`badge-${item.id}`}>
                    {badge}
                    <span className="sr-only"> {item.id === 'queues' ? 'items waiting' : item.id === 'warnings' ? 'letters to review' : admin ? 'reports waiting for review' : 'reports pending review'}</span>
                  </span>
                )}
              </button>
            );
          })}
      </nav>

      <AbsenceNotice message={notice} onDismiss={() => setNotice(null)} />

      {admin && view === 'queues' ? (
        <AttendanceReviewQueues token={token} />
      ) : view === 'warnings' ? (
        <WarningLettersView token={token} admin={admin} onNotice={setNotice} />
      ) : view === 'absences' ? (
        <AbsenceReportsView token={token} admin={admin} month={month} onNotice={setNotice} />
      ) : (
        <>
          {data && !admin && <ModeBanner mode={data.mode} admin={admin} />}
          <PolicyDetails />

          {/* Once the ledger has rows the same filter lives inside the filter panel below; this copy stays for an empty month so a BDA with no rows can still be switched. */}
          {admin && rows.length === 0 && (
            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="deductions-bda-filter" className="text-sm font-semibold text-slate-700">
                BDA
              </label>
              <select
                id="deductions-bda-filter"
                value={bdaEmail}
                onChange={(e) => setBdaEmail(e.target.value)}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500"
              >
                <option value="">All BDAs</option>
                {bdaOptions.map((b) => (
                  <option key={b.bdaEmail} value={b.bdaEmail}>
                    {b.name || b.bdaEmail}
                  </option>
                ))}
              </select>
            </div>
          )}

          {query.isPending ? (
            <div role="status" aria-busy="true" className="space-y-3" data-testid="deductions-loading">
              <span className="sr-only">Loading deductions</span>
              <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                {[0, 1, 2, 3].map((i) => (
                  <div key={i} className="h-24 animate-pulse rounded-xl bg-slate-200/70" />
                ))}
              </div>
              <div className="h-64 animate-pulse rounded-xl bg-slate-200/70" />
            </div>
          ) : query.isError ? (
            <div role="alert" className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
              <div>
                <p className="text-sm font-bold text-red-900">Could not load deductions</p>
                <p className="mt-0.5 text-sm text-red-800">{query.error.message}</p>
              </div>
              <button
                type="button"
                onClick={() => query.refetch()}
                disabled={query.isFetching}
                className="inline-flex items-center gap-2 rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white hover:bg-red-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-700 disabled:opacity-60"
              >
                {query.isFetching ? <Loader2 size={14} className="animate-spin" aria-hidden="true" /> : <RefreshCw size={14} aria-hidden="true" />}
                Try again
              </button>
            </div>
          ) : (
            <>
              <TotalsCards totals={totals} underReview={underReview} admin={admin} filtered={Boolean(bdaEmail)} rangeText={ranged ? rangeText : null} />

              {admin && summary.isError && (
                <div role="alert" className="flex items-center justify-between gap-3 rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm text-rose-800">
                  <span>The per-BDA summary could not load, so the BDA filter is empty.</span>
                  <button
                    type="button"
                    onClick={() => summary.refetch()}
                    className="rounded-lg border border-rose-300 bg-white px-3 py-1 font-semibold hover:bg-rose-100"
                  >
                    Retry
                  </button>
                </div>
              )}

              {admin && !bdaEmail && bdaOptions.length > 0 && (
                <section aria-labelledby="per-bda-heading" className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                  <h2 id="per-bda-heading" className="border-b border-slate-200 px-4 py-3 text-sm font-bold text-slate-900">
                    Per BDA, {rangeText}
                  </h2>
                  <div className="relative overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
                      <tr>
                        <th scope="col" className="px-4 py-2">BDA</th>
                        {RULES.map((r) => (
                          <th key={r} scope="col" className="px-4 py-2 text-right">{RULE_LABEL[r]}</th>
                        ))}
                        <th scope="col" className="px-4 py-2 text-right">Active total</th>
                        <th scope="col" className="px-2 py-2"><span className="sr-only">Actions</span></th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bdaOptions.map((b) => (
                        <tr key={b.bdaEmail}>
                          <th scope="row" className="px-4 py-2 text-left font-medium text-slate-900">
                            <button
                              type="button"
                              onClick={() => setBdaEmail(b.bdaEmail)}
                              className="rounded text-left underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
                              aria-label={`Show only ${b.name || b.bdaEmail}`}
                            >
                              {b.name || b.bdaEmail}
                            </button>
                          </th>
                          {RULES.map((r) => {
                            const t = b.byRule?.[r];
                            return (
                              <td key={r} className="px-4 py-2 text-right tabular-nums text-slate-700">
                                {t && t.count > 0 ? (
                                  <>
                                    {formatInr(t.amountInr)}
                                    <span className="ml-1 text-xs text-slate-500">x{t.count}</span>
                                  </>
                                ) : (
                                  <span className="text-slate-400">-</span>
                                )}
                              </td>
                            );
                          })}
                          <td className="px-4 py-2 text-right font-bold tabular-nums text-slate-900">{formatInr(b.activeAmountInr)}</td>
                          <td className="px-2 py-2 text-right">
                            <button
                              type="button"
                              onClick={(e) => setTransfer({ bdaEmail: b.bdaEmail, trigger: e.currentTarget })}
                              aria-label={`Transfer meetings of ${b.name || b.bdaEmail}`}
                              title="Transfer this BDA's upcoming meetings"
                              className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500"
                            >
                              <ArrowRightLeft size={14} aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  </div>
                </section>
              )}

              <section aria-labelledby="ledger-heading" className="overflow-hidden rounded-xl border border-slate-200 bg-white">
                <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3">
                  <h2 id="ledger-heading" className="text-sm font-bold text-slate-900">
                    {monthLabel(month)}
                  </h2>
                  {query.isFetching && (
                    <span className="inline-flex items-center gap-1.5 text-xs text-slate-500" role="status">
                      <Loader2 size={12} className="animate-spin" aria-hidden="true" />
                      Refreshing
                    </span>
                  )}
                </div>

                {rows.length > 0 && (
                  <div className="space-y-2 border-b border-slate-200 bg-slate-50/60 px-4 py-3">
                    <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Quick filters">
                      {admin && (
                        <>
                          <button
                          type="button"
                          onClick={() => setFilters((f) => ({ ...f, status: f.status === 'needs_review' ? 'all' : 'needs_review' }))}
                          aria-pressed={filters.status === 'needs_review'}
                          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${
                            filters.status === 'needs_review'
                              ? 'border-amber-500 bg-amber-100 text-amber-900'
                              : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Flag size={12} aria-hidden="true" />
                          Needs review ({statusCounts.needs_review})
                        </button>
                        <button
                          type="button"
                          onClick={() => setView('absences')}
                          className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
                        >
                          <FileWarning size={12} aria-hidden="true" />
                          Pending reports ({pendingReportCount})
                        </button>
                        </>
                      )}
                      {month === thisMonth && (
                        <>
                          {admin && <span className="mx-1 h-4 w-px bg-slate-300" aria-hidden="true" />}
                          <span className="text-xs font-semibold text-slate-600">Meeting date</span>
                          {(Object.keys(DATE_PRESET_LABEL) as DatePreset[]).map((p) => {
                            const range = presetRange(p);
                            const on = filters.from === range.from && filters.to === range.to;
                            return (
                              <button
                                key={p}
                                type="button"
                                onClick={() => setFilters((f) => (on ? { ...f, from: '', to: '' } : { ...f, ...range }))}
                                aria-pressed={on}
                                className={`inline-flex items-center rounded-full border px-3 py-1 text-xs font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500 ${
                                  on ? 'border-orange-500 bg-orange-100 text-orange-900' : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                                }`}
                              >
                                {DATE_PRESET_LABEL[p]}
                              </button>
                            );
                          })}
                        </>
                      )}
                    </div>
                    <div role="search" aria-label="Filter deductions" className="flex flex-wrap items-end gap-3">
                      <div className="min-w-56 flex-1">
                        <label htmlFor="deductions-search" className="block text-xs font-semibold text-slate-600">
                          Search
                        </label>
                        <div className="relative mt-1">
                          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" aria-hidden="true" />
                          <input
                            id="deductions-search"
                            type="search"
                            value={filters.search}
                            onChange={(e) => setFilters((f) => ({ ...f, search: e.target.value }))}
                            placeholder={admin ? 'Client, BDA, booking id or reason' : 'Client, booking id or reason'}
                            autoComplete="off"
                            className="w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="deductions-status-filter" className="block text-xs font-semibold text-slate-600">
                          Status
                        </label>
                        <select
                          id="deductions-status-filter"
                          value={filters.status}
                          onChange={(e) => setFilters((f) => ({ ...f, status: e.target.value as StatusFilter }))}
                          className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500"
                        >
                          <option value="all">All statuses ({rows.length})</option>
                          {(['active', 'needs_review', 'waived', 'voided', ...(admin ? (['shadow'] as const) : [])] as const).map((st) => (
                            <option key={st} value={st}>
                              {statusLabel(st, admin)} ({statusCounts[st]})
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label htmlFor="deductions-rule-filter" className="block text-xs font-semibold text-slate-600">
                          Rule
                        </label>
                        <select
                          id="deductions-rule-filter"
                          value={filters.rule}
                          onChange={(e) => setFilters((f) => ({ ...f, rule: e.target.value as RuleFilter }))}
                          className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500"
                        >
                          <option value="all">All rules</option>
                          {RULES.map((r) => (
                            <option key={r} value={r}>
                              {RULE_LABEL[r]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div>
                        <label htmlFor="deductions-source-filter" className="block text-xs font-semibold text-slate-600">
                          Source
                        </label>
                        <select
                          id="deductions-source-filter"
                          value={filters.source}
                          onChange={(e) => setFilters((f) => ({ ...f, source: e.target.value as SourceFilter }))}
                          className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500"
                        >
                          <option value="all">All sources</option>
                          {(Object.keys(SOURCE_LABEL) as Array<keyof typeof SOURCE_LABEL>).map((k) => (
                            <option key={k} value={k}>
                              {SOURCE_LABEL[k]}
                            </option>
                          ))}
                        </select>
                      </div>

                      <div className="flex items-end gap-2">
                        <div>
                          <label htmlFor="deductions-from" className="block text-xs font-semibold text-slate-600">
                            From date
                          </label>
                          <input
                            id="deductions-from"
                            type="date"
                            value={filters.from}
                            min={bounds.first}
                            max={filters.to || bounds.last}
                            onChange={(e) => setFilters((f) => ({ ...f, from: e.target.value }))}
                            className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500"
                          />
                        </div>
                        <div>
                          <label htmlFor="deductions-to" className="block text-xs font-semibold text-slate-600">
                            To date
                          </label>
                          <input
                            id="deductions-to"
                            type="date"
                            value={filters.to}
                            min={filters.from || bounds.first}
                            max={bounds.last}
                            onChange={(e) => setFilters((f) => ({ ...f, to: e.target.value }))}
                            className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500"
                          />
                        </div>
                      </div>

                      {admin && (
                        <>
                          <div>
                            <label htmlFor="deductions-bda-filter-panel" className="block text-xs font-semibold text-slate-600">
                              BDA
                            </label>
                            <select
                              id="deductions-bda-filter-panel"
                              value={bdaEmail}
                              onChange={(e) => setBdaEmail(e.target.value)}
                              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500"
                            >
                              <option value="">All BDAs</option>
                              {bdaOptions.map((b) => (
                                <option key={b.bdaEmail} value={b.bdaEmail}>
                                  {b.name || b.bdaEmail}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label htmlFor="deductions-raised-filter" className="block text-xs font-semibold text-slate-600">
                              Raised by
                            </label>
                            <select
                              id="deductions-raised-filter"
                              value={filters.raisedBy}
                              onChange={(e) => setFilters((f) => ({ ...f, raisedBy: e.target.value as RaisedByFilter }))}
                              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500"
                            >
                              <option value="all">All</option>
                              {(Object.keys(RAISED_BY_LABEL) as Array<keyof typeof RAISED_BY_LABEL>).map((k) => (
                                <option key={k} value={k}>
                                  {RAISED_BY_LABEL[k]}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label htmlFor="deductions-amount-filter" className="block text-xs font-semibold text-slate-600">
                              Amount
                            </label>
                            <select
                              id="deductions-amount-filter"
                              value={filters.amount}
                              onChange={(e) => setFilters((f) => ({ ...f, amount: e.target.value as AmountFilter }))}
                              className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500"
                            >
                              <option value="all">All amounts</option>
                              {(Object.keys(AMOUNT_LABEL) as Array<keyof typeof AMOUNT_LABEL>).map((k) => (
                                <option key={k} value={k}>
                                  {AMOUNT_LABEL[k]}
                                </option>
                              ))}
                            </select>
                          </div>
                        </>
                      )}

                      <div>
                        <label htmlFor="deductions-sort" className="block text-xs font-semibold text-slate-600">
                          Sort
                        </label>
                        <select
                          id="deductions-sort"
                          value={filters.sort}
                          onChange={(e) => setFilters((f) => ({ ...f, sort: e.target.value as LedgerSort }))}
                          className="mt-1 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-orange-500"
                        >
                          {(Object.keys(SORT_LABEL) as LedgerSort[]).map((k) => (
                            <option key={k} value={k}>
                              {SORT_LABEL[k]}
                            </option>
                          ))}
                        </select>
                      </div>

                      {!admin && (
                        <label
                          htmlFor="deductions-counting"
                          className="flex cursor-pointer items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm font-medium text-slate-800 has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-offset-1 has-[:focus-visible]:outline-orange-500"
                        >
                          <input
                            id="deductions-counting"
                            type="checkbox"
                            checked={filters.countingOnly}
                            onChange={(e) => setFilters((f) => ({ ...f, countingOnly: e.target.checked }))}
                            className="accent-orange-600"
                          />
                          Counting toward pay
                        </label>
                      )}
                    </div>
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                      <p role="status" aria-live="polite" className="text-xs text-slate-600" data-testid="ledger-count">
                        Showing {visibleRows.length} of {rows.length}
                        {ranged ? `. The totals above cover ${rangeText}.` : filtered ? '. The totals above still cover the whole month.' : ''}
                      </p>
                      {filtered && (
                        <button
                          type="button"
                          onClick={() => setFilters((f) => ({ ...DEFAULT_FILTERS, sort: f.sort }))}
                          className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-semibold text-orange-700 hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
                        >
                          <X size={12} aria-hidden="true" />
                          Clear filters
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {rows.length === 0 ? (
                  <div className="px-4 py-12 text-center">
                    <p className="text-sm font-semibold text-slate-800">
                      {admin && bdaEmail ? 'No deductions for this BDA' : 'No deductions'} in {monthLabel(month)}
                    </p>
                    <p className="mt-1 text-sm text-slate-500">
                      {data && data.mode !== 'live'
                        ? 'Fines are not active yet, so nothing is recorded for you.'
                        : 'Rows appear here as soon as a rule applies to one of your meetings.'}
                    </p>
                  </div>
                ) : visibleRows.length === 0 ? (
                  <div className="px-4 py-12 text-center" data-testid="ledger-no-match">
                    <p className="text-sm font-semibold text-slate-800">No deductions match these filters</p>
                    <button
                      type="button"
                      onClick={() => setFilters((f) => ({ ...DEFAULT_FILTERS, sort: f.sort }))}
                      className="mt-2 rounded-lg px-3 py-2 text-sm font-semibold text-orange-700 hover:bg-orange-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
                    >
                      Clear filters
                    </button>
                  </div>
                ) : (
                  <div className="relative overflow-x-auto">
                    {admin && selectedRows.length > 0 && (
                      <div role="region" aria-label="Bulk actions" className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 bg-orange-50 px-4 py-2.5 text-sm">
                        <p className="font-semibold text-slate-800" data-testid="bulk-count">
                          {selectedRows.length} selected
                          {waivable.length > WAIVE_BATCH_MAX && selectedRows.length === WAIVE_BATCH_MAX ? ` (the most you can waive at once is ${WAIVE_BATCH_MAX})` : ''}
                        </p>
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => setSelected(new Set())}
                            className="rounded-lg px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-orange-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
                          >
                            Clear
                          </button>
                          <button
                            type="button"
                            onClick={(e) => setBulkOpen({ trigger: e.currentTarget })}
                            className="rounded-lg bg-slate-800 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-800"
                          >
                            Waive {selectedRows.length} selected
                          </button>
                        </div>
                      </div>
                    )}
                    <table className="w-full text-sm">
                      <caption className="sr-only">Deductions for {monthLabel(month)}</caption>
                      <thead className="bg-slate-50 text-left text-xs font-semibold text-slate-600">
                        <tr>
                          {admin && (
                            <th scope="col" className="w-8 px-3 py-2.5">
                              <input
                                ref={selectAllRef}
                                type="checkbox"
                                checked={allSelected}
                                disabled={waivable.length === 0}
                                onChange={toggleAll}
                                aria-label={`Select all ${Math.min(waivable.length, WAIVE_BATCH_MAX)} deductions that can be waived`}
                                className="accent-orange-600"
                              />
                            </th>
                          )}
                          <th scope="col" className="min-w-60 px-3 py-2.5">Meeting</th>
                          <th scope="col" className="whitespace-nowrap px-3 py-2.5">Absent on</th>
                          {admin && <th scope="col" className="px-3 py-2.5">BDA</th>}
                          <th scope="col" className="px-3 py-2.5">Rule</th>
                          <th scope="col" className="px-3 py-2.5 text-right">Amount</th>
                          <th scope="col" className="px-3 py-2.5">Status</th>
                          <th scope="col" className="px-3 py-2.5 text-right">
                            <span className="sr-only">Actions</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {visibleRows.map((d) => {
                          const resolved = d.status === 'waived' || d.status === 'voided';
                          const tier = tierText(d);
                          const rowTone =
                            d.status === 'needs_review'
                              ? 'bg-amber-50/60'
                              : d.status === 'shadow'
                                ? 'bg-indigo-50/50'
                                : resolved
                                  ? 'bg-slate-50/70'
                                  : 'bg-white';
                          const when = fmtDayTime(d.evidence.scheduledStart);
                          return (
                            <tr key={d.deductionId} className={rowTone}>
                              {admin && (
                                <td className="px-3 py-3 align-top">
                                  {(d.status === 'active' || d.status === 'needs_review') && (
                                    <input
                                      type="checkbox"
                                      checked={selected.has(d.deductionId)}
                                      onChange={() => toggleOne(d.deductionId)}
                                      aria-label={`Select deduction for ${d.clientName}, ${when}`}
                                      className="mt-1 accent-orange-600"
                                    />
                                  )}
                                </td>
                              )}
                              <td className="min-w-60 px-3 py-3 align-top">
                                <p className={`font-medium ${resolved ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
                                  {d.clientName}
                                </p>
                                <OriginTags d={d} admin={admin} />
                                <WhyNote d={d} admin={admin} />
                                <ResolutionNote d={d} />
                              </td>
                              <td className="whitespace-nowrap px-3 py-3 align-top" data-testid="absent-on">
                                <p className={`font-semibold ${resolved ? 'text-slate-500 line-through' : 'text-slate-900'}`}>
                                  {d.workDay ? fmtWorkDay(d.workDay) : fmtWeekdayDate(d.evidence.scheduledStart)}
                                </p>
                                <p className="text-xs text-slate-500">{fmtMeetingTime(d.evidence.scheduledStart, d.workDay)}</p>
                              </td>
                              {admin && <td className="whitespace-nowrap px-3 py-3 align-top text-slate-700">{d.bdaName || d.bdaEmail}</td>}
                              <td className="min-w-36 px-3 py-3 align-top">
                                <p className={resolved ? 'text-slate-500 line-through' : 'text-slate-800'}>{RULE_LABEL[d.rule]}</p>
                                {tier && (
                                  <p className="text-xs text-slate-500" title={tier}>
                                    {tier.replace(' this month', '')}
                                  </p>
                                )}
                              </td>
                              <td className="whitespace-nowrap px-3 py-3 text-right align-top tabular-nums">
                                <AmountCell d={d} />
                              </td>
                              <td className="px-3 py-3 align-top">
                                <StatusChip status={d.status} admin={admin} />
                              </td>
                              <td className="min-w-40 px-3 py-3 text-right align-top">
                                <div className="ml-auto flex max-w-46 flex-wrap justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={(e) => setEvidence({ deduction: d, trigger: e.currentTarget })}
                                    data-evidence-for={d.deductionId}
                                    aria-label={`View evidence for ${d.clientName}, ${when}`}
                                    className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-orange-500"
                                  >
                                    Evidence
                                  </button>
                                  {admin && d.status === 'needs_review' && (
                                    <button
                                      type="button"
                                      onClick={(e) => setDialog({ kind: 'activate', deduction: d, trigger: e.currentTarget })}
                                      aria-label={`Activate deduction for ${d.clientName}, ${when}`}
                                      className="rounded-lg bg-red-600 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-red-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-600"
                                    >
                                      Activate
                                    </button>
                                  )}
                                  {admin && (d.status === 'active' || d.status === 'needs_review') && (
                                    <button
                                      type="button"
                                      onClick={(e) => setDialog({ kind: 'waive', deduction: d, trigger: e.currentTarget })}
                                      aria-label={`Waive deduction for ${d.clientName}, ${when}`}
                                      className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-800"
                                    >
                                      Waive
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </section>
            </>
          )}
        </>
      )}

      {evidence && (
        <DeductionEvidenceDrawer
          deduction={evidence.deduction}
          admin={admin}
          returnFocusTo={focusAfterClose(evidence.trigger, evidence.deduction.deductionId)}
          onClose={() => setEvidence(null)}
        />
      )}
      {absenceDialog && (
        <MarkAbsentDialog
          token={token}
          admin={admin}
          defaultBdaEmail={bdaEmail}
          returnFocusTo={absenceDialog.trigger}
          onClose={() => setAbsenceDialog(null)}
          onDone={(outcome) => setNotice(outcomeNotice(outcome))}
        />
      )}
      {transfer && (
        <TransferMeetingsDialog
          token={token}
          defaultBdaEmail={transfer.bdaEmail}
          returnFocusTo={transfer.trigger}
          onClose={() => setTransfer(null)}
          onDone={setNotice}
        />
      )}
      {bulkOpen && (
        <WaiveDialog
          variant="waive"
          subject={{
            heading: `${selectedRows.length} ${selectedRows.length === 1 ? 'deduction' : 'deductions'}`,
            details: [...new Set(selectedRows.map((d) => d.bdaName || d.bdaEmail))],
          }}
          returnFocusTo={bulkOpen.trigger}
          onSubmit={submitBulk}
          onClose={() => setBulkOpen(null)}
        />
      )}
      {dialog && dialogSubject && (
        <WaiveDialog
          variant={dialog.kind}
          subject={dialogSubject}
          returnFocusTo={focusAfterClose(dialog.trigger, dialog.deduction.deductionId)}
          onSubmit={(reason) => resolve(dialog.deduction, dialog.kind, reason)}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
