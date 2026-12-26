/**
 * Price insights — the AI price-recommendation engine.
 *
 * Combines three market sources:
 *   1. Our own marketplace history — real prices paid on completed tasks
 *   2. A curated Israeli price database (per-category ranges)
 *   3. A live web search for current market prices
 * and, when the publisher attached photos, a visual analysis of the actual
 * problem (what it is, what work it needs, what materials it costs).
 */

import { base44 } from '@/api/base44Client';
import { fetchPublicTasks } from '@/lib/publicTasks';
import { getCategoryPriceRange } from '@/lib/taskFlowConfig';

// Realistic per-hour rate ranges for hourly categories in the Israeli market (2025).
// Used to constrain LLM suggestions and as a fallback when the LLM is unavailable.
const HOURLY_RATE_RANGES = {
  babysitting:  { min: 35,  max: 70  },
  pets:         { min: 30,  max: 60  },
  elderly_care: { min: 45,  max: 100 },
  tutoring:     { min: 80,  max: 180 },
  fitness:      { min: 100, max: 250 },
};

export function getRateRange(category, isHourly) {
  if (isHourly && HOURLY_RATE_RANGES[category]) {
    return HOURLY_RATE_RANGES[category];
  }
  return getCategoryPriceRange(category);
}

const clampToRange = (value, min, max) => Math.max(min, Math.min(value, max));

// Estimate how many distinct tasks the description contains.
// Multi-task bundles (e.g. a post listing several jobs) should be priced as the
// SUM of the individual tasks, not a single task.
function countDistinctTasks(description) {
  if (!description) return 1;
  const text = description.trim();
  if (!text) return 1;
  const filler = /^(היי|שלום|מחפש|מחפשת|דחוף|אשמח|תודה|שעה|שעות|בוקר|ערב|לילה|0?\d{1,2}:\d{2}|יום|ראשון|שני|שלישי|רביעי|חמישי|שישי|שבת)/i;
  const lines = text.split(/\n+/).map(l => l.trim()).filter(l => l.length > 4 && !filler.test(l));
  const fragments = text.split(/[,\u2022\u05be\u00b7;]/).map(s => s.trim()).filter(s => s.length > 5);
  const estimate = Math.max(lines.length, fragments.length);
  return Math.max(1, Math.min(estimate, 8));
}

// ── Source 1: real prices paid on our own marketplace ──
// Cached per category so typing in the description doesn't re-query on every
// keystroke — one query per category per 5 minutes is plenty.
const HISTORY_TTL = 5 * 60 * 1000;
const historyCache = new Map();

export async function fetchHistoricalPrices(category) {
  if (!category) return null;
  const cached = historyCache.get(category);
  if (cached && Date.now() - cached.ts < HISTORY_TTL) return cached.data;

  let data = null;
  try {
    const tasks = await fetchPublicTasks({ mode: 'completedByCategory', category, limit: 100 });
    const prices = (tasks || [])
      .map(t => Number(t.price))
      .filter(p => Number.isFinite(p) && p > 0)
      .sort((a, b) => a - b);
    // Require a meaningful sample before calling it market data
    if (prices.length >= 5) {
      data = {
        count: prices.length,
        median: prices[Math.floor(prices.length / 2)],
        min: prices[0],
        max: prices[prices.length - 1],
      };
    }
  } catch {
    data = null;
  }
  historyCache.set(category, { ts: Date.now(), data });
  return data;
}

// The LLM is asked for exactly high | medium | low, but normalise defensively
// and fall back to what we actually know about the input.
function normalizeConfidence(raw, hasPhotos, description) {
  const v = String(raw || '').toLowerCase();
  if (v.includes('high') || v.includes('גבוה')) return 'high';
  if (v.includes('low') || v.includes('נמוך')) return 'low';
  if (v.includes('medium') || v.includes('בינוני')) return 'medium';
  if (hasPhotos && (description || '').trim().length > 20) return 'high';
  if (hasPhotos || (description || '').trim().length > 20) return 'medium';
  return 'low';
}

// ── ONE RECOMMENDATION PER SET OF DETAILS ───────────────────────────────────
// The model is asked to reason about live market prices, so two calls with the
// SAME details legitimately return slightly different numbers — and the card
// re-ran on every render-driven input identity change, so a publisher watched a
// range they had already read change under them for no reason they could see.
//
// A recommendation is therefore memoised against a signature of exactly the
// details it was computed from. Same details → the same answer, instantly, for
// as long as the user keeps working on this task (including after stepping back
// and forth through the publish wizard). A detail that actually changes the job
// produces a new signature and therefore a new, honest recommendation.
const RESULT_TTL = 20 * 60 * 1000;
const resultCache = new Map();

export function priceSignature(input) {
  const i = input || {};
  return [
    i.category || '',
    i.isHourly ? 'hourly' : 'total',
    i.estimatedTime || '',
    (i.description || '').trim(),
    i.location || '',
    i.distance == null ? '' : Math.round(Number(i.distance) * 10) / 10,
    (i.images || []).filter(Boolean).join(','),
    (i.detailsText || '').trim(),
    (i.requirementsText || '').trim(),
    i.lang || '',
  ].join('|');
}

