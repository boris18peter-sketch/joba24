import { useState } from 'react';

/**
 * useTaskServices — the services a task is published with.
 *
 * A job is often two trades at once ("להרכיב את הארון ולנקות אחר כך"), so the
 * publisher may tick more than one. The FIRST service stays the form's
 * `category` — the primary the whole app already reads (matching, price, the
 * server's own validation) — and every service added after it is kept here and
 * published with the task. Keeping the extras apart is what makes the change
 * additive: nothing that reads `form.category` has to know this list exists.
 *
 * Toggling the primary off promotes the first extra, so a task can never end up
 * with extras and no category.
 */
export default function useTaskServices(category, onPickCategory) {
  const [extra, setExtra] = useState([]);

  const toggle = (value) => {
    if (!value) return;
    if (value === category) {
      const [next, ...rest] = extra;
      setExtra(rest);
      onPickCategory(next || '');
      return;
    }
    if (extra.includes(value)) {
      setExtra(prev => prev.filter(v => v !== value));
      return;
    }
    if (!category) { onPickCategory(value); return; }
    setExtra(prev => [...prev, value]);
  };

  return {
    // Every chosen service, primary first.
    all: [category, ...extra].filter(Boolean),
    toggle,
    // A different category is a different task: its services start empty.
    reset: () => setExtra([]),
  };
}