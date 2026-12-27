/**
 * descriptionCategoryMatch — which OFFERED service does this text describe?
 *
 * ── WHY THIS EXISTS ────────────────────────────────────────────────────────
 * The publish form asks for the service FIRST and the description after it, but
 * people write the other way round: they describe the job in their own words and
 * pick a service from a list that may not use the same word. When the two
 * disagreed the form only drew a small orange line under the field, and the
 * publish then failed on the server with no explanation — the publisher was left
 * with "it doesn't publish and I don't know why".
 *
 * The service is therefore allowed to FOLLOW the description. Every keyword is
 * already in the app (each category owns its own list, and a service inherits
 * its parent's), so this is a local decision with no request and no AI call.
 *
 * It NEVER guesses against the publisher: it only answers when the selected
 * service has no keyword in the text at all and another OFFERED service does.
 * A tie is broken toward the broader category, because "אינסטלציה" is right when
 * the text says "מטפטף" — the exact job can stay the publisher's to refine.
 */
import { ancestorsOf } from '@/lib/brand/categoryTree';
import { countKeywordHits, textMentions } from '@/lib/keywordMatch';

/**
 * How many of a service's own keywords the text contains — as WORDS.
 *
 * It used to count substrings, which made "הרכבת שולחן אוכל" score 1 for the car
 * service (the letters of "רכב" sit inside "הרכבת") and could switch a handyman
 * task to רכב. See keywordMatch.js.
 */
export function keywordScore(text, keywords = [], { fuzzy = false } = {}) {
  if (!String(text || '').trim()) return 0;
  return countKeywordHits(text, keywords, { fuzzy });
}

/**
 * The offered service this text describes, or null.
 *
 * @param text        title + description, as the publisher wrote it
 * @param services    the OFFERED service keys (the Brand's own catalogue)
 * @param keywordsFor (key) => string[] — a service's keywords, parent-inclusive
 * @param map         the global category map, used only to break a tie
 * @param currentKey  the service already selected; returned unchanged when it
 *                    matches, so a matching choice is never traded for another
 */
export function bestServiceForText({ text, services, keywordsFor, map, currentKey }) {
  const combined = String(text || '');
  if (combined.trim().length < 12) return null;

  const scores = (services || []).map((key) => ({
    key,
    score: keywordScore(combined, keywordsFor(key)),
    depth: ancestorsOf(map?.[key], map || {}).length,
  }));

  // ── A SERVICE WITH NO KEYWORDS OF ITS OWN CANNOT BE JUDGED ───────────────
  // The global catalogue's services ("הרכבת רהיטים", "תליית טלוויזיות", …) own
  // their questions but no keyword list, so the text can never "match" them —
  // and that made them lose EVERY comparison. A publisher picked "הרכבת רהיטים",
  // wrote the job out, and the form silently traded their choice for carpentry,
  // whose legacy keyword "הרכבת ריהוט" does appear in the text. Pressing publish
  // re-ran the same comparison, switched the service again and returned, so the
  // button never published anything. When there is nothing to compare, the
  // publisher's own choice is the answer.
  const currentKeywords = keywordsFor(currentKey) || [];
  const current = scores.find((entry) => entry.key === currentKey);

  const best = scores
    .filter((entry) => entry.score > 0)
    .sort((a, b) => (b.score - a.score) || (a.depth - b.depth))[0];

  // ── A SERVICE WITH NO KEYWORDS STILL LISTENS TO THE TEXT ──────────────────
  // The chosen service cannot be compared when it owns no words at all (several
  // catalogue services have none), and keeping it unconditionally meant the
  // description could never move a choice like that — the form simply ignored
  // everything written. It keeps its place while the text names NOBODY; the
  // moment another service's own word appears, the text is the better evidence.
  if (current && !currentKeywords.length) {
    // …except the catch-all. "אחר" is the publisher saying no trade fits, which
    // is a decision rather than a guess, so it is never moved on a keyword.
    const catchAll = currentKey === 'other' || /_other$/.test(currentKey || '');
    if (catchAll) return currentKey;
    return best ? best.key : currentKey;
  }

  // The service already chosen is read with the generous reading, so a choice
  // that plausibly fits the text is never traded away for a weaker one — but it
  // is only kept while it is still the STRONGEST match. The text is written one
  // word at a time, so a service decided early must keep following it: once
  // another offered service matches more of the text than the chosen one does,
  // the choice moves. A fuzzy-only fit (no exact keyword, score 0) is kept
  // unless the other service matches at least twice as clearly.
  if (current) {
    const keeps = current.score > 0
      || textMentions(combined, currentKeywords, { fuzzy: true });
    const threshold = current.score > 0 ? current.score : 1;
    if (keeps && (!best || best.score <= threshold)) return currentKey;
    if (!keeps && !best) return null;
  }

  return best ? best.key : null;
}