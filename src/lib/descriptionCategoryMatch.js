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
import { countKeywordHits, textMentions, tokensOf } from '@/lib/keywordMatch';

/**
 * ── A SERVICE'S OWN NAME IS ALSO A WORD IT ANSWERS TO ──────────────────────
 * A trade owns a keyword list, but the SERVICES under it mostly own none — so
 * "יש נזילה במטבח" could only ever name the trade (אינסטלציה), never the job
 * (נזילה), and the category sat on the broad root however precisely the
 * publisher described the work.
 *
 * The catalogue's own label for the service is the missing vocabulary: it is
 * written in the publisher's language, maintained by whoever adds the service,
 * and needs no second list to keep in step. These are the label's words, minus
 * the ones that name no job at all.
 */
const LABEL_STOP = new Set([
  'אחר', 'אחרת', 'שירותי', 'שירות', 'כללי', 'כללית', 'בעיית', 'מגוון',
  'בית', 'עבודה', 'עבודות', 'יומי', 'יומית', 'אישי', 'אישית', 'שונות', 'שונים',
]);

function labelWords(row) {
  return tokensOf(row?.label || '')
    .filter((word) => word.length >= 3 && !LABEL_STOP.has(word));
}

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
 * ── A JOB IS DESCRIBED WITH A VERB; THE CATALOGUE IS WRITTEN WITH A NOUN ────
 * "אני צריך שמישהו ינקה לי את הדירה" names a cleaning job, and every cleaning
 * word in the catalogue is a noun ("ניקוי", "ניקיון"). The keyword lists are
 * matched as WORDS, so a conjugated verb never matched anything — the publisher
 * described one trade and the category stayed on the one they had picked.
 *
 * Each entry maps the forms people actually type onto the catalogue's own word,
 * which is then matched exactly like any other keyword. It is a closed list on
 * purpose: a wrong auto-switch files the task under the wrong trade, so only
 * forms that name ONE job are here.
 */
const VERB_FORMS = {
  'לנקות': 'ניקוי', 'ינקה': 'ניקוי', 'מנקה': 'ניקוי', 'ניקוי': 'ניקוי', 'ניקיון': 'ניקוי',
  'לתקן': 'תיקון', 'תתקן': 'תיקון', 'יתקן': 'תיקון', 'מתקן': 'תיקון', 'תיקונים': 'תיקון',
  'להתקין': 'התקנה', 'מתקין': 'התקנה', 'התקין': 'התקנה', 'התקנה': 'התקנה',
  'להרכיב': 'הרכבה', 'מרכיב': 'הרכבה', 'הרכבה': 'הרכבה', 'הרכיב': 'הרכבה',
  'להעביר': 'הובלה', 'מעביר': 'הובלה', 'להוביל': 'הובלה', 'הובלה': 'הובלה',
  'לצבוע': 'צביעה', 'צובע': 'צביעה', 'צביעה': 'צביעה',
  'לשלוח': 'משלוח', 'שולח': 'משלוח', 'משלוח': 'משלוח',
  'לגזום': 'גיזום', 'גוזם': 'גיזום', 'לכסח': 'גיזום', 'גיזום': 'גיזום',
  'להסיע': 'הסעה', 'מסיע': 'הסעה', 'הסעה': 'הסעה',
  'לפרוץ': 'פריצה', 'פורץ': 'פריצה', 'פריצה': 'פריצה',
  'לתלות': 'תלייה', 'תולה': 'תלייה', 'תלייה': 'תלייה',
  'ללמד': 'לימוד', 'מלמד': 'לימוד', 'לימוד': 'לימוד',
  'לסחוב': 'נשיאה', 'להרים': 'נשיאה', 'להוריד': 'נשיאה', 'להעלות': 'נשיאה', 'נשיאה': 'נשיאה',
};

/** The text plus the catalogue's own word for every verb form it uses. */
function withVerbForms(text) {
  const extra = [];
  for (const raw of String(text || '').split(/[^\p{L}\p{N}]+/u)) {
    if (!raw) continue;
    const word = raw.toLowerCase();
    const canonical = VERB_FORMS[word];
    if (canonical) extra.push(canonical);
  }
  return extra.length ? `${text} ${extra.join(' ')}` : text;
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
  const combined = withVerbForms(String(text || ''));
  if (combined.trim().length < 12) return null;

  const rows = map || {};
  // The words a service answers to: its own keyword list, plus the words of its
  // catalogue label (see LABEL_STOP above).
  const wordsFor = (key) => [...(keywordsFor(key) || []), ...labelWords(rows[key])];

  const scores = (services || []).map((key) => ({
    key,
    score: keywordScore(combined, wordsFor(key)),
    depth: ancestorsOf(rows[key], rows).length,
  }));

  // ── A TRADE IS REFINED BY THE JOB THE TEXT NAMES ─────────────────────────
  // The chosen category can be the broad ROOT ("אינסטלציה"), and a root owns
  // every keyword its children do — so it always out-scored them and the choice
  // never became the actual job, however precisely the publisher wrote it.
  //
  // Here the text is given its say: when the root's own children are on offer
  // and one of them is named by a word that belongs to it ALONE (a sibling's
  // label does not use it), the choice moves to that service. A word several
  // children share — "חשמל" across half the electrical services — names no
  // single job, so it leaves the publisher on the trade rather than guessing.
  const children = (services || []).filter((key) => rows[key]?.parent_key === currentKey);
  if (children.length) {
    const labelCount = new Map();
    for (const key of children) {
      for (const word of new Set(labelWords(rows[key]))) {
        labelCount.set(word, (labelCount.get(word) || 0) + 1);
      }
    }
    const named = scores
      .filter((entry) => children.includes(entry.key)
        && labelWords(rows[entry.key]).some((word) => labelCount.get(word) === 1
          && textMentions(combined, [word], { fuzzy: true })))
      .sort((a, b) => b.score - a.score)[0];
    if (named) return named.key;
  }

  // ── A SERVICE WITH NO KEYWORDS OF ITS OWN CANNOT BE JUDGED ───────────────
  // The global catalogue's services ("הרכבת רהיטים", "תליית טלוויזיות", …) own
  // their questions but no keyword list, so the text can never "match" them —
  // and that made them lose EVERY comparison. A publisher picked "הרכבת רהיטים",
  // wrote the job out, and the form silently traded their choice for carpentry,
  // whose legacy keyword "הרכבת ריהוט" does appear in the text. Pressing publish
  // re-ran the same comparison, switched the service again and returned, so the
  // button never published anything. When there is nothing to compare, the
  // publisher's own choice is the answer.
  const currentKeywords = wordsFor(currentKey);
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