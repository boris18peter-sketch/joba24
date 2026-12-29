import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, ChevronDown } from 'lucide-react';
import { categoryIcon } from '@/components/empty/categoryIcons';
import CategoryCarousel from '@/components/empty/CategoryCarousel';
import { localizedCategoryLabel } from '@/lib/brand/categoryLabels';
import { useLanguage } from '@/lib/LanguageContext';

/**
 * PublishFirstStep — the form's opening screen, which asks three things in one
 * place and reveals each one only once the answer before it exists.
 *
 * ── ONE SCREEN, THREE QUESTIONS ─────────────────────────────────────────────
 * Which category, which service, and what needs doing. They used to be spread
 * across separate screens (a category step, then a description step), so a
 * publisher answered a taxonomy question before saying a word about the job.
 * Here the screen GROWS: the categories are the only thing on it, choosing one
 * opens its services underneath, and choosing a service opens the description
 * and its media tools underneath that. Nothing is ever hidden once it has been
 * answered — every earlier choice stays on screen and can be changed, which is
 * what makes the screen feel like one form rather than a quiz.
 *
 * ── THE PROGRESS BAR DOES NOT MOVE ──────────────────────────────────────────
 * All of this is ONE step of the flow. Revealing a section never advances the
 * step, so the header, the progress line and the action bar stay exactly where
 * they are while the content unfolds between them.
 *
 * ── WHY THE ANIMATIONS ARE HEIGHT ANIMATIONS ────────────────────────────────
 * A section that simply appears pushes everything below it down in one frame,
 * which reads as a jump. Each section opens by animating its own height from 0
 * to its real height with a fade, so the eye follows it in, and the screen is
 * scrolled only far enough to keep the new section in view. Both are skipped
 * entirely when the device asks for reduced motion.
 *
 * ── THE KEYBOARD IS NEVER TAKEN ─────────────────────────────────────────────
 * The description field is only focused by the publisher's own tap. Opening a
 * keyboard by itself would cover the categories they are still choosing from.
 */
const cleanLabel = (raw, fallback = '') => {
  const value = String(raw || fallback || '');
  return value.replace(/^[^\p{L}\p{N}]+/u, '').trim() || value;
};

export default function PublishFirstStep({
  rootGroups = [],
  globalMap,
  category = '',
  activeRoot = '',
  descriptionRequired = false,
  onPickCategory,
  onPickService,
  children,
}) {
  const { t, lang, isRTL } = useLanguage();
  const reduce = useReducedMotion();
  const servicesRef = useRef(null);
  const descRef = useRef(null);
  const railRef = useRef(null);

  const labelOf = (key, row, fallback) =>
    cleanLabel(localizedCategoryLabel(key, row, lang, t), fallback);

  // Which category is open: the one the task is filed under, else the one the
  // publisher tapped, else the FIRST one — so the screen opens on a real
  // category with its services already showing, and the first tap is the
  // service itself.
  const selectedRoot =
    rootGroups.find((g) => g.key === category || g.services?.some((s) => s.value === category))
    || rootGroups.find((g) => g.key === activeRoot)
    || rootGroups[0]
    || null;
  // ── THE TRADE IS NOT ONE OF ITS OWN SERVICES ──────────────────────────────
  // The catalogue lists a root as well as its children, so "אינסטלציה" would
  // otherwise sit in the chip row beside "נזילה" and "סתימה" — the category
  // offered as if it were a job. It stays only where it is the sole entry,
  // because then it IS the job.
  const groupServices = selectedRoot?.services || [];
  const services = groupServices.length > 1
    ? groupServices.filter((s) => s.value !== selectedRoot.key)
    : groupServices;
  // A task can arrive with a category that is no longer offered (an edit of an
  // old task, a historical Brand service). The description still belongs on
  // screen for it — it is the words of the task — so the reveal is keyed on the
  // choice itself, not on it being found in the catalogue.
  //
  // ── A CATEGORY IS NOT A SERVICE ────────────────────────────────────────────
  // A campaign link (?category=assemblies) arrives as a ROOT key: the section
  // the visitor came for, not a job under it. Counting that as a chosen service
  // hid the service chips and opened the description before anything had been
  // chosen, which is the one thing this screen must not do.
  const categoryIsRootOnly = !!selectedRoot && category === selectedRoot.key && services.length > 1;
  const hasService = !!category && !categoryIsRootOnly;
  // ── ONCE THE JOB IS NAMED, THE RAIL GETS OUT OF THE WAY ───────────────────
  // After a service is chosen the categories have done their work, and a full
  // rail of nine trades sitting above the answer pulled the eye back to a
  // question that was already answered. Only the chosen category stays on
  // screen, as one quiet line that can be opened again — so the screen reads
  // "you are in אינסטלציה, now which job?" instead of "choose a category".
  const [railOpen, setRailOpen] = useState(false);
  // Collapsed as soon as the publisher has actually CHOSEN a category (a tile
  // tap, or a service under it) — the default first category is a starting
  // point, not a choice, so the rail is still shown on the untouched screen.
  const railCollapsed = !railOpen && (!!activeRoot || hasService);
  const RootIcon = categoryIcon(selectedRoot?.key, globalMap);

  // ── THE SERVICE LIST FOLDS AWAY ONCE IT HAS BEEN ANSWERED ─────────────────
  // A rail of twenty chips stays on screen after the choice, taking the room the
  // next question needs. Once a service is picked the chips collapse and the
  // choice remains as one compact bubble — the same treatment the categories
  // already get — so the screen reads as a short list of answers, each one able
  // to be opened again.
  const [servicesOpen, setServicesOpen] = useState(!hasService);
  // ── ONLY ONE CHOICE IS EVER OPEN ──────────────────────────────────────────
  // Opening the categories folds the services away and the other way round, so
  // the publisher is never looking at two open lists at once.
  const openRail = () => { setServicesOpen(false); setRailOpen(true); };
  const openServices = () => { setRailOpen(false); setServicesOpen(true); };
  const chipsVisible = !railOpen && (servicesOpen || !hasService);
  const servicePillVisible = !railOpen && !chipsVisible && hasService;
  const serviceLabel = hasService
    ? labelOf(category, globalMap?.[category],
      (selectedRoot?.services || []).find((s) => s.value === category)?.label)
    : '';

  // A category that really changes hands the publisher a new, empty service
  // question — so its chips are shown, with nothing ticked. A trade the
  // DESCRIPTION moved to already carries its answer, and stays folded: opening
  // a list above the field being typed in would push that field down mid-word.
  const prevRootKey = useRef(selectedRoot?.key || '');
  useEffect(() => {
    const key = selectedRoot?.key || '';
    if (key === prevRootKey.current) return;
    prevRootKey.current = key;
    setServicesOpen(!hasService);
  }, [selectedRoot?.key, hasService]);

  // ── SCROLL ONLY WHEN THE PUBLISHER CHOSE ──────────────────────────────────
  // A prefilled category opens the screen with its sections already there; that
  // is the resting state, not a reveal, so the first render never scrolls.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    servicesRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
  }, [selectedRoot?.key, reduce]);

  // ── "שנה" BRINGS THE CATEGORIES BACK INTO VIEW ────────────────────────────
  // The rail was re-opened where the screen happened to be — usually down at the
  // description — so the publisher tapped "שנה" and saw no change at all. The
  // categories now come back to the top of the step, on the category that is
  // already chosen (the rail itself scrolls to it).
  useEffect(() => {
    if (!railOpen) return;
    railRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
  }, [railOpen, reduce]);

  const prevHas = useRef(hasService);
  useEffect(() => {
    const justOpened = hasService && !prevHas.current;
    prevHas.current = hasService;
    if (!justOpened) return undefined;
    // After the height animation has room to run, so the field is measured where
    // it will actually sit.
    const timer = setTimeout(() => {
      descRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
    }, 280);
    return () => clearTimeout(timer);
  }, [hasService, reduce]);

  // One tile per category, in the catalogue's own order — the rail never sorts
  // or renames anything, so it matches the feed exactly.
  const railItems = rootGroups.map((group) => ({
    key: group.key,
    label: labelOf(group.key, globalMap?.[group.key], group.label),
    Icon: categoryIcon(group.key, globalMap),
  }));

  const openSection = {
    initial: { height: 0, opacity: 0 },
    animate: { height: 'auto', opacity: 1 },
    exit: { height: 0, opacity: 0 },
    transition: reduce
      ? { duration: 0 }
      : { height: { duration: 0.3, ease: [0.32, 0.72, 0, 1] }, opacity: { duration: 0.22 } },
    style: { overflow: 'hidden' },
  };

  // The fold of one section into its bubble: 220ms, inside the 200–250ms the
  // screen is tuned to, and skipped entirely for a device that asked for less
  // motion. The two heights are animated together, so the section shrinks while
  // its bubble grows and the page never jumps.
  const foldTransition = reduce
    ? { duration: 0 }
    : { height: { duration: 0.22, ease: [0.32, 0.72, 0, 1] }, opacity: { duration: 0.2 } };

  // One bubble, used by the category and the service alike, so the two folded
  // answers are visibly the same kind of thing.
  const pillStyle = {
    display: 'inline-flex', alignItems: 'center', gap: 8,
    height: 40, padding: '0 12px 0 14px', borderRadius: 999,
    background: 'var(--surface-2)', border: '1px solid var(--border-1)',
    color: 'var(--text-1)', fontFamily: 'inherit',
    fontSize: 14.5, fontWeight: 800, cursor: 'pointer',
    WebkitTapHighlightColor: 'transparent',
  };

  return (
    <div>
      {/* ── 1. THE CATEGORIES — THE FEED'S OWN RAIL ─────────────────────────
          Exactly the rail the feed uses: the same tiles, the same line icons and
          the same deliberate peek of the next one, scrolling sideways. The open
          category is marked, and its services are already on screen underneath,
          so the publisher's first tap is the service itself. */}
      {railCollapsed ? (
        <button type="button" onClick={openRail} style={pillStyle}>
          <span style={{ display: 'flex', color: 'var(--brand-primary)' }}>
            <RootIcon size={17} strokeWidth={2.2} />
          </span>
          {labelOf(selectedRoot?.key, globalMap?.[selectedRoot?.key], selectedRoot?.label)}
          <span style={{ display: 'flex', alignItems: 'center', gap: 2, fontSize: 12.5, fontWeight: 700, color: 'var(--text-3)' }}>
            שנה
            <ChevronDown size={14} strokeWidth={2.4} />
          </span>
        </button>
      ) : (
        <div ref={railRef}>
          <CategoryCarousel
            items={railItems}
            onSelect={(key) => { setRailOpen(false); onPickCategory?.(key); }}
            isRTL={isRTL}
            selected={selectedRoot?.key || ''}
          />
        </div>
      )}

      {/* ── 2. THE SERVICES OF THE CHOSEN CATEGORY ──────────────────────────
          Only what the category actually offers, as chips that take exactly the
          width their own text needs. Switching category replaces them in place,
          and the description below stays open for the choice that survives. */}
      {selectedRoot && services.length > 0 && (
        <div ref={servicesRef} style={{ paddingTop: 22 }}>
          {/* The chips fold to nothing once the question is answered — their own
              height animates, so the bubble below takes their place instead of
              the page jumping by the height of a whole rail. */}
          <motion.div
            initial={false}
            animate={{ height: chipsVisible ? 'auto' : 0, opacity: chipsVisible ? 1 : 0 }}
            transition={foldTransition}
            style={{ overflow: 'hidden', pointerEvents: chipsVisible ? 'auto' : 'none' }}
            aria-hidden={!chipsVisible}
          >
            <h3 style={{
              margin: '0 0 10px', fontSize: 17, fontWeight: 800,
              letterSpacing: -0.3, color: 'var(--text-1)',
            }}>
              איזה שירות צריך?
            </h3>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
              {services.map((service, index) => {
                const active = category === service.value;
                return (
                  <motion.button
                    key={service.value}
                    type="button"
                    onClick={() => { setRailOpen(false); setServicesOpen(false); onPickService?.(service.value); }}
                    aria-pressed={active}
                    initial={reduce ? false : { opacity: 0, y: 5 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={
                      reduce
                        ? { duration: 0 }
                        : { duration: 0.2, delay: Math.min(index * 0.03, 0.3), ease: [0.32, 0.72, 0, 1] }
                    }
                    whileTap={reduce ? undefined : { scale: 0.96 }}
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 6,
                      height: 44, padding: '0 16px', borderRadius: 999,
                      border: `1.5px solid ${active ? 'var(--brand-primary)' : 'var(--border-1)'}`,
                      background: active ? 'var(--brand-primary)' : 'var(--surface-2)',
                      color: active ? '#ffffff' : 'var(--text-1)',
                      fontSize: 14.5, fontWeight: 700, whiteSpace: 'nowrap',
                      fontFamily: 'inherit', cursor: 'pointer',
                      transition: 'background 0.16s, border-color 0.16s, color 0.16s',
                      WebkitTapHighlightColor: 'transparent',
                    }}
                  >
                    {active && <Check size={14} strokeWidth={3} />}
                    {labelOf(service.value, globalMap?.[service.value], service.label)}
                  </motion.button>
                );
              })}
            </div>
          </motion.div>

          {/* The chosen service, folded into the same bubble as the category. */}
          <AnimatePresence initial={false}>
            {servicePillVisible && (
              <motion.div
                key="service-pill"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: 'auto', opacity: 1 }}
                exit={{ height: 0, opacity: 0 }}
                transition={foldTransition}
                style={{ overflow: 'hidden' }}
              >
                <button type="button" onClick={openServices} style={pillStyle}>
                  <span style={{ display: 'flex', color: 'var(--brand-primary)' }}>
                    <Check size={16} strokeWidth={3} />
                  </span>
                  {serviceLabel}
                  <ChevronDown size={14} strokeWidth={2.4} style={{ color: 'var(--text-3)' }} />
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* ── 3. THE WORDS AND THE MEDIA ──────────────────────────────────────
          The description section exactly as it already is — field, photos,
          video, dictation and the existing AI help — only now it arrives after
          the choice instead of in front of it.

          It carries its own heading, because the screen no longer says the
          words are optional anywhere else: without one, an empty box under the
          chips read as a required step the publisher could not skip. The line
          under it explains what the words are FOR — the same plain sentence the
          rest of the app uses — instead of a badge that only said "optional". */}
      <AnimatePresence initial={false}>
        {hasService && (
          <motion.div key="description" ref={descRef} {...openSection}>
            <div style={{ paddingTop: 22 }}>
              <h3 style={{
                margin: 0, fontSize: 17, fontWeight: 800,
                letterSpacing: -0.3, color: 'var(--text-1)',
              }}>
                תיאור המשימה
              </h3>
              <p style={{
                margin: '7px 0 11px', fontSize: 13.5, lineHeight: 1.5,
                color: 'var(--text-2)',
              }}>
                {descriptionRequired
                  ? 'בבחירת ״אחר׳ ספרו בקצרה מה צריך — בכתב או בהקלטה.'
                  : 'תיאור עוזר למצוא בעל מקצוע מתאים'}
              </p>
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}