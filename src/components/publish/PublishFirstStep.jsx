import { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'framer-motion';
import { Check, ChevronDown, Plus } from 'lucide-react';
import { categoryIcon } from '@/components/empty/categoryIcons';
import CategoryCarousel from '@/components/empty/CategoryCarousel';
import { localizedCategoryLabel } from '@/lib/brand/categoryLabels';
import { useLanguage } from '@/lib/LanguageContext';

/**
 * PublishFirstStep — the form's opening screen, which asks three things in one
 * place and reveals each one only once the answer before it exists.
 *
 * ── ONE SCREEN, THREE QUESTIONS ─────────────────────────────────────────────
 * Which category, which services, and what needs doing. The screen GROWS: the
 * categories are the only thing on it, choosing one opens its services
 * underneath, and choosing a service opens the description and its media tools
 * underneath that. Nothing is ever hidden once it has been answered — every
 * earlier choice stays on screen and can be changed, which is what makes the
 * screen feel like one form rather than a quiz.
 *
 * ── MORE THAN ONE SERVICE ───────────────────────────────────────────────────
 * A job is often two trades at once. The chips are therefore a MULTI-select: a
 * tap adds a service, another tap on the same chip removes it, and every chosen
 * one stays ticked. They are never folded away after a choice, because folding
 * would hide the very list a second choice has to be made from — the section
 * folds only into its category pill, and only the category rail does that.
 *
 * ── THE PROGRESS BAR DOES NOT MOVE ──────────────────────────────────────────
 * All of this is ONE step of the flow. Revealing a section never advances the
 * step, so the header, the progress line and the action bar stay exactly where
 * they are while the content unfolds between them.
 *
 * ── THE KEYBOARD IS NEVER TAKEN ─────────────────────────────────────────────
 * The description field is only focused by the publisher's own tap. Opening a
 * keyboard by itself would cover the categories they are still choosing from.
 */
/** How many services a trade shows before the rest go behind one control. */
const COMMON_SERVICES = 8;

const cleanLabel = (raw, fallback = '') => {
  const value = String(raw || fallback || '');
  return value.replace(/^[^\p{L}\p{N}]+/u, '').trim() || value;
};

export default function PublishFirstStep({
  rootGroups = [],
  globalMap,
  category = '',
  services: chosenServices = [],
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

  const chosen = (chosenServices || []).filter(Boolean);

  // Which category is open: the one the task is filed under, else the one the
  // publisher tapped, else the FIRST one — so the screen opens on a real
  // category with its services already showing, and the first tap is the
  // service itself.
  const selectedRoot =
    rootGroups.find((g) => g.key === category || g.services?.some((s) => s.value === category))
    || rootGroups.find((g) => chosen.some((v) => g.services?.some((s) => s.value === v)))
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
  // A category is not a service: a campaign link arrives with a ROOT key (the
  // section the visitor came for), and counting that as a chosen service would
  // open the description before anything had been chosen.
  const rootOnly = !!selectedRoot && chosen.length === 1
    && chosen[0] === selectedRoot.key && services.length > 1;
  const hasService = chosen.length > 0 && !rootOnly;

  // ── THE RAIL FOLDS, THE SERVICES FOLD WITH IT ─────────────────────────────
  // After a category is chosen the rail of nine trades has done its work, so it
  // collapses into one quiet pill that can be opened again.
  const [railOpen, setRailOpen] = useState(false);
  const railCollapsed = !railOpen && (!!activeRoot || hasService);
  const RootIcon = categoryIcon(selectedRoot?.key, globalMap);

  // ── AND THE SERVICE LIST FOLDS AWAY ONCE IT HAS BEEN ANSWERED ─────────────
  // A rail of twenty chips stays on screen after the choice, taking the room the
  // next question needs. Once a service is picked the chips fold and the choice
  // remains as a bubble, exactly as the category does — and the "+" beside it
  // opens them again, where a second and third service can be added and the
  // list deliberately STAYS open until the publisher moves on.
  const [addingMore, setAddingMore] = useState(false);
  const chipsVisible = !hasService || addingMore;

  // ── A NEW TRADE STARTS WITH ITS OWN ANSWER ────────────────────────────────
  // The list of services is opened for a reason — the "+" that adds a second one
  // to the trade already chosen. Carried into the NEXT trade it means the new
  // category's chips never fold: the publisher picks a service and the row stays
  // open, so it reads as if the choice had not been taken. Changing the category
  // puts the list back to its resting state, which is what makes the fold after
  // a pick visible every single time.
  useEffect(() => { setAddingMore(false); }, [selectedRoot?.key]);

  // ── THE COMMON ONES FIRST, THE REST ON REQUEST ────────────────────────────
  // Some trades offer fifteen services. Shown all at once they are a wall of
  // bubbles that hides the three anybody actually wants, and a publisher who
  // came for "נזילה" has to read the whole trade to find it. The eight most
  // common are shown; everything else sits behind one control that says how
  // many there are, so nothing is hidden — it is only put in order.
  //
  // "אחר" is the exception: it is the catch-all that must always be reachable
  // (a job the list does not name), so it stays visible whether the rest is
  // open or closed, and it stays last.
  const [allServices, setAllServices] = useState(false);
  useEffect(() => { setAllServices(false); }, [selectedRoot?.key]);
  const isOtherService = (key) => key === 'other' || /_other$/.test(key || '');
  const otherService = services.find((s) => isOtherService(s.value)) || null;
  const namedServices = services.filter((s) => s !== otherService);
  const hiddenServices = namedServices.slice(COMMON_SERVICES);
  const visibleServices = allServices
    ? services
    // A service that is already chosen is always shown, even if it is one of the
    // rarer ones: a tick that is not on screen cannot be unticked.
    : [
      ...namedServices.slice(0, COMMON_SERVICES),
      ...namedServices.slice(COMMON_SERVICES).filter((s) => chosen.includes(s.value)),
      ...(otherService ? [otherService] : []),
    ];

  // ── SCROLL ONLY WHEN THE PUBLISHER CHOSE ──────────────────────────────────
  // A prefilled category opens the screen with its sections already there; that
  // is the resting state, not a reveal, so the first render never scrolls.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    servicesRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
  }, [selectedRoot?.key, reduce]);

  // "החלפת קטגוריה" brings the rail back to the top of the step, on the category
  // that is already chosen — the rail itself scrolls to it.
  useEffect(() => {
    if (!railOpen) return;
    railRef.current?.scrollIntoView({ behavior: reduce ? 'auto' : 'smooth', block: 'nearest' });
  }, [railOpen, reduce]);

  const prevHas = useRef(hasService);
  useEffect(() => {
    const justOpened = hasService && !prevHas.current;
    prevHas.current = hasService;
    if (!justOpened) return undefined;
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
    <div className="j-firststep">
      {/* ── 1. THE CATEGORIES — THE FEED'S OWN RAIL ─────────────────────────
          Exactly the rail the feed uses: the same tiles, the same line icons and
          the same deliberate peek of the next one, scrolling sideways. The open
          category is marked, and its services are already on screen underneath,
          so the publisher's first tap is the service itself. */}
      {railCollapsed ? (
        <button type="button" onClick={() => setRailOpen(true)} className="j-pub-pill">
          <span style={{ display: 'flex', color: 'var(--brand-primary)' }}>
            <RootIcon size={18} strokeWidth={2.2} />
          </span>
          {labelOf(selectedRoot?.key, globalMap?.[selectedRoot?.key], selectedRoot?.label)}
          <ChevronDown size={15} strokeWidth={2.4} style={{ color: 'var(--text-3)' }} />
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
          width their own text needs. The list folds the moment a service is
          picked; the "+" beside the chosen service opens it again, and there it
          stays open so a second and third can be added in one go. "אחר" is the
          catalogue's own catch-all and is always last. */}
      {selectedRoot && services.length > 0 && (
        <div ref={servicesRef} style={{ paddingTop: 22 }}>
          {chipsVisible ? (
            <>
              <h3 style={{
                margin: '0 0 10px', fontSize: 17, fontWeight: 800,
                letterSpacing: -0.3, color: 'var(--text-1)',
              }}>
                איזה שירות צריך?
              </h3>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {visibleServices.map((service, index) => {
                  const active = chosen.includes(service.value);
                  return (
                    <motion.button
                      key={service.value}
                      type="button"
                      onClick={() => {
                        onPickService?.(service.value);
                        // ── THE ANSWER FOLDS, EVERY TIME ────────────────────
                        // A row of services that stays open after the choice
                        // gives no sign that the question was answered, and the
                        // next thing on the screen (the description) is what the
                        // publisher is looking for by then. The chosen service
                        // remains as its own bubble with the "+" beside it, so
                        // adding another is one tap away.
                        setAddingMore(false);
                      }}
                      aria-pressed={active}
                      initial={reduce ? false : { opacity: 0, y: 5 }}
                      animate={{ opacity: 1, y: 0 }}
                      transition={
                        reduce
                          ? { duration: 0 }
                          : { duration: 0.2, delay: Math.min(index * 0.03, 0.3), ease: [0.32, 0.72, 0, 1] }
                      }
                      whileTap={reduce ? undefined : { scale: 0.96 }}
                      className="j-svc-chip"
                      style={{
                        display: 'inline-flex', alignItems: 'center', gap: 6,
                        borderRadius: 999,
                        border: `1.5px solid ${active ? 'var(--brand-primary)' : 'var(--border-1)'}`,
                        background: active ? 'var(--brand-primary)' : 'var(--surface-2)',
                        color: active ? '#ffffff' : 'var(--text-1)',
                        fontWeight: 700, whiteSpace: 'nowrap',
                        fontFamily: 'inherit', cursor: 'pointer',
                        transition: 'background 0.16s, border-color 0.16s, color 0.16s',
                        WebkitTapHighlightColor: 'transparent',
                      }}
                    >
                      {active && <Check size={15} strokeWidth={3} />}
                      {labelOf(service.value, globalMap?.[service.value], service.label)}
                    </motion.button>
                  );
                })}

                {/* ── THE REST OF THE TRADE, NAMED AND COUNTED ────────────────
                    One quiet control at the end of the row: it says how many are
                    behind it, so a publisher looking for a rarer service knows
                    it exists instead of concluding the list is complete. It is
                    the same shape as a chip and never competes with one. */}
                {hiddenServices.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setAllServices((v) => !v)}
                    aria-expanded={allServices}
                    className="j-svc-chip"
                    style={{
                      display: 'inline-flex', alignItems: 'center', gap: 5,
                      borderRadius: 999,
                      border: '1.5px dashed var(--border-2)',
                      background: 'transparent',
                      color: 'var(--brand-primary)',
                      fontWeight: 800, whiteSpace: 'nowrap',
                      fontFamily: 'inherit', cursor: 'pointer',
                      WebkitTapHighlightColor: 'transparent',
                    }}
                  >
                    {allServices ? 'פחות שירותים' : `שירותים נוספים (${hiddenServices.length})`}
                    <ChevronDown
                      size={15}
                      strokeWidth={2.6}
                      style={{ transition: 'transform 0.18s ease', transform: allServices ? 'rotate(180deg)' : 'none' }}
                    />
                  </button>
                )}
              </div>
            </>
          ) : (
            // The answer, folded: what was chosen and the one control that adds
            // another. Tapping the bubble opens the list again, exactly like +.
            <div style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8 }}>
              {chosen.map((value) => (
                <button
                  key={value}
                  type="button"
                  className="j-pub-pill"
                  onClick={() => setAddingMore(true)}
                >
                  <span style={{ display: 'flex', color: 'var(--brand-primary)' }}>
                    <Check size={16} strokeWidth={3} />
                  </span>
                  {labelOf(value, globalMap?.[value], services.find(s => s.value === value)?.label)}
                </button>
              ))}
              <button
                type="button"
                className="j-pub-add"
                aria-label="הוספת שירות"
                onClick={() => setAddingMore(true)}
              >
                <Plus size={20} strokeWidth={2.6} />
              </button>
            </div>
          )}
        </div>
      )}

      {/* ── 3. THE WORDS AND THE MEDIA ──────────────────────────────────────
          The description section exactly as it already is — field, photos,
          video, dictation and the existing AI help — only now it arrives after
          the choice instead of in front of it. */}
      <AnimatePresence initial={false}>
        {hasService && (
          <motion.div key="description" ref={descRef} {...openSection}>
            <div style={{ paddingTop: 22 }}>
              <h3 style={{
                margin: 0, fontSize: 17, fontWeight: 800,
                letterSpacing: -0.3, color: 'var(--text-1)',
              }}>
                {/* "לא חובה" is said only where it is true: a defined service
                    already describes the job, so the box is an offer. Choosing
                    "אחר" is the one case that makes it a requirement, and then
                    the label must not promise otherwise. */}
                {descriptionRequired ? 'תיאור המשימה' : 'תיאור המשימה (לא חובה)'}
              </h3>
              <p style={{
                margin: '7px 0 11px', fontSize: 13.5, lineHeight: 1.5,
                color: 'var(--text-2)',
              }}>
                {descriptionRequired
                  ? 'בבחירת ״אחר׳ ספרו בקצרה מה צריך — בכתב או בהקלטה.'
                  : 'אפשר להוסיף פרטים, תמונה או הקלטה.'}
              </p>
              {children}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ── THE FORM'S OWN SIZES ──────────────────────────────────────────────
          A phone gives the chips and the tiles all the width they need; a
          computer gives them far more than they use, which is what made four
          category tiles stretch across the screen with a small icon marooned in
          the middle of each, and the chips read as tiny next to the page. The
          sizes below are the same design, set for the room it actually has. */}
      <style>{`
        .j-firststep { width: 100%; }
        .j-pub-pill {
          display: inline-flex; align-items: center; gap: 8px;
          height: 40px; padding: 0 12px 0 14px; border-radius: 999px;
          background: var(--surface-2); border: 1px solid var(--border-1);
          color: var(--text-1); font-family: inherit;
          font-size: 14.5px; font-weight: 800; cursor: pointer;
          -webkit-tap-highlight-color: transparent;
        }
        .j-svc-chip { height: 44px; padding: 0 16px; font-size: 14.5px; }
        /* The one control that opens the service list again: the same height and
           the same quiet surface as the chosen bubble it sits beside, so it
           reads as "another one of these" rather than as a second action. */
        .j-pub-add {
          display: inline-flex; align-items: center; justify-content: center;
          width: 40px; height: 40px; border-radius: 999px;
          background: var(--surface-2); border: 1.5px dashed var(--brand-primary);
          color: var(--brand-primary); cursor: pointer;
          -webkit-tap-highlight-color: transparent;
        }
        @media (min-width: 700px) {
          .j-pub-pill { height: 48px; padding: 0 16px 0 18px; font-size: 16.5px; gap: 10px; }
          .j-svc-chip { height: 52px; padding: 0 22px; font-size: 16.5px; gap: 8px; }
          .j-pub-add { width: 48px; height: 48px; }
        }
      `}</style>
    </div>
  );
}