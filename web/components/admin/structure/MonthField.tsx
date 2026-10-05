'use client';

import { useEffect, useRef, useState } from 'react';
import { MONTH_NAMES, joinMonth, splitMonth } from './levels';

/**
 * A month and a year, and deliberately not a date picker.
 *
 * Possession is quoted, sold and advertised by the month — "Dec 2027" — never
 * by the day, so a calendar would be asking for precision the developer does
 * not have and the buyer would then hold them to. Two selects also dodge
 * `input[type=month]`, which silently degrades to a bare text box in Firefox
 * and Safari, and native date chrome, which paints the system accent (blue on
 * Windows — the one hue this product does not own).
 *
 * The column stores a DATE, pinned to the first of the month, so it still
 * sorts and compares.
 */
export default function MonthField({
  value, onChange, disabled, label,
}: {
  /** 'YYYY-MM-DD', or null. */
  value: string | null;
  onChange: (next: string | null) => void;
  disabled?: boolean;
  label: string;
}) {
  const [month, setMonth] = useState(() => splitMonth(value)?.month ?? 0);
  const [year, setYear] = useState(() => splitMonth(value)?.year ?? 0);
  // What we last told the parent, so its echo does not reset a half-made
  // choice back to nothing while they are still picking the second half.
  const echo = useRef<string | null>(value ?? null);

  useEffect(() => {
    const next = value ?? null;
    if (next === echo.current) return;
    const parts = splitMonth(next);
    setMonth(parts?.month ?? 0);
    setYear(parts?.year ?? 0);
    echo.current = next;
  }, [value]);

  function push(m: number, y: number) {
    setMonth(m);
    setYear(y);
    const next = m && y ? joinMonth(y, m) : null;
    echo.current = next;
    onChange(next);
  }

  const thisYear = new Date().getFullYear();
  const years: number[] = [];
  for (let y = thisYear; y <= thisYear + 12; y += 1) years.push(y);
  if (year && !years.includes(year)) years.unshift(year);

  return (
    <fieldset className="m-0 min-w-0 border-0 p-0">
      <legend className="pj-label p-0">{label}</legend>
      <div className="mt-1.5 flex gap-2">
        <select
          className="pj-field w-auto"
          aria-label={`${label} month`}
          value={month}
          disabled={disabled}
          onChange={(e) => push(Number(e.target.value), year)}
        >
          <option value={0}>—</option>
          {MONTH_NAMES.map((name, i) => (
            <option key={name} value={i + 1}>{name}</option>
          ))}
        </select>
        <select
          className="pj-field pj-num w-auto"
          aria-label={`${label} year`}
          value={year}
          disabled={disabled}
          onChange={(e) => push(month, Number(e.target.value))}
        >
          <option value={0}>—</option>
          {years.map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
      </div>
    </fieldset>
  );
}
