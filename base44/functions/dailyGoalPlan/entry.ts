import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

/**
 * dailyGoalPlan — the Daily Goal screen's AI work plan.
 *
 * Core integrations are not callable from the browser, so the screen sends the
 * numbers it already knows and this function builds the prompt and returns the
 * plan. Nothing about the prompt or the response shape changed.
 */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);

    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const {
      goal = 0,
      earned = 0,
      remaining = 0,
      radius = 0,
      category_note = '',
      tasks = [],
      respond_lang = '',
    } = body || {};

    const plan = await base44.asServiceRole.integrations.Core.InvokeLLM({
      prompt: `אתה עוזר לעובד עצמאי בפלטפורמת Joba24 לתכנן את יום העבודה שלו.
      
מטרת ההכנסה של היום: ₪${goal}
הכנסה עד כה היום: ₪${earned}
נותר להרוויח: ₪${remaining}
רדיוס חיפוש: ${radius} ק"מ
${category_note}

משימות פתוחות זמינות באזור:
${JSON.stringify(tasks, null, 2)}

בחר את השילוב הטוב ביותר של משימות שיעזרו לעובד להגיע ליעד שלו.
תן עצות מעשיות וממוקדות. ${respond_lang}.`,
      response_json_schema: {
        type: 'object',
        properties: {
          summary: { type: 'string' },
          recommended_tasks: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                title: { type: 'string' },
                price: { type: 'number' },
                reason: { type: 'string' },
              },
            },
          },
          total_potential: { type: 'number' },
          tip: { type: 'string' },
        },
      },
    });

    return Response.json(plan || {});
  } catch (error: any) {
    console.error('dailyGoalPlan error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}