// Sends the Sparsh 2027 WhatsApp thank-you (template sparsh_2027_entry_pass: image header = the guest's QR) through the WAPANEL Developer API.
// Contract used: POST {WAPANEL_BASE_URL}/developer/send-template  header x-api-key
//   body { to, templateName, language, parameters? , components? }
//
// Callers:
//   1. Database webhook on INSERT into public.registrations, header  x-webhook-secret: <WEBHOOK_SECRET>
//   2. A signed-in super admin (Authorization: Bearer <user JWT>) with { id } to resend one, or { sweep: true } to retry all pending/failed.
//
// Secrets (supabase secrets set ...):
//   WAPANEL_API_KEY, WEBHOOK_SECRET, WA_TEMPLATE_ATTENDING, WA_TEMPLATE_DECLINED
// Optional: WAPANEL_BASE_URL (default dev), WA_LANGUAGE (default gu),
//           WA_BODY_VARS: body variables as name:field pairs, e.g. contact_name:fullName (fields: fullName, chapter, adults, kids, code)
//           WA_NAMED_PARAMS: 'true' (default) sends parameter_name for each variable; 'false' sends them positionally
import { createClient } from '@supabase/supabase-js';
import { buildPassPng, renderCard, type Image } from './pass.ts';

const env = (k: string, d = '') => Deno.env.get(k) ?? d;
const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

const CHAPTERS: Record<string, string> = {
  'SRT-Alpha': 'SRT – Alpha', 'SRT-Beta': 'SRT – Beta', 'SRT-Gamma': 'SRT – Gamma', 'SRT-Delta': 'SRT – Delta',
  'SRT-Epsilon': 'SRT – Epsilon', 'SRT-Omega': 'SRT – Omega', 'SRT-Sigma': 'SRT – Sigma', 'SRT-Ethos': 'SRT – Ethos',
  'ANK-Alchemist': 'ANK – Alchemist', 'ANK-Benzene': 'ANK – Benzene', 'ANK-Carbon': 'ANK – Carbon',
  'VAPI-Oxygen': 'Vapi – Oxygen', 'NAV-Salt': 'Navsari – Salt',
};

// The admin dashboard calls this function from the browser, so it must answer CORS preflight requests.
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-webhook-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Returns null when allowed, otherwise a short reason (safe to show; contains no secrets).
async function authorize(req: Request): Promise<string | null> {
  const secret = env('WEBHOOK_SECRET');
  const sent = req.headers.get('x-webhook-secret');
  if (sent) {
    if (!secret) return 'webhook_secret_not_configured';
    return sent === secret ? null : 'webhook_secret_mismatch';
  }
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return 'no_credentials';
  const { data, error } = await sb.auth.getUser(auth.slice(7));
  if (error || !data.user) return 'invalid_login: ' + (error?.message ?? 'no user');
  const { data: staff, error: e2 } = await sb.from('staff').select('role').eq('user_id', data.user.id).maybeSingle();
  if (e2) return 'staff_lookup_failed: ' + e2.message;
  return staff?.role === 'super' ? null : 'not_super_admin';
}

async function sendTemplate(to: string, templateName: string, body: Record<string, unknown>) {
  const res = await fetch(env('WAPANEL_BASE_URL', 'https://api.dev.whpanel.webito.cloud/api') + '/developer/send-template', {
    method: 'POST',
    headers: { 'x-api-key': env('WAPANEL_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({ to, templateName, language: env('WA_LANGUAGE', 'gu'), ...body }),
  });
  const text = await res.text();
  let parsed: any = {};
  try { parsed = JSON.parse(text); } catch { /* keep text */ }
  if (!res.ok || parsed.success === false) throw new Error(`WAPANEL ${res.status}: ${parsed.message ?? text.slice(0, 200)}`);
  return parsed.data ?? {};
}

async function sendOne(id: string): Promise<'sent' | 'failed' | 'skipped'> {
  // Claim the row so two triggers can never send the same message twice.
  const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
  const { data: claimed } = await sb
    .from('registrations')
    .update({ wa_status: 'sending', wa_updated_at: new Date().toISOString() })
    .eq('id', id)
    .or(`wa_status.is.null,wa_status.eq.failed,and(wa_status.eq.sending,wa_updated_at.lt.${cutoff})`)
    .select('*')
    .maybeSingle();
  if (!claimed) return 'skipped';

  const fail = async (msg: string) => {
    await sb.from('registrations').update({ wa_status: 'failed', wa_error: msg.slice(0, 300), wa_attempts: claimed.wa_attempts + 1, wa_updated_at: new Date().toISOString() }).eq('id', id);
    return 'failed' as const;
  };

  try {
    const to = '91' + String(claimed.phone).replace(/\D/g, '').slice(-10);
    const values: Record<string, string> = {
      fullName: claimed.full_name,
      chapter: CHAPTERS[claimed.chapter_id] ?? claimed.chapter_id,
      adults: String(claimed.adults),
      kids: String(claimed.kids),
      code: claimed.code,
    };
    const named = env('WA_NAMED_PARAMS', 'true') === 'true';
    const bodyParams = env('WA_BODY_VARS', 'contact_name:fullName')
      .split(',')
      .map((pair) => pair.trim().split(':'))
      .map(([name, field]) => ({ type: 'text', ...(named ? { parameter_name: name } : {}), text: values[field ?? name] ?? '' }));
    const bodyComponent = bodyParams.length ? [{ type: 'body', parameters: bodyParams }] : [];

    let result;
    if (!claimed.attending) {
      const tpl = env('WA_TEMPLATE_DECLINED');
      if (!tpl) return (await sb.from('registrations').update({ wa_status: 'skipped' }).eq('id', id), 'skipped');
      result = await sendTemplate(to, tpl, { components: bodyComponent });
    } else {
      const tpl = env('WA_TEMPLATE_ATTENDING');
      if (!tpl) return await fail('WA_TEMPLATE_ATTENDING is not set');
      let image: Image;
      try {
        image = await renderCard({
          code: claimed.code, name: claimed.full_name, chapter: CHAPTERS[claimed.chapter_id] ?? claimed.chapter_id,
          adults: claimed.adults, kids: claimed.kids, photo: claimed.photo ?? '',
        });
      } catch (e) {
        console.error('full pass failed, sending plain QR:', e instanceof Error ? e.message : e);
        image = { bytes: buildPassPng(claimed.code), type: 'image/png' };
      }
      // Unguessable file name: registration id + random token.
      const path = `${claimed.id}-${crypto.randomUUID().replaceAll('-', '')}.${image.type === 'image/jpeg' ? 'jpg' : 'png'}`;
      const up = await sb.storage.from('passes').upload(path, image.bytes, { contentType: image.type, upsert: true });
      if (up.error) return await fail('Upload failed: ' + up.error.message);
      const url = sb.storage.from('passes').getPublicUrl(path).data.publicUrl;
      await sb.from('registrations').update({ pass_url: url }).eq('id', id);

      result = await sendTemplate(to, tpl, {
        components: [{ type: 'header', parameters: [{ type: 'image', image: { link: url } }] }, ...bodyComponent],
      });
    }
    await sb.from('registrations').update({ wa_status: 'sent', wa_message_id: result.wamid ?? result.messageId ?? null, wa_error: null, wa_attempts: claimed.wa_attempts + 1, wa_updated_at: new Date().toISOString() }).eq('id', id);
    return 'sent';
  } catch (e) {
    return await fail(e instanceof Error ? e.message : String(e));
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const denied = await authorize(req);
  if (denied) return json({ error: 'unauthorized', reason: denied }, 401);
  const body = await req.json().catch(() => ({}));
  const id: string | undefined = body.id ?? body.record?.id;

  if (id) return json({ result: await sendOne(id) });

  if (body.sweep) {
    const cutoff = new Date(Date.now() - 10 * 60 * 1000).toISOString();
    const { data } = await sb
      .from('registrations')
      .select('id')
      .or(`wa_status.is.null,wa_status.eq.failed,and(wa_status.eq.sending,wa_updated_at.lt.${cutoff})`)
      .limit(10); // each pass is rendered here, so keep one request within the CPU limit
    const counts: Record<string, number> = { sent: 0, failed: 0, skipped: 0 };
    for (const r of data ?? []) counts[await sendOne(r.id)]++;
    return json({ counts, remaining: (data?.length ?? 0) === 10 });
  }
  return json({ error: 'id or sweep required' }, 400);
});