/**
 * The recommendation already computed for these exact details, or null.
 *
 * Used to show an answer the moment a card appears (the calculation is started
 * ahead of time on the earlier steps of the form) instead of opening on a
 * spinner for details that were already known.
 */
export function peekPrice(input) {
  const hit = resultCache.get(priceSignature(input));
  if (hit && Date.now() - hit.ts < RESULT_TTL) return hit.data;
  return null;
}

// ── The analysis call ──
// Returns null when the LLM produced nothing usable.
// ── ONE CALCULATION PER SET OF DETAILS, EVEN WHEN TWO SURFACES ASK AT ONCE ──
// The recommendation is now started ahead of the price screen (usePricePrefetch)
// and read back by the card that opens on it. If the card opens before that
// calculation has answered, both would otherwise send the same request: two live
// market lookups for one task, the slower one deciding which figure is read. The
// second caller waits for the first.
const inFlight = new Map();

export async function analyzePrice(input) {
  const signature = priceSignature(input);
  const cachedResult = resultCache.get(signature);
  if (cachedResult && Date.now() - cachedResult.ts < RESULT_TTL) return cachedResult.data;
  if (inFlight.has(signature)) return inFlight.get(signature);

  const run = computePriceAnalysis(input, signature);
  inFlight.set(signature, run);
  try {
    return await run;
  } finally {
    inFlight.delete(signature);
  }
}

async function computePriceAnalysis(input, signature) {
  const { category, categoryLabel, estimatedTime, description, location, isHourly, distance, images, lang, detailsText, requirementsText } = input || {};

  const configRange = getRateRange(category, isHourly);
  const taskCount = countDistinctTasks(description);
  const isMultiTask = !isHourly && taskCount >= 2;
  const photoUrls = Array.isArray(images) ? images.filter(Boolean).slice(0, 4) : [];
  const hasPhotos = photoUrls.length > 0;

  const history = await fetchHistoricalPrices(category);

  // ── THE PROMPT AND THE MODEL CALL LIVE ON THE SERVER ─────────────────────
  // Core integrations are not callable from the browser, so the analysis runs in
  // the `suggestTaskPrice` backend function. It receives the same structured
  // inputs and owns the prompt; the deterministic clamping below stays here.
  const result = await base44.functions
    .invoke('suggestTaskPrice', {
      category,
      category_label: categoryLabel,
      estimated_time: estimatedTime,
      description,
      location,
      is_hourly: isHourly,
      distance,
      images: photoUrls,
      lang,
      details_text: detailsText,
      requirements_text: requirementsText,
      history,
      config_range: configRange,
    })
    .then((res) => res?.data || null)
    .catch(() => null);

  if (!result?.min || !result?.max) return null;

  // For non-hourly multi-task bundles, allow the upper bound to scale up
  // (the market range is per single task; a bundle sums several tasks).
  const categoryCeiling = isHourly
    ? configRange.max
    : isMultiTask
      ? Math.min(configRange.max * Math.min(taskCount + 1, 5), 3000)
      : configRange.max;

  // Materials are a component INSIDE the total price, never an add-on above it,
  // so a recommendation that doesn't even cover the parts bill is meaningless.
  // Whatever the model returned, the range is lifted to cover materials plus a
  // fair labour margin — and the category ceiling rises with it, because the
  // typical range doesn't apply to a job with unusually expensive parts.
  const materialsMax = Math.min(Math.max(0, Number(result.materials_cost_max) || 0), categoryCeiling);
  const hasMaterials = !isHourly && materialsMax > 0;
  const materialsFloor = hasMaterials
    ? materialsMax + Math.max(80, Math.round(materialsMax * 0.4))
    : 0;

  const minFloor = Math.max(configRange.min, materialsFloor);
  const maxCeiling = Math.max(categoryCeiling, hasMaterials ? materialsFloor + 150 : 0);
  const clampedMin = clampToRange(Math.round(result.min / 10) * 10, minFloor, maxCeiling);
  const clampedMax = clampToRange(Math.round(result.max / 10) * 10, minFloor, maxCeiling);
  let finalMin = Math.min(clampedMin, clampedMax);
  let finalMax = Math.max(clampedMin, clampedMax);
  // Guarantee a meaningful spread so we NEVER show a collapsed range like
  // "400–400". Enforce ≥15% (or the hourly minimum) between the two.
  const minSpread = Math.max(isHourly ? 10 : 50, Math.round(finalMax * 0.15 / 10) * 10);
  if (finalMax - finalMin < minSpread) {
    finalMin = Math.max(minFloor, finalMax - minSpread);
    if (finalMax - finalMin < minSpread) finalMax = finalMin + minSpread;
  }

  const analysis = {
    min: finalMin,
    max: finalMax,
    identified: result.identified || '',
    requiredWork: result.required_work || '',
    materials: result.materials || '',
    confidence: normalizeConfidence(result.confidence, hasPhotos, description),
    reason: result.reason || '',
    hasPhotos,
    historyCount: history?.count || 0,
  };
  resultCache.set(signature, { ts: Date.now(), data: analysis });
  return analysis;
}