import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

/**
 * generateTaskTitleAI — one concise title for a task description.
 *
 * Core integrations are not callable from the browser, so the publish form asks
 * this function instead. The prompt is the same one the form used to send; only
 * the call moved. The caller's own heuristic fallback is unchanged and still
 * runs whenever this returns nothing usable.
 */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);

    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const description = typeof body?.description === 'string' ? body.description.trim() : '';
    if (description.length < 5) return Response.json({ title: '' });

    const result: any = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: `אתה יוצר כותרות קצרות למשימות באפליקציית עבודות בעברית.
קרא את תיאור המשימה המלא וצור כותרת אחת תמציתית שמתארת את כל היקף העבודה — לא רק את השורה הראשונה.
אם מוזכרות מספר עבודות, כלול את כולן בקצרה (מותר להשתמש ב"ועוד" בסוף אם אין מקום).
התעלם מברכות (היי/שלום), שעות ותאריכים. התמקד במה שצריך לעשות.
אורך מקסימלי: 60 תווים. ללא סימני פיסוק בסוף.

תיאור:
${description}

השב בלבד עם JSON תקין: {"title": "<הכותרת>"}`,
      response_json_schema: {
        type: 'object',
        properties: { title: { type: 'string' } },
      },
    });

    const title = (result?.title || '').trim();
    return Response.json({ title });
  } catch (error: any) {
    console.error('generateTaskTitleAI error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}