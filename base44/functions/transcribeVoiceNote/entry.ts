import { createClientFromRequest } from 'npm:@base44/sdk@0.8.40';

/**
 * transcribeVoiceNote — speech-to-text for a voice note the app recorded.
 *
 * Core integrations are not callable from the browser, so the two places that
 * record audio (the publish form's description and the chat composer) upload the
 * clip and then ask this function for its text.
 *
 * The caller must be a signed-in user: transcription is billed per call, and it
 * is only ever reached from inside an authenticated flow.
 */
export default async function (req: Request): Promise<Response> {
  try {
    const base44 = createClientFromRequest(req);

    const user = await base44.auth.me().catch(() => null);
    if (!user) return Response.json({ error: 'Unauthorized' }, { status: 401 });

    const body = await req.json().catch(() => ({}));
    const fileUrl = typeof body?.file_url === 'string' ? body.file_url : '';
    if (!fileUrl) return Response.json({ error: 'file_url required' }, { status: 400 });

    const text = await base44.asServiceRole.integrations.Core.TranscribeAudio({ audio_url: fileUrl });

    return Response.json({ text: typeof text === 'string' ? text : '' });
  } catch (error: any) {
    console.error('transcribeVoiceNote error:', error);
    return Response.json({ error: error.message }, { status: 500 });
  }
}