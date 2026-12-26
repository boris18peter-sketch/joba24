import { useEffect } from 'react';
import { analyzePrice, priceSignature, peekPrice } from '@/lib/priceInsights';
import { useGlobalCategories, globalFieldChain } from '@/lib/brand/globalCategories';
import { useLanguage } from '@/lib/LanguageContext';

/**
 * usePricePrefetch — works out the price recommendation BEFORE the publisher
 * reaches the price screen.
 *
 * ── WHY THE RECOMMENDATION SEEMED TO BE MISSING ─────────────────────────────
 * The calculation was started by the recommendation card itself, and the card
 * only exists on the price step. So the publisher arrived at "how much do you
 * want to pay?" and the answer to the question they were being asked began
 * loading at that instant — a debounce plus a live market lookup, several
 * seconds of an empty slot exactly where the helpful part should be.
 *
 * The calculation is a pure function of the task's details, and every one of
 * those details is already known on the steps before it. Starting it here means
 * the card opens with its answer already in hand.
 *
 * It is keyed on a signature of exactly those details (see priceInsights), so it
 * runs once per distinct task, never per keystroke, and a result is reused
 * instantly by the card on the price step and by any step the publisher returns
 * to.
 */
export default function usePricePrefetch({
  enabled, category, estimatedTime, description, location, isHourly, distance,
  images, detailsText, requirementsText,
}) {
  const { map } = useGlobalCategories();
  const { lang } = useLanguage();

  const row = category ? map[category] : null;
  const categoryLabel = row
    ? globalFieldChain(row, map).map(n => n.label).filter(Boolean).join(' › ')
    : '';

  const input = {
    category, categoryLabel, estimatedTime, description, location, isHourly,
    distance, images, lang, detailsText, requirementsText,
  };
  const signature = priceSignature(input);

  useEffect(() => {
    if (!enabled || !category) return;
    if (peekPrice(input)) return;
    // Waits for the typing to settle: a description is written in bursts, and a
    // recommendation is only worth calculating for the text as it stands.
    const timer = setTimeout(() => { analyzePrice(input).catch(() => {}); }, 1400);
    return () => clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signature, enabled]);
}