import { useCallback, useEffect, useRef, useState } from 'react';
import { getCategoryKeywords } from '@/lib/taskFlowConfig';
import { getCategoryLabel } from '@/lib/categories';
import { bestServiceForText } from '@/lib/descriptionCategoryMatch';

/**
 * Keeps the chosen service in step with what the publisher actually wrote.
 *
 * A publisher describes the job in their own words and picks the service from a
 * list that often does not use the same word. When the two disagreed the form
 * only drew an orange line under the text and the publish then failed with no
 * explanation, so the button looked dead. Every keyword already exists in the
 * catalogue, so the service can simply follow the text.
 *
 * It only moves when the CHOSEN service has no keyword in the text at all and
 * another OFFERED service does — a service the publisher picked and that matches
 * is never traded away. The description is never touched: it is the source.
 *
 * `serviceSignature` is the offered services joined with '|', which keeps the
 * effect stable across re-renders (an array prop would restart the timer every
 * render and the sync would never actually fire).
 */
export default function useServiceSync({
  enabled,
  text,
  serviceSignature,
  map,
  currentKey,
  onSwitch,
  translate,
  manualSignature,
}) {
  const [note, setNote] = useState(null);
  // The translator's identity can change without the text changing; a ref keeps
  // it out of the callback's dependencies so the debounce is never restarted.
  const translateRef = useRef(translate);
  translateRef.current = translate;
  // Same reason for the switch callback: an inline arrow would be a new value on
  // every render and would restart the debounce each time.
  const onSwitchRef = useRef(onSwitch);
  onSwitchRef.current = onSwitch;
  // ── AND THE CATALOGUE MAP, FOR THE SAME REASON ────────────────────────────
  // The map is rebuilt as a plain object on every render of the categories hook,
  // so reading it inside `sync` made `sync` a NEW function on every render — and
  // the debounce effect restarts whenever its callback changes. Any render that
  // arrived sooner than the timer (a query settling, a keyboard measurement, a
  // keystroke) therefore cancelled the pass before it could ever run, which is
  // why a description could be written from start to finish and the service
  // never once followed it. Held in a ref, the map is always the current one
  // while the callback stays the same.
  const mapRef = useRef(map);
  mapRef.current = map;

  // ── THE NOTE IS A MOMENT, NOT A LABEL ──────────────────────────────────────
  // "השירות עודכן ל…" answers a question the publisher had for a second: what
  // just moved, and why. Left standing it became a permanent line above the form
  // that read like a warning about the task. It now clears itself after a few
  // seconds; a second switch replaces the note and restarts the clock.
  const noteTimer = useRef(null);
  const flashNote = useCallback((value) => {
    if (noteTimer.current) clearTimeout(noteTimer.current);
    setNote(value);
    noteTimer.current = setTimeout(() => setNote(null), 4500);
  }, []);
  useEffect(() => () => { if (noteTimer.current) clearTimeout(noteTimer.current); }, []);

  // ── A CHOICE MADE BY HAND OUTRANKS ONE GUESSED FROM THE TEXT ──────────────
  // The text is the source only until the publisher answers the question
  // themselves. When they went back, picked a different service and moved on,
  // the description still described the PREVIOUS job — so a pass that ran a
  // moment later read those old words and quietly put the old service back. The
  // form then looked as if the new choice had never been made, and the task was
  // published under the old one.
  //
  // Every manual pick bumps `manualSignature`. The text that was on screen at
  // that moment is recorded, and no pass runs against that same text: the guess
  // only resumes once the publisher actually writes something new, which is the
  // one moment its answer can be different from theirs.
  const manualRef = useRef({ sig: manualSignature, text: null });
  const heldTextRef = useRef(null);
  if (manualRef.current.sig !== manualSignature) {
    manualRef.current = { sig: manualSignature, text: String(text || '') };
    heldTextRef.current = manualRef.current.text;
  }

  const sync = useCallback(() => {
    // An EMPTY selection is the case this must not skip: a publisher who picked
    // only the main category ("חשמל") and then wrote the job out has exactly the
    // information needed to name the service, and requiring a choice first is
    // what made the description count for nothing and blocked publishing.
    if (!enabled) return null;
    if (heldTextRef.current !== null && heldTextRef.current === String(text || '')) return null;
    const services = String(serviceSignature || '').split('|').filter(Boolean);
    if (services.length < 2) return null;

    const next = bestServiceForText({
      text,
      services,
      keywordsFor: (key) => getCategoryKeywords(key) || [],
      map: mapRef.current,
      currentKey,
    });
    if (!next || next === currentKey) return null;

    onSwitchRef.current?.(next);
    const say = translateRef.current;
    const label = typeof say === 'function' ? getCategoryLabel(next, say) : next;
    flashNote({ to: label });
    return label;
  }, [enabled, text, serviceSignature, currentKey, flashNote]);

  // ── THE PASS IS SCHEDULED BY THE TEXT, AND BY NOTHING ELSE ────────────────
  // The timer used to be an ordinary effect whose callback was `sync`, so ANY
  // change to `sync`'s identity tore the timer down and started a new one. In
  // the step-by-step form the page re-renders constantly while a step is open
  // (the keyboard measurement, the worker count, the price prefetch settling),
  // and each of those could cancel the pass before it ever ran — the publisher
  // wrote a whole description, watched the category, and nothing moved until
  // the field was blurred.
  //
  // Now the timer is held in a ref and only a CHANGE OF TEXT reschedules it: an
  // unrelated render can no longer cancel the pass. 350ms is short enough that
  // the category visibly follows the sentence as it is written, and long enough
  // that a fast typist does not run the match on every keystroke.
  const timerRef = useRef(null);
  const mountedRef = useRef(true);
  const syncRef = useRef(sync);
  syncRef.current = sync;
  // Set on mount as well as cleared on unmount: a development double-mount runs
  // the cleanup once and then mounts again, and a flag left false would stop the
  // sync for the whole session.
  useEffect(() => {
    mountedRef.current = true;
    return () => { mountedRef.current = false; if (timerRef.current) clearTimeout(timerRef.current); };
  }, []);
  useEffect(() => {
    if (!enabled) return undefined;
    if (String(text || '').trim().length < 12) return undefined;
    if (timerRef.current) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (mountedRef.current) syncRef.current();
    }, 350);
    return undefined;
  }, [enabled, text]);

  return {
    sync,
    note,
    clearNote: useCallback(() => {
      if (noteTimer.current) clearTimeout(noteTimer.current);
      setNote(null);
    }, []),
  };
}