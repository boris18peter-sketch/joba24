import { CalendarDays } from 'lucide-react';

/**
 * ONE date-range control for every admin panel.
 *
 * The panels used to each carry their own hard-coded list of windows (7 / 30 /
 * 90 days), so a question like "what happened between the 3rd and the 9th" could
 * not be asked at all — and every panel answered a slightly different one.
 * This is the same control everywhere: quick windows for the common case, and a
 * real from/to pair when the admin needs an exact period. Historical data is
 * included: the bounds are applied to the records' own dates, never to a
 * "last N rows" slice.
 *
 * The value is plain and serialisable — `{ preset, from, to }` with `from`/`to`
 * as `YYYY-MM-DD` — so a panel can put it straight into a query key.
 */

const PRESETS = [
  { key: 'all', label: 'הכל' },
  { key: 'today', label: 'היום' },
  { key: '7', label: '7 ימים' },
  { key: '30', label: '30 יום' },
  { key: '90', label: '90 יום' },
  { key: 'custom', label: 'טווח תאריכים' },
];

export const ALL_TIME = { preset: 'all', from: '', to: '' };

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * Turns the control's value into millisecond bounds.
 * `{ start: null, end: null }` means "no bound" (all time).
 */
export function rangeBounds(range) {
  const r = range || ALL_TIME;
  if (r.preset === 'all') return { start: null, end: null };

  if (r.preset === 'custom') {
    // Local midnight, not UTC: a date typed as 03/11 must mean the admin's own
    // 3rd of November, not a window shifted by the timezone offset.
    const start = r.from ? new Date(`${r.from}T00:00:00`).getTime() : null;
    const end = r.to ? new Date(`${r.to}T23:59:59.999`).getTime() : null;
    return {
      start: Number.isFinite(start) ? start : null,
      end: Number.isFinite(end) ? end : null,
    };
  }

  const now = Date.now();
  if (r.preset === 'today') {
    const midnight = new Date();
    midnight.setHours(0, 0, 0, 0);
    return { start: midnight.getTime(), end: now };
  }

  const days = Number(r.preset);
  if (!Number.isFinite(days) || days <= 0) return { start: null, end: null };
  return { start: now - days * DAY_MS, end: now };
}

/**
 * Parses a record's own timestamp.
 *
 * Stored values do not always carry a zone designator: `created_date` comes
 * back as `2026-11-15T05:41:32.500000` on some entities and with a trailing `Z`
 * on others. JavaScript reads a date-time WITHOUT a zone as LOCAL time, so a
 * UTC value was being shifted by the admin's own offset — a record created at
 * 01:00 local was filed under the previous day, and "היום" quietly missed it.
 * A missing zone is therefore read as UTC, and the six-digit fraction is
 * trimmed to the three digits the format allows.
 */
export function parseRecordDate(value) {
  if (!value) return NaN;
  let s = String(value).trim();
  s = s.replace(/(\.\d{3})\d+/, '$1');
  if (!/(?:Z|[+-]\d{2}:?\d{2})$/i.test(s)) s += 'Z';
  return Date.parse(s);
}

/**
 * True when a record's own date falls inside the chosen window.
 * A record with no usable date is never hidden by a date filter — it is not
 * evidence of being outside the window.
 */
export function inRange(dateStr, range) {
  const { start, end } = rangeBounds(range);
  if (start == null && end == null) return true;
  const t = parseRecordDate(dateStr);
  if (!Number.isFinite(t)) return true;
  if (start != null && t < start) return false;
  if (end != null && t > end) return false;
  return true;
}

/** Short human label for headers and empty states. */
export function rangeLabel(range) {
  const r = range || ALL_TIME;
  if (r.preset === 'all') return 'כל הזמנים';
  if (r.preset === 'custom') {
    if (r.from && r.to) return `${r.from} עד ${r.to}`;
    if (r.from) return `מ-${r.from}`;
    if (r.to) return `עד ${r.to}`;
    return 'טווח תאריכים';
  }
  return PRESETS.find((p) => p.key === r.preset)?.label || 'כל הזמנים';
}

export default function AdminDateRange({ value, onChange, style }) {
  const range = value || ALL_TIME;
  const set = (patch) => onChange({ ...range, ...patch });
  const active = range.preset !== 'all';

  return (
    <div
      dir="rtl"
      style={{ display: 'flex', gap: 6, flexWrap: 'wrap', alignItems: 'center', ...style }}
    >
      {PRESETS.map((p) => {
        const on = range.preset === p.key;
        return (
          <button
            key={p.key}
            type="button"
            onClick={() => set({ preset: p.key })}
            style={{
              height: 34,
              padding: '0 14px',
              borderRadius: 10,
              cursor: 'pointer',
              fontSize: 12.5,
              fontWeight: 700,
              display: 'flex',
              alignItems: 'center',
              gap: 5,
              background: on ? 'var(--brand-primary)' : 'var(--surface-2)',
              color: on ? '#ffffff' : 'var(--text-2)',
              border: `1px solid ${on ? 'var(--brand-primary)' : 'var(--border-1)'}`,
            }}
          >
            {p.key === 'custom' && <CalendarDays size={13} />}
            {p.label}
          </button>
        );
      })}

      {range.preset === 'custom' && (
        <div style={{ display: 'flex', gap: 6, alignItems: 'center', flexWrap: 'wrap' }}>
          <input
            type="date"
            value={range.from}
            max={range.to || undefined}
            onChange={(e) => set({ from: e.target.value })}
            style={dateInput}
            aria-label="מתאריך"
          />
          <span style={{ fontSize: 11.5, fontWeight: 700, color: 'var(--text-3)' }}>עד</span>
          <input
            type="date"
            value={range.to}
            min={range.from || undefined}
            onChange={(e) => set({ to: e.target.value })}
            style={dateInput}
            aria-label="עד תאריך"
          />
        </div>
      )}

      {active && (
        <button
          type="button"
          onClick={() => onChange(ALL_TIME)}
          style={{
            height: 34,
            padding: '0 12px',
            borderRadius: 10,
            cursor: 'pointer',
            fontSize: 11.5,
            fontWeight: 700,
            background: 'var(--color-danger-bg)',
            color: 'var(--color-danger)',
            border: '1px solid var(--color-danger-border)',
          }}
        >
          נקה
        </button>
      )}
    </div>
  );
}

const dateInput = {
  height: 34,
  padding: '0 10px',
  borderRadius: 10,
  border: '1px solid var(--border-1)',
  background: 'var(--surface-2)',
  color: 'var(--text-1)',
  fontSize: 12.5,
  fontWeight: 600,
  outline: 'none',
  fontFamily: 'inherit',
};