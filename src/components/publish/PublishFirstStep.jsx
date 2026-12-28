import { useEffect, useRef } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check } from 'lucide-react';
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
  const services = selectedRoot?.services || [];
  // A task can arrive with a category that is no longer offered (an edit of an
  // old task, a historical Brand service). The description still belongs on
  // screen for it — it is the words of the task — so the reveal is keyed on the
  // choice itself, not on it being found in the catalogue.
  const hasService = !!category;

  // ── SCROLL ONLY WHEN THE PUBLISHER CHOSE ──────────────────────────────────
  // A prefilled category opens the screen with its sections already there; that
  // is the resting state, not a reveal, so the first render never scrolls.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    servicesRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
  }, [selectedRoot?.key, reduce]);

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

  return (
    <div>
      {/* ── 1. THE CATEGORIES — THE FEED'S OWN RAIL ─────────────────────────
          Exactly the rail the feed uses: the same tiles, the same line icons and
          the same deliberate peek of the next one, scrolling sideways. The open
          category is marked, and its services are already on screen underneath,
          so the publisher's first tap is the service itself. */}
      <CategoryCarousel
        items={railItems}
        onSelect={(key) => onPickCategory?.(key)}
        isRTL={isRTL}
        selected={selectedRoot?.key || ''}
      />

      {/* ── 2. THE SERVICES OF THE CHOSEN CATEGORY ──────────────────────────
          Only what the category actually offers, as chips that take exactly the
          width their own text needs. Switching category replaces them in place,
          and the description below stays open for the choice that survives. */}
      <AnimatePresence initial={false} mode="wait">
        {selectedRoot && services.length > 0 && (
          <motion.div key={selectedRoot.key} {...openSection}>
            <div ref={servicesRef} style={{ paddingTop: 22 }}>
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
                      onClick={() => onPickService?.(service.value)}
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
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── 3. THE WORDS AND THE MEDIA ──────────────────────────────────────
          The description section exactly as it already is — field, photos,
          video, dictation and the existing AI help — only now it arrives after
          the choice instead of in front of it.

          It carries its own heading, because the screen no longer says the
          words are optional anywhere else: without one, an empty box under the
          chips read as a required step the publisher could not skip. The pill
          says which of the two it is, in one word. */}
      <AnimatePresence initial={false}>
        {hasService && (
          <motion.div key="description" ref={descRef} {...openSection}>
            <div style={{ paddingTop: 22 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <h3 style={{
                  margin: 0, fontSize: 17, fontWeight: 800,
                  letterSpacing: -0.3, color: 'var(--text-1)',
                }}>
                  תיאור המשימה
                </h3>
                <span style={{
                  display: 'inline-flex', alignItems: 'center',
                  height: 21, padding: '0 9px', borderRadius: 999,
                  fontSize: 11.5, fontWeight: 800,
                  background: descriptionRequired ? 'var(--color-warning-bg)' : 'var(--surface-3)',
                  color: descriptionRequired ? 'var(--color-warning)' : 'var(--text-2)',
                  border: `1px solid ${descriptionRequired ? 'var(--color-warning-border)' : 'var(--border-1)'}`,
                }}>
                  {descriptionRequired ? 'חובה' : 'לא חובה'}
                </span>
              </div>
              <p style={{
                margin: '7px 0 11px', fontSize: 13.5, lineHeight: 1.5,
                color: 'var(--text-2)',
              }}>
                {descriptionRequired
                  ? 'בבחירת ״אחר׳ ספרו בקצרה מה צריך — בכתב או בהקלטה.'
                  : 'אפשר לכתוב, להקליט או להוסיף תמונה. אפשר גם לדלג ולעבור הלאה.'}
              </p>
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}