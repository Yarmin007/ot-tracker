"use client";

import { InstallApp } from '@/components/InstallApp';
import Link from 'next/link';
import { markSheetOpenedFromApp } from '@/lib/sheetNav';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { DeleteFailedModal, DeleteSlipButton } from '@/components/DeleteSubmitButton';
import { ModalShell } from '@/components/DashboardControls';
import { SlipForm } from '@/components/SlipForm';
import { createSlip, deleteSlip, sendForApproval, updateSlip } from '@/app/[locale]/(app)/dashboard/actions';
import { buzz } from '@/lib/haptics';
import {
  DAY_KEYS,
  MONTH_KEYS,
  getPeriodId,
  getPeriodRange,
  isValidPeriodId,
  otTotals,
  parseDateOnly,
  slipBreakdown,
  breakdownAll,
  sheetSlips,
  splitMinutes,
} from '@/lib/ot';
import { Duration } from '@/components/Duration';
import { useCountUp } from '@/lib/useCountUp';
import { HelloHeader } from '@/components/HelloHeader';

export type DashboardSlip = {
  id: string;
  date: string;
  start_time: string;
  end_time: string;
  total_hours: number | string;
  reason: string | null;
  is_holiday?: boolean | null;
  /** Draft (not sent), Pending (sent, waiting for the supervisor), Approved, or Rejected (sent back). */
  status?: string | null;
};

const STATUSES = ['Draft', 'Pending', 'Approved', 'Rejected'] as const;
const statusOf = (status?: string | null) => (STATUSES as readonly string[]).includes(status ?? '') ? (status as (typeof STATUSES)[number]) : 'Draft';

/** How long "Undo" is offered after deleting an entry. */
const UNDO_MS = 5000;

const closeIcon = (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
);

const eyeIcon = (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" /><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" /></svg>
);

export function DashboardClient({
  locale,
  slips: serverSlips,
  currentPeriodId,
  today,
  holidays = [],
  supervisor = null,
  firstName = '',
  lockedPeriods = [],
}: {
  locale: string;
  slips: DashboardSlip[];
  /** Who checks this person's overtime (null: not chosen yet). */
  supervisor?: { name: string } | null;
  /** For the greeting. */
  firstName?: string;
  /** Sheets the office has approved (e.g. "2026-12"): nothing on them can be added, changed or sent. */
  lockedPeriods?: string[];
  currentPeriodId: string;
  /** School holidays set by the admin. */
  holidays?: { date: string; name: string }[];
  /** Today in the Maldives (YYYY-MM-DD), for the 15th-of-the-month reminder. */
  today?: string;
}) {
  const t = useTranslations('Overtime');
  const tr = useTranslations('Reminder');
  const isSubmissionDay = !!today && today.endsWith('-15');
  // The last few days before the 15th: count down to the submission day.
  const dayOfMonth = today ? Number(today.slice(8, 10)) : 0;
  const daysToSubmit = dayOfMonth >= 11 && dayOfMonth < 15 ? 15 - dayOfMonth : 0;
  const searchParams = useSearchParams();
  const [notice, setNotice] = useState<string | null>(null);
  // Deleting: the entry disappears at once and "Undo" is offered for a few
  // seconds; only then is it deleted on the server. If that fails, it comes back.
  const [removing, setRemoving] = useState<ReadonlySet<string>>(new Set());
  const [deleteFailed, setDeleteFailed] = useState(false);
  const [undoable, setUndoable] = useState<string | null>(null);
  const pendingDelete = useRef<{ id: string; timer: number } | null>(null);
  const markRemoving = (id: string, on: boolean) =>
    setRemoving((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const commitDelete = (id: string) => {
    const restore = () => {
      markRemoving(id, false);
      setDeleteFailed(true);
    };
    deleteSlip(id)
      .then((r) => !r.ok && restore())
      .catch(restore); // offline / server unreachable
  };
  /** Send a waiting delete now (another delete, leaving the screen, app hidden). */
  const flushDelete = () => {
    const p = pendingDelete.current;
    if (!p) return;
    window.clearTimeout(p.timer);
    pendingDelete.current = null;
    setUndoable(null);
    commitDelete(p.id);
  };
  // A deleted entry shrinks away for a moment before it's taken off the list.
  const [leaving, setLeaving] = useState<ReadonlySet<string>>(new Set());
  const leaveTimer = useRef(0);
  const setLeavingId = (id: string, on: boolean) =>
    setLeaving((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  const requestDelete = (id: string) => {
    flushDelete();
    buzz();
    setLeavingId(id, true);
    window.clearTimeout(leaveTimer.current);
    leaveTimer.current = window.setTimeout(() => {
      markRemoving(id, true);
      setLeavingId(id, false);
    }, 220);
    const timer = window.setTimeout(() => {
      pendingDelete.current = null;
      setUndoable(null);
      commitDelete(id);
    }, UNDO_MS);
    pendingDelete.current = { id, timer };
    setUndoable(id);
  };
  const undoDelete = () => {
    const p = pendingDelete.current;
    if (!p) return;
    window.clearTimeout(p.timer);
    window.clearTimeout(leaveTimer.current);
    pendingDelete.current = null;
    setUndoable(null);
    setLeavingId(p.id, false);
    markRemoving(p.id, false);
  };
  // Don't lose a waiting delete when the app goes to the background or this screen closes.
  const flushRef = useRef(flushDelete);
  useEffect(() => {
    flushRef.current = flushDelete;
  });
  useEffect(() => {
    const onHide = () => document.visibilityState === 'hidden' && flushRef.current();
    document.addEventListener('visibilitychange', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onHide);
      flushRef.current();
    };
  }, []);
  const slips = useMemo(
    () => (removing.size ? serverSlips.filter((s) => !removing.has(s.id)) : serverSlips),
    [serverSlips, removing],
  );

  // UI state lives in the URL but is changed with the History API: no server round trip.
  // Reads the live URL (not the render's searchParams) so it is right even
  // straight after a history.back().
  const setParams = (updates: Record<string, string | null>, mode: 'push' | 'replace' = 'push', state: object | null = null) => {
    const params = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(updates)) {
      if (value === null) params.delete(key);
      else params.set(key, value);
    }
    const url = `?${params.toString()}`;
    if (mode === 'push') window.history.pushState(state, '', url);
    else window.history.replaceState(state, '', url);
  };
  // The add/edit window gets its own history entry, so the phone's Back
  // gesture closes it. Closing it any other way steps back over that entry
  // (instead of leaving a duplicate that makes the next Back do nothing).
  const openModal = (updates: Record<string, string | null>) => setParams(updates, 'push', { otModal: true });
  const closeModal = (then: Record<string, string | null> = {}) => {
    if ((window.history.state as { otModal?: boolean } | null)?.otModal) {
      if (Object.keys(then).length) window.addEventListener('popstate', () => setParams(then, 'replace'), { once: true });
      window.history.back();
    } else {
      setParams({ modal: null, editId: null, ...then }, 'replace');
    }
  };

  const periodLabel = (periodId: string) => {
    const { year, month, prevYear, prevMonth } = getPeriodRange(periodId);
    const prev = t(`months.${MONTH_KEYS[prevMonth]}`);
    const cur = t(`months.${MONTH_KEYS[month]}`);
    if (prevYear === year && String(year) === currentPeriodId.slice(0, 4)) {
      return locale === 'dv' ? `${prev} 16 – ${cur} 15` : `16 ${prev} – 15 ${cur}`;
    }
    if (prevYear === year) {
      return locale === 'dv' ? `${prev} 16 – ${cur} 15، ${year}` : `16 ${prev} – 15 ${cur} ${year}`;
    }
    return locale === 'dv' ? `${prevYear} ${prev} 16 – ${year} ${cur} 15` : `16 ${prev} ${prevYear} – 15 ${cur} ${year}`;
  };

  const requested = searchParams.get('period');
  const activePeriodId = isValidPeriodId(requested) ? requested : currentPeriodId;

  const { periods, activeSlips } = useMemo(() => {
    const ids = new Set<string>([currentPeriodId, activePeriodId]);
    slips.forEach((s) => ids.add(getPeriodId(s.date)));
    return {
      periods: [...ids].sort((a, b) => b.localeCompare(a)),
      activeSlips: slips.filter((s) => getPeriodId(s.date) === activePeriodId),
    };
  }, [slips, currentPeriodId, activePeriodId]);

  // Entries the LT sent back don't count (until they're edited and sent again).
  const activeCounted = useMemo(() => activeSlips.filter((s) => s.status !== 'Rejected'), [activeSlips]);
  const totals = otTotals(activeCounted);
  // Each day's base hours (2h, 6h on Saturday) are shared by that day's entries (in time order).
  const breakdowns = useMemo(() => breakdownAll(slips.filter((s) => s.status !== 'Rejected')), [slips]);
  // Entries that go on the printed sheet (a Saturday under 6 hours is left off).
  const onSheet = useMemo(() => new Set(sheetSlips(activeCounted, breakdowns)), [activeCounted, breakdowns]);
  const hasSheet = onSheet.size > 0;

  // Entries not sent yet (any month): sent to the supervisor in one go.
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);
  // After sending, the card lifts away (only the entries just sent) and "Sent ✓" pops up.
  const [sentIds, setSentIds] = useState<ReadonlySet<string>>(new Set());
  const [sentNote, setSentNote] = useState<string | null>(null);
  const send = async () => {
    setSending(true);
    setSendError(null);
    buzz();
    const ids = slips.filter((s) => statusOf(s.status) === 'Draft').map((s) => s.id);
    const r = await sendForApproval();
    if (!r.ok) {
      setSendError(r.error === 'noSupervisor' ? t('chooseSupervisorFirst') : t('sendFailed'));
      router.refresh();
    } else {
      setSentIds(new Set(ids));
      setSentNote(supervisor?.name ? t('sentTo', { name: supervisor.name }) : t('sent'));
      window.setTimeout(() => setSentNote(null), 2800);
      window.setTimeout(() => router.refresh(), 350);
    }
    setSending(false);
  };

  // Shortcuts for the add form: most recent times and reasons.
  const recentReasons = useMemo(() => {
    const seen = new Set<string>();
    for (const s of slips) {
      const r = (s.reason ?? '').trim();
      if (r && !seen.has(r)) seen.add(r);
      if (seen.size >= 5) break;
    }
    return [...seen];
  }, [slips]);
  const lastSlip = slips[0];
  const defaultTimes = lastSlip ? { start: lastSlip.start_time.slice(0, 5), end: lastSlip.end_time.slice(0, 5) } : undefined;
  const modal = searchParams.get('modal');
  const slipToEdit = modal === 'edit' ? slips.find((s) => s.id === searchParams.get('editId')) : undefined;

  const afterSave = (periodId: string, warning?: string) => {
    buzz();
    setNotice(warning ?? null);
    closeModal(periodId === activePeriodId ? {} : { period: periodId });
  };

  // To do (any month): entries sent back, and entries not sent yet.
  // Entries on sheets the office has approved are kept as they are.
  const closed = (s: DashboardSlip) => lockedPeriods.includes(getPeriodId(s.date));
  // Approved by the supervisor, or on an approved sheet: can be looked at, not changed.
  const readOnly = (s: DashboardSlip) => closed(s) || statusOf(s.status) === 'Approved';
  const rejected = slips.filter((s) => statusOf(s.status) === 'Rejected' && !closed(s));
  const draftList = slips.filter((s) => statusOf(s.status) === 'Draft' && !closed(s));
  // Never sent or sent back, on an approved sheet: can only be deleted now.
  const stuck = slips.filter((s) => (statusOf(s.status) === 'Draft' || statusOf(s.status) === 'Rejected') && closed(s));
  // This sheet: waiting for the supervisor, and approved.
  const waiting = activeSlips.filter((s) => statusOf(s.status) === 'Pending');
  const approved = activeSlips.filter((s) => statusOf(s.status) === 'Approved');
  const otOf = (s: DashboardSlip) => (breakdowns.get(s) ?? slipBreakdown(s)).otMinutes;
  const approvedMinutes = approved.reduce((n, s) => n + otOf(s), 0);
  const waitingMinutes = waiting.reduce((n, s) => n + otOf(s), 0);
  const shownTotal = useCountUp(totals.total);
  const shownWorking = useCountUp(totals.working);
  const shownHoliday = useCountUp(totals.holiday);
  const shownApproved = useCountUp(approvedMinutes);
  const draftsLeaving = draftList.length > 0 && draftList.every((s) => sentIds.has(s.id));
  /** Place in the "rise in" queue. */
  const queue = (i: number) => ({ '--i': i }) as React.CSSProperties;

  /** Overtime as "3:30". */
  const hhmm = (minutes: number) => {
    const { h, m } = splitMinutes(Math.max(0, Math.round(minutes)));
    return `${h}:${String(m).padStart(2, '0')}`;
  };

  /**
   * One entry: date, what was done, its time, and overtime. Tapping it opens it
   * for editing (delete is in there too). `tone` matches the card it sits on.
   */
  const entry = (slip: DashboardSlip, tone: 'plain' | 'red' | 'pink' = 'plain', still = false) => {
    const b = breakdowns.get(slip) ?? slipBreakdown(slip);
    const { day, month, weekday } = parseDateOnly(slip.date);
    const otherSheet = getPeriodId(slip.date) !== activePeriodId;
    const red = tone === 'red';
    // `still`: shown as it is (no tapping), e.g. inside the closed-sheet view.
    const Tag = still ? 'div' : 'button';
    return (
      <Tag
        {...(still ? {} : { type: 'button' as const, onClick: () => openModal({ modal: 'edit', editId: slip.id }), 'aria-label': `${t('edit')}: ${slip.reason ?? ''}` })}
        className={`w-full flex items-center gap-3 text-start ${still ? 'rounded-xl border border-gray-200 px-3 py-3' : 'cursor-pointer transition active:scale-[0.985]'} ${
          still ? '' : tone === 'plain' ? 'px-4 py-3 hover:bg-gray-50' : `rounded-xl px-2.5 py-2 ${red ? 'bg-white/10 hover:bg-white/15' : 'bg-red-50/70 hover:bg-red-50'}`
        }`}
      >
        <span className={`shrink-0 w-13 text-center rounded-xl py-1 ${red ? 'bg-white/15' : b.holiday ? 'bg-amber-50 text-amber-800' : 'bg-gray-100 text-gray-900'}`}>
          <span className="block text-lg font-extrabold leading-tight">{day}</span>
          <span className={`block text-[10.5px] font-semibold truncate px-0.5 ${red ? 'text-white/75' : 'text-gray-500'}`}>{t(`daysShort.${DAY_KEYS[weekday]}`)}</span>
        </span>
        <span className="flex-1 min-w-0">
          <span className={`block font-bold leading-snug truncate ${red ? '' : 'text-gray-900'}`}>{slip.reason}</span>
          {tone === 'plain' && (
            <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs font-semibold text-gray-500">
              {otherSheet && <span>{t(`months.${MONTH_KEYS[month]}`)} ·</span>}
              <span dir="ltr" className="tabular-nums">{slip.start_time.slice(0, 5)}–{slip.end_time.slice(0, 5)}</span>
              {b.holiday && <span>· {t('holidayBadge')}</span>}
              {!otherSheet && slip.status !== 'Rejected' && !onSheet.has(slip) && <span>· {t('notOnSheet')}</span>}
              {!b.otMinutes && <span>· {t('firstHoursNote')}</span>}
            </span>
          )}
          {tone !== 'plain' && otherSheet && <span className={`block text-xs font-semibold ${red ? 'text-white/75' : 'text-gray-500'}`}>{t(`months.${MONTH_KEYS[month]}`)}</span>}
        </span>
        <span dir="ltr" className={`shrink-0 text-base font-extrabold tabular-nums ${red ? '' : b.otMinutes ? 'text-gray-900' : 'text-gray-400'}`}>{hhmm(b.otMinutes)}</span>
      </Tag>
    );
  };

  /** "Waiting" / "Approved": a dot, the title, the total, then the entries. */
  const group = (titleKey: string, dot: string, list: DashboardSlip[], i: number) => (
    <section className="home-in bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden" style={queue(i)}>
      <h2 className="flex items-center gap-2 px-4 py-3 border-b border-gray-100 font-bold text-gray-900">
        <span className={`w-2.5 h-2.5 rounded-full shrink-0 ${dot}`} aria-hidden="true" />
        <span className="flex-1 min-w-0">{t(titleKey)}</span>
        <span dir="ltr" className="shrink-0 font-extrabold tabular-nums">{hhmm(list.reduce((n, s) => n + otOf(s), 0))}</span>
      </h2>
      <ul className="divide-y divide-gray-100">{list.map((s, i) => <li key={s.id} className={leaving.has(s.id) ? 'row-out' : 'row-in'} style={queue(i)}>{entry(s)}</li>)}</ul>
    </section>
  );

  /** "View sheet" (greyed out when this month has nothing for the sheet). */
  const viewSheet = (size: string) =>
    hasSheet ? (
      <Link
        href={`/${locale}/sheet?period=${activePeriodId}`}
        onClick={markSheetOpenedFromApp}
        className={`flex items-center justify-center gap-2 rounded-xl border-[1.5px] border-[#991525]/25 bg-white text-[#991525] font-bold hover:bg-[#991525]/5 ${size}`}
      >
        {eyeIcon}
        {t('viewSheet')}
      </Link>
    ) : (
      <span aria-disabled="true" className={`flex items-center justify-center gap-2 rounded-xl bg-gray-100 text-gray-400 font-bold cursor-not-allowed ${size}`}>
        {eyeIcon}
        {t('viewSheet')}
      </span>
    );

  return (
    <>
      {/* Hello, which sheet (tap to change), and when it closes */}
      <HelloHeader
        title={firstName ? t('hello', { name: firstName }) : t('claimedHours')}
        periods={periods}
        value={activePeriodId}
        onChange={(id) => setParams({ period: id })}
        labelOf={periodLabel}
        currentPeriodId={currentPeriodId}
        today={today ?? null}
        actions={
          <>
              <button
                type="button"
                onClick={() => openModal({ modal: 'add', editId: null })}
                className="flex items-center gap-2 bg-[#991525] text-white px-4 py-2.5 rounded-xl font-bold hover:bg-[#7a111e] cursor-pointer"
              >
                <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
                {t('addTitle')}
              </button>
            {viewSheet('px-4 py-2.5')}
          </>
        }
      />

      {isSubmissionDay && (
        <div role="status" className="print:hidden mb-6 rounded-2xl border border-[#991525]/20 bg-white shadow-sm p-4 flex flex-col sm:flex-row sm:items-center gap-3">
          <span className="flex items-center gap-3 flex-1">
            <span className="shrink-0 w-10 h-10 rounded-xl bg-[#991525] text-white flex items-center justify-center">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.4-1.4A2 2 0 0118 14.2V11a6 6 0 00-4-5.7V5a2 2 0 10-4 0v.3A6 6 0 006 11v3.2c0 .5-.2 1-.6 1.4L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" /></svg>
            </span>
            <span className="font-bold text-gray-900">{tr('banner')}</span>
          </span>
          <Link href={`/${locale}/sheet?period=${currentPeriodId}`} onClick={markSheetOpenedFromApp} className="shrink-0 text-center px-4 py-2.5 rounded-xl bg-[#991525] text-white text-sm font-bold hover:bg-[#7a111e]">
            {tr('bannerAction')}
          </Link>
        </div>
      )}

      {daysToSubmit > 0 && (
        <div role="status" className="print:hidden mb-6 rounded-2xl border border-amber-200 bg-amber-50 p-4 flex items-center gap-3">
          <span className="shrink-0 w-11 h-11 rounded-xl bg-amber-500 text-white flex flex-col items-center justify-center leading-none">
            <span className="text-lg font-extrabold">{daysToSubmit}</span>
          </span>
          <span className="flex-1 font-bold text-amber-900">{tr('daysLeft', { count: daysToSubmit })}</span>
          <Link href={`/${locale}/sheet?period=${currentPeriodId}`} onClick={markSheetOpenedFromApp} className="shrink-0 px-3.5 py-2 rounded-xl bg-white border border-amber-200 text-amber-900 text-sm font-bold hover:bg-amber-100">
            {tr('bannerAction')}
          </Link>
        </div>
      )}

      <div className="sm:hidden">
        <InstallApp variant="banner" />
      </div>

      {deleteFailed && <DeleteFailedModal onClose={() => setDeleteFailed(false)} />}

      {notice && (
        <div role="status" className="print:hidden mb-6 p-3 rounded-lg bg-amber-50 border border-amber-200 text-sm text-amber-800 font-medium flex justify-between gap-4">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} aria-label={t('close')} className="text-amber-600 hover:text-amber-900 cursor-pointer">{closeIcon}</button>
        </div>
      )}

      <div key={activePeriodId} className="print:hidden grid grid-cols-1 lg:grid-cols-2 gap-x-6 items-start mb-8">
        {/* ---- To do (phones: after the summary) ---- */}
        <div className="flex flex-col gap-3 min-w-0 order-2 lg:order-1">
          <h2 className="hidden lg:block px-1 text-sm font-bold text-gray-500">{t('toDo')}</h2>

          {rejected.length > 0 && (
            <section className="home-in bg-white rounded-2xl border-[1.5px] border-red-300 p-4" style={queue(1)}>
              <h2 className="flex items-center gap-2 font-extrabold text-gray-900">
                <span className="dot-ping w-2.5 h-2.5 rounded-full bg-red-600 shrink-0" aria-hidden="true" />
                {t('sentBackTitle')} · {rejected.length}
              </h2>
              <p className="mt-0.5 mb-3 text-sm text-gray-500">{t('sentBackNote')}</p>
              <ul className="flex flex-col gap-3">
                {rejected.map((s, i) => (
                  <li key={s.id} className={leaving.has(s.id) ? 'row-out' : 'row-in'} style={queue(i)}>
                    {entry(s, 'pink')}
                    <div className="mt-2 grid grid-cols-2 gap-2">
                      <button type="button" onClick={() => openModal({ modal: 'edit', editId: s.id })} className="py-2.5 rounded-xl border-[1.5px] border-[#991525]/25 bg-white text-[#991525] font-bold hover:bg-[#991525]/5 transition active:scale-[0.97] cursor-pointer">{t('edit')}</button>
                      <button type="button" onClick={() => requestDelete(s.id)} className="py-2.5 rounded-xl border-[1.5px] border-gray-200 bg-white text-gray-500 font-bold hover:bg-gray-50 transition active:scale-[0.97] cursor-pointer">{t('delete')}</button>
                    </div>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {draftList.length > 0 && (
            <section className={`${draftsLeaving ? 'card-out' : 'home-in'} rounded-2xl bg-[#991525] text-white p-4`} style={queue(2)}>
              <h2 className="font-extrabold">{t('statusDraft')} · {draftList.length}</h2>
              <p className="mt-0.5 mb-3 text-sm text-white/85">{t('notSentHint')}</p>
              <ul className="flex flex-col gap-2 mb-3">{draftList.map((s, i) => <li key={s.id} className={leaving.has(s.id) ? 'row-out' : 'row-in'} style={queue(i)}>{entry(s, 'red')}</li>)}</ul>
              {supervisor ? (
                <button
                  type="button"
                  onClick={send}
                  disabled={sending}
                  className="shine w-full flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#fdf301] text-[#4f0a13] text-base font-extrabold hover:brightness-95 transition active:scale-[0.98] disabled:opacity-60 cursor-pointer"
                >
                  {sending ? t('sending') : t('sendForApproval')}
                </button>
              ) : (
                <Link href={`/${locale}/settings`} className="block w-full text-center px-5 py-3 rounded-xl bg-white text-[#991525] text-base font-extrabold hover:bg-white/90">
                  {t('chooseSupervisor')}
                </Link>
              )}
              {sendError && <p role="alert" className="mt-2 text-sm font-semibold text-[#fdf301]">{sendError}</p>}
            </section>
          )}

          {stuck.length > 0 && (
            <section className="home-in bg-white rounded-2xl border border-dashed border-gray-300 p-4" style={queue(3)}>
              <h2 className="flex items-center gap-2 font-extrabold text-gray-700">
                <svg className="w-4.5 h-4.5 shrink-0 text-gray-400" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
                {t('closedSheetTitle')} · {stuck.length}
              </h2>
              <p className="mt-0.5 mb-3 text-sm text-gray-500">{t('closedSheetNote')}</p>
              <ul className="flex flex-col gap-2">
                {stuck.map((s, i) => (
                  <li key={s.id} className={leaving.has(s.id) ? 'row-out' : 'row-in'} style={queue(i)}>{entry(s, 'pink')}</li>
                ))}
              </ul>
            </section>
          )}

          {rejected.length === 0 && draftList.length === 0 && stuck.length === 0 && (
            <p className="home-in hidden lg:block bg-white rounded-2xl border border-gray-200 p-4 text-gray-500 font-semibold" style={queue(1)}>{slips.length ? t('allSent') : t('addFirst')}</p>
          )}
        </div>

        {/* ---- Summary (phones: first) ---- */}
        <div className="contents lg:flex lg:flex-col lg:gap-3 min-w-0 lg:order-2">
          <h2 className="hidden lg:block px-1 text-sm font-bold text-gray-500">{t('summary')}</h2>

          {/* Total and approved */}
          <section className="home-in order-1 mb-3 lg:mb-0 bg-white rounded-2xl border border-gray-200 p-4" style={queue(0)}>
           <div className="flex items-center gap-4">
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-gray-500">{t('thisSheet')}</p>
              <p className="text-4xl font-extrabold text-gray-900 leading-tight"><Duration minutes={shownTotal} unitClass="text-base text-gray-500 mx-1" /></p>
              <p className="text-sm text-gray-500">
                {t('workingShort')} <span dir="ltr" className="font-bold tabular-nums">{hhmm(shownWorking)}</span>
                {' · '}
                {t('holidayBadge')} <span dir="ltr" className="font-bold tabular-nums">{hhmm(shownHoliday)}</span>
              </p>
            </div>
            <div className="shrink-0 text-end">
              <p className="text-sm font-bold text-gray-500">{t('statusApproved')}</p>
              <p dir="ltr" className="text-2xl font-extrabold text-green-700 tabular-nums">{hhmm(shownApproved)}</p>
              <p className="text-xs text-gray-500">{t('ofTotal', { total: hhmm(totals.total) })}</p>
            </div>
           </div>
            {/* Approved and waiting, as part of the total */}
            {totals.total > 0 && (
              <div className="mt-3 h-1.5 rounded-full bg-gray-100 overflow-hidden" aria-hidden="true">
                <div className="grow-x h-full flex">
                  <span className="h-full bg-green-600" style={{ width: `${(100 * approvedMinutes) / totals.total}%` }} />
                  <span className="h-full bg-amber-400" style={{ width: `${(100 * waitingMinutes) / totals.total}%` }} />
                </div>
              </div>
            )}
          </section>

          <div className="order-3 flex flex-col gap-3 mt-3 lg:mt-0">
            {waiting.length > 0 && group('waitingGroup', 'bg-amber-500', waiting, 3)}
            {approved.length > 0 && group('statusApproved', 'bg-green-600', approved, 4)}

            {activeSlips.length === 0 && (
              <div className="home-in text-center py-10 px-4 bg-white rounded-2xl border border-dashed border-gray-300" style={queue(3)}>
                <h3 className="text-base font-bold text-gray-900 mb-1">{t('noSlips')}</h3>
                <p className="text-sm text-gray-500">{t('addFirst')}</p>
              </div>
            )}

            {/* Who checks it (only the office changes it once it's set) */}
            {(() => {
              const body = (
                <>
                  <span className="shrink-0 w-9 h-9 rounded-full bg-[#991525]/10 text-[#991525] flex items-center justify-center text-sm font-bold" aria-hidden="true">
                    {supervisor?.name ? supervisor.name.trim().charAt(0) : '?'}
                  </span>
                  <span className="flex-1 min-w-0">
                    <span className="block text-xs font-semibold text-gray-500">{t('supervisorLabel')}</span>
                    <span className="block font-bold text-gray-900 truncate">{supervisor ? supervisor.name || '—' : t('notChosen')}</span>
                  </span>
                  {!supervisor && <span className="shrink-0 text-sm font-bold text-[#991525]">{t('chooseSupervisor')}</span>}
                </>
              );
              const cls = 'home-in bg-white rounded-2xl border border-gray-200 p-4 flex items-center gap-3';
              return supervisor ? (
                <div className={cls} style={queue(5)}>{body}</div>
              ) : (
                <Link href={`/${locale}/settings`} className={`${cls} hover:bg-gray-50 transition active:scale-[0.99]`} style={queue(5)}>{body}</Link>
              );
            })()}

            {/* Phones: view the sheet at the end */}
            <div className="home-in md:hidden" style={queue(6)}>{viewSheet('w-full py-3')}</div>
          </div>
        </div>
      </div>

      {/* "Sent to ..." after sending */}
      {sentNote && (
        <div className="print:hidden fixed inset-x-0 z-50 px-4 flex justify-center bottom-[calc(5.75rem+env(safe-area-inset-bottom))] md:bottom-6 pointer-events-none">
          <div role="status" className="w-full max-w-sm rounded-2xl bg-gray-900 text-white shadow-xl px-4 py-3 flex items-center gap-3 animate-[sheet-up_.25s_ease-out]">
            <span className="pop shrink-0 w-8 h-8 rounded-full bg-green-500 text-white flex items-center justify-center" aria-hidden="true">
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={3} d="M5 13l4 4L19 7" /></svg>
            </span>
            <span className="text-sm font-bold">{sentNote}</span>
          </div>
        </div>
      )}

      {/* "Entry deleted · Undo" (above the phones' bottom bar) */}
      {undoable && (
        <div className="print:hidden fixed inset-x-0 z-50 px-4 flex justify-center bottom-[calc(5.75rem+env(safe-area-inset-bottom))] md:bottom-6 pointer-events-none">
          <div role="status" className="pointer-events-auto w-full max-w-sm overflow-hidden rounded-2xl bg-gray-900 text-white shadow-xl animate-[sheet-up_.2s_ease-out]">
            <div className="flex items-center justify-between gap-3 ps-4 pe-2 py-2">
              <span className="text-sm font-semibold">{t('deleted')}</span>
              <button type="button" onClick={undoDelete} className="px-3 py-2 rounded-xl text-sm font-extrabold text-amber-300 hover:bg-white/10 cursor-pointer">
                {t('undo')}
              </button>
            </div>
            <div key={undoable} className="h-1 bg-amber-300/80 origin-left rtl:origin-right animate-[undo-timer_5s_linear_forwards]" aria-hidden="true" />
          </div>
        </div>
      )}

      {/* Add / edit slip */}
      {(modal === 'add' || slipToEdit) && (
        <ModalShell sheet onClose={() => closeModal()} title={slipToEdit ? t('editTitle') : t('addTitle')} className="sm:max-w-lg">
          <div className="shrink-0 px-5 pt-3 pb-3 border-b border-gray-100 flex items-center justify-between">
            <div className="absolute top-2 inset-x-0 flex justify-center sm:hidden" aria-hidden="true"><span className="w-10 h-1.5 rounded-full bg-gray-300" /></div>
            <h3 className="font-extrabold text-gray-900 text-xl pt-2 sm:pt-0 flex-1">{slipToEdit ? (closed(slipToEdit) ? t('closedSheetTitle') : readOnly(slipToEdit) ? t('approvedEntryTitle') : t('editTitle')) : t('addTitle')}</h3>
            {/* Approved entries are part of the pay record: they can't be deleted. */}
            {slipToEdit && statusOf(slipToEdit.status) !== 'Approved' && (
              <span className="mt-1 sm:mt-0">
                <DeleteSlipButton label={t('delete')} onDelete={() => { const id = slipToEdit.id; closeModal(); requestDelete(id); }} />
              </span>
            )}
            <button type="button" onClick={() => closeModal()} aria-label={t('close')} className="mt-1 sm:mt-0 w-10 h-10 rounded-xl text-gray-400 hover:bg-gray-100 hover:text-gray-700 flex items-center justify-center cursor-pointer">
              {closeIcon}
            </button>
          </div>
          {slipToEdit && readOnly(slipToEdit) ? (
            <div className="p-5 space-y-4">
              <div className="flex items-start gap-3 rounded-xl bg-gray-50 border border-gray-200 p-4">
                <svg className="w-5 h-5 shrink-0 mt-0.5 text-gray-500" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" /></svg>
                <p className="text-sm font-semibold text-gray-700">{statusOf(slipToEdit.status) === 'Approved' ? t('closedApprovedNote') : t('closedEntryNote')}</p>
              </div>
              {entry(slipToEdit, 'plain', true)}
              {statusOf(slipToEdit.status) !== 'Approved' && (
                <button
                  type="button"
                  onClick={() => { const id = slipToEdit.id; closeModal(); requestDelete(id); }}
                  className="w-full py-3 rounded-xl border-[1.5px] border-red-200 bg-white text-red-700 font-bold hover:bg-red-50 transition active:scale-[0.98] cursor-pointer"
                >
                  {t('delete')}
                </button>
              )}
            </div>
          ) : (
          <SlipForm
            key={slipToEdit?.id ?? 'new'}
            slip={slipToEdit}
            action={slipToEdit ? updateSlip : createSlip}
            onDone={afterSave}
            recentReasons={slipToEdit ? [] : recentReasons}
            defaultTimes={defaultTimes}
            otherSlips={slips}
            holidays={holidays}
            lockedPeriods={lockedPeriods}
          />
          )}
        </ModalShell>
      )}
    </>
  );
}
