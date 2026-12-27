import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

/**
 * suggestTaskPrice — the AI price analysis for the publish form.
 *
 * Core integrations are not callable from the browser, so the whole analysis
 * call lives here. It receives the SAME structured inputs the form already
 * gathers (category, description, structured form details, distance, photos,
 * our own completed-task prices, the category's price range) and returns the
 * model's raw verdict.
 *
 * The deterministic part — clamping the range to the category, covering the
 * materials bill, guaranteeing a real spread — stays in the app, unchanged.
 */

const LANG_NAMES: Record<string, string> = {
  he: 'Hebrew', en: 'English', ar: 'Arabic', es: 'Spanish', fr: 'French',
  ru: 'Russian', fil: 'Filipino', hi: 'Hindi', zh: 'Chinese',
};

export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);

    // ── A VISITOR FILLING THE FORM MAY SEE A RECOMMENDATION ──────────────────
    // Sign-in is asked for at the PUBLISH step, so the whole form — this
    // recommendation included — has to work before it. Requiring a signed-in
    // user here made the price card fail for every guest, which is exactly the
    // audience the form is written for. Nothing is written or charged to anyone
    // by this call: it returns a number and nothing else.
    await base44.auth.me().catch(() => null);

    const body = await req.json().catch(() => ({}));
    const {
      category = '',
      category_label = '',
      estimated_time = '',
      description = '',
      location = '',
      is_hourly = false,
      distance = null,
      images = [],
      lang = 'he',
      details_text = '',
      requirements_text = '',
      history = null,
      config_range = null,
    } = body || {};

    if (!config_range || typeof config_range.min !== 'number' || typeof config_range.max !== 'number') {
      return Response.json({ error: 'config_range required' }, { status: 400 });
    }

    const configRange = config_range;
    const isHourly = is_hourly === true;
    const catLabel = String(category_label || '').trim() || category;
    const photoUrls = Array.isArray(images) ? images.filter(Boolean).slice(0, 4) : [];
    const hasPhotos = photoUrls.length > 0;

    const unit = isHourly ? 'לשעה אחת' : 'לכל המשימה המלאה';
    const langName = LANG_NAMES[lang] || 'English';
    const distanceLine = distance != null
      ? `מרחק בין מוצא ליעד: ${distance < 1 ? `${Math.round(distance * 1000)} מטר` : `${Number(distance).toFixed(1)} ק"מ`}\nעלות דלק וזמן נסיעה: יש להוסיף למחיר כ-${Math.max(2, Math.round(distance * 2.5))}–${Math.max(4, Math.round(distance * 4))} ₪ עבור דלק ובלאי`
      : '';
    const historyLine = history
      ? `מחירים אמיתיים ששולמו בפלטפורמה שלנו עבור משימות ${catLabel} שהושלמו: חציון ₪${history.median}, טווח ₪${history.min}–₪${history.max} (מתוך ${history.count} משימות). זהו הנתון האמין ביותר — תן לו משקל גבוה.`
      : '';

    const photoInstructions = hasPhotos
      ? `מצורפות ${photoUrls.length} תמונות של הבעיה בפועל. נתח אותן בעיון:
- זהה מהי הבעיה המדויקת (סוג הנזק, איזה חלק או רכיב, גודל ומורכבות)
- הערך מהי העבודה הנדרשת לתיקון
- הערך אילו חומרים או חלקים יידרשו ומה עלותם המשוערת בישראל
אם התמונה לא ברורה או לא רלוונטית, ציין זאת בשדה identified והחזר רמת ביטחון נמוכה.`
      : 'לא צורפו תמונות — בסס את ההערכה על התיאור בלבד.';

    const structuredBlock = (details_text || '').trim()
      ? `\nפרטים מובנים שהמפרסם מילא בטופס — קריטיים לתמחור, התחשב בכל אחד מהם:\n${details_text.trim()}\n`
      : '';
    const requirementsBlock = (requirements_text || '').trim()
      ? `\nדרישות שהמפרסם סימן: ${requirements_text.trim()}\n`
      : '';

    const prompt = `
אתה מומחה תמחור בכיר לפלטפורמת עבודות קטנות בישראל (בסגנון TaskRabbit / Fixlers).
הערך את הג'ובה הבאה והחזר המלצת מחיר מקצועית. המחיר הוא ${unit}.

קטגוריה: ${catLabel}
סוג תמחור: ${isHourly ? 'לפי שעה' : 'מחיר כולל למשימה'}
${estimated_time ? `זמן משוער: ${estimated_time}` : 'זמן משוער: לא צוין'}
תיאור: ${description || 'לא צוין'}
${structuredBlock}${requirementsBlock}מיקום: ${location || 'לא צוין'}
${distanceLine}
${historyLine}
טווח מחירים מקצועי לקטגוריה זו בישראל 2025: ₪${configRange.min}–₪${configRange.max} ${isHourly ? 'לשעה' : ''}

${photoInstructions}

השתמש בחיפוש אינטרנט כדי לאמת מחירי שוק עדכניים בישראל לתחום ${catLabel}.

השב בלבד עם JSON תקין בפורמט:
{"min": <מספר>, "max": <מספר>, "identified": "<מה זוהה>", "required_work": "<מה נדרש>", "materials": "<פירוט החומרים ועלותם>", "materials_cost_min": <מספר>, "materials_cost_max": <מספר>, "confidence": "high|medium|low", "reason": "<משפט קצר עד 8 מילים>"}

הכללים:
- קרא את כל התיאור בעיון. אם מוזכרות מספר עבודות נפרדות (למשל פירוק ארון + התקנת מכונת כביסה + תיקון מגירות), המחיר הוא סכום כל העבודות יחד, לא מחיר של עבודה אחת.
- אל תתעלם מאף עבודה שמוזכרת בתיאור. ככל שיש יותר עבודות או שהן מורכבות יותר, המחיר עולה בהתאם.
- חובה לשלב בתמחור את הפרטים המובנים מהטופס יחד עם התיאור. דוגמה: בקטגוריית הובלה, אם התיאור מציין שצריך לפרק מקרר — יש להוסיף למחיר גם את הפירוק וההרכבה, ולא רק את ההובלה. כך גם לגבי מספר אנשים, קומות, מעלית, נפח, מרחק ודרישות מיוחדות.
- אם התיאור והפרטים המובנים סותרים זה את זה — הפרטים המובנים מדויקים יותר.
- גם אם התיאור קצר, אל תתעלם מהפרטים המובנים — הם חלק מהעבודה ומהמחיר.
- עלות החומרים (materials_cost_min ו-materials_cost_max) היא עלות החומרים בלבד, בלי שכר עבודה. אם אין חומרים — החזר 0 בשניהם.
- אם לא נדרשים חומרים או חלקים: השאר את שדה materials כמחרוזת ריקה ("") — אסור לכתוב "לא נדרשים חומרים", "אין צורך בחומרים", "לא נדרש" או כל ניסוח שלילי דומה. שדה ריק פשוט לא מוצג למפרסם.
- אל תפרט ציוד שהעובד מקצועי ממילא מביא איתו (מטלית, מברשת, סולם, כלי עבודה בסיסיים) — זה לא חומר שהמפרסם צריך לספק ואין לו מקום בהמלצה.
- עלות החומרים היא רכיב בתוך המחיר הכולל, לא תוספת מעליו. המחיר הכולל חייב תמיד לכסות את עלות החומרים בתוספת שכר עבודה הוגן — לכן min חייב להיות גבוה מ-materials_cost_max. אסור בהחלט להחזיר מחיר כולל שנמוך או שווה לעלות החומרים.
- כשעלות החומרים גבוהה, המחיר הכולל עולה בהתאם ורשאי לחרוג מהטווח המקצועי של הקטגוריה. עלות החומרים עצמה אינה מוגבלת בטווח הקטגוריה.
- בשדה materials פרט את החומרים הנדרשים ואת עלותם המשוערת בישראל בלבד, בהתאמה למספרים שהחזרת בשדות materials_cost_min/materials_cost_max. אין לחזור בשדה זה על המחיר הכולל.
${distanceLine ? `- המרחק בין הכתובות משפיע על המחיר: דלק, בלאי רכב וזמן נסיעה.\n` : ''}- min ו-max חייבים להיות מספרים שלמים מעוגלים לעשרות.
- min תמיד קטן מ-max בפער משמעותי — לפחות 15% מהמחיר (ולא פחות מ-${isHourly ? '10' : '50'} ₪). אסור ש-min יהיה שווה ל-max.
- הטה את ההמלצה לכיוון העליון של הטווח הריאלי כדי שהמשימה תהיה אטרקטיבית לעובדים — עדיף להמליץ על מחיר גבוה יותר שימשוך יותר עובדים מקצועיים.
- מחיר המינימום: ₪${configRange.min} ${isHourly ? 'לשעה' : ''}
- ${isHourly ? 'המחיר הוא לשעה אחת בלבד, לא לכל המשימה' : `כשיש מספר עבודות נפרדות, המחיר יכול לעלות משמעותית על ₪${configRange.max} — הערך כל עבודה בנפרד וסכום אותן`}
- בסס את ההמלצה על מחירי שוק ריאליים בישראל לשנת 2025 לתחום ${catLabel}
- שדות identified, required_work, materials ו-reason חייבים להיות כתובים בשפה הבאה: ${langName}
- שדה confidence חייב להיות בדיוק אחד מהערכים: high, medium, low
`;

    const result: any = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt,
      ...(hasPhotos ? { file_urls: photoUrls } : {}),
      add_context_from_internet: true,
      // gemini_3_flash is the cheapest model that supports BOTH vision
      // (file_urls) and live web search, so analyses stay accurate without the
      // much higher per-call cost of the Pro tier.
      model: 'gemini_3_flash',
      response_json_schema: {
        type: 'object',
        properties: {
          min: { type: 'number' },
          max: { type: 'number' },
          identified: { type: 'string' },
          required_work: { type: 'string' },
          materials: { type: 'string' },
          materials_cost_min: { type: 'number' },
          materials_cost_max: { type: 'number' },
          confidence: { type: 'string' },
          reason: { type: 'string' },
        },
      },
    });

    const verdict = result?.data && typeof result.data === 'object' ? result.data : result;
    return Response.json(verdict || {});
  } catch (error: any) {
    console.error('suggestTaskPrice error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}