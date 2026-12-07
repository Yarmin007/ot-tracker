"use client";

import { useState } from 'react';

/*
 * Date and time fields that can be typed on the number keypad or picked from
 * the phone's own calendar / clock (the icon button). Phones open a calendar or
 * time wheel as soon as a native date/time box is tapped, with no way to type;
 * these show plain text boxes instead and keep the native picker one tap away.
 * The value the form sends ("YYYY-MM-DD" / "HH:MM") is in a hidden input.
 */

const box =
  "block w-full border border-gray-300 rounded-xl bg-white text-gray-900 focus:outline-none focus:ring-2 focus:ring-[#991525]/25 focus:border-[#991525]";

/** A transparent native picker laid over the icon button: tapping it opens the phone's picker. */
function PickerButton({
  type,
  value,
  min,
  max,
  label,
  onPick,
  icon,
}: {
  type: 'date' | 'time';
  value: string;
  min?: string;
  max?: string;
  label: string;
  onPick: (v: string) => void;
  icon: React.ReactNode;
}) {
  return (
    <span className="relative shrink-0 w-12 rounded-xl border border-gray-300 bg-gray-50 text-gray-600 flex items-center justify-center hover:bg-gray-100">
      {icon}
      <input
        type={type}
        value={value}
        min={min}
        max={max}
        // Not part of the form: limits are explained by the app in its own
        // words, not by the browser's English pop-up.
        form="date-picker"
        aria-label={label}
        tabIndex={-1}
        onChange={(e) => e.target.value && onPick(e.target.value)}
        className="absolute inset-0 w-full h-full opacity-0 cursor-pointer"
      />
    </span>
  );
}

const calendarIcon = (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" /></svg>
);
const clockIcon = (
  <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24" aria-hidden="true"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
);

// ---------------------------------------------------------------------------
// Date: typed as DD/MM/YYYY

const isoToText = (iso: string) => (/^\d{4}-\d{2}-\d{2}$/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

/** "DD/MM/YYYY" -> "YYYY-MM-DD" if it is a real date, else ''. */
function textToIso(text: string) {
  const m = text.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})$/);
  if (!m) return '';
  const [d, mo, y] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return '';
  return `${y}-${String(mo).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
}

/** Adds the slashes while typing: "281" -> "28/1", "28112026" -> "28/11/2026". */
function formatDateTyping(raw: string) {
  const digits = raw.replace(/\D/g, '').slice(0, 8);
  if (digits.length <= 2) return digits;
  if (digits.length <= 4) return `${digits.slice(0, 2)}/${digits.slice(2)}`;
  return `${digits.slice(0, 2)}/${digits.slice(2, 4)}/${digits.slice(4)}`;
}

export function DateField({
  id,
  name,
  value,
  min,
  max,
  pickLabel,
  onChange,
}: {
  id: string;
  name: string;
  /** "YYYY-MM-DD", or '' while what's typed isn't a full date. */
  value: string;
  min?: string;
  max?: string;
  pickLabel: string;
  onChange: (iso: string) => void;
}) {
  const [text, setText] = useState(() => isoToText(value));
  // Follow changes from outside (the quick date buttons, the picker, a reset).
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    setText(isoToText(value));
  }

  return (
    <div className="flex items-stretch gap-2 flex-1 min-w-0">
      <input type="hidden" name={name} value={value} />
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="DD/MM/YYYY"
        dir="ltr"
        value={text}
        onChange={(e) => {
          const next = formatDateTyping(e.target.value);
          setText(next);
          const iso = textToIso(next);
          setSeen(iso);
          onChange(iso);
        }}
        className={`${box} px-3 py-3 text-lg font-bold tabular-nums flex-1 min-w-0 text-center`}
      />
      <PickerButton type="date" value={value} min={min} max={max} label={pickLabel} onPick={onChange} icon={calendarIcon} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Time: typed as HH:MM (24 hours)

const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Adds the colon while typing: "1330" -> "13:30", "930" -> "09:30". */
function formatTimeTyping(raw: string) {
  let digits = raw.replace(/\D/g, '').slice(0, 4);
  // A first digit above 2 can only be a one-digit hour: 9 -> 09.
  if (digits && Number(digits[0]) > 2) digits = `0${digits}`.slice(0, 4);
  return digits.length <= 2 ? digits : `${digits.slice(0, 2)}:${digits.slice(2)}`;
}

/** On leaving the box: "13" -> "13:00", "13:3" -> "13:30". */
function completeTime(text: string) {
  if (/^\d{1,2}$/.test(text)) return `${text.padStart(2, '0')}:00`;
  if (/^\d{2}:\d$/.test(text)) return `${text}0`;
  return text;
}

export function TimeField({
  id,
  name,
  value,
  pickLabel,
  onChange,
}: {
  id: string;
  name: string;
  /** "HH:MM", or '' while what's typed isn't a full time. */
  value: string;
  pickLabel: string;
  onChange: (clock: string) => void;
}) {
  const [text, setText] = useState(value);
  const [seen, setSeen] = useState(value);
  if (value !== seen) {
    setSeen(value);
    if (value) setText(value);
  }

  const update = (next: string) => {
    setText(next);
    const clock = CLOCK.test(next) ? next : '';
    setSeen(clock);
    onChange(clock);
  };

  return (
    <div className="flex items-stretch gap-1.5">
      <input type="hidden" name={name} value={value} />
      <input
        id={id}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        placeholder="--:--"
        dir="ltr"
        maxLength={5}
        value={text}
        onChange={(e) => update(formatTimeTyping(e.target.value))}
        onBlur={() => update(completeTime(text))}
        className={`${box} px-2 py-3 text-xl font-bold text-center tabular-nums flex-1 min-w-0`}
      />
      <PickerButton type="time" value={value} label={pickLabel} onPick={onChange} icon={clockIcon} />
    </div>
  );
}
