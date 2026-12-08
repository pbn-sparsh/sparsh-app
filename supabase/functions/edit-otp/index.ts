// "Edit your response": sends a 6 digit code on WhatsApp to the registered number.
// Open to guests (no login). The code is never returned; only its hash is stored (create_edit_otp, migration 0013).
// Body: { phone, chapter }  Answer (always 200): { ok: true } or { error: not_found | rate_limited | locked | closed | send_failed | invalid }
//
// Secrets: WAPANEL_API_KEY (already set). Optional: WA_TEMPLATE_OTP (default auth_otp_code),
//          WA_OTP_LANGUAGE (default en_US), WAPANEL_BASE_URL (same as send-whatsapp).
// Deploy:  supabase functions deploy edit-otp --no-verify-jwt
import { createClient } from '@supabase/supabase-js';

const env = (k: string, d = '') => Deno.env.get(k) ?? d;
const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });

const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Authentication template with a "Copy code" button: the code goes in the body and in the button.
async function sendOtp(phone: string, code: string) {
  const res = await fetch(env('WAPANEL_BASE_URL', 'https://api.dev.whpanel.webito.cloud/api') + '/developer/send-template', {
    method: 'POST',
    headers: { 'x-api-key': env('WAPANEL_API_KEY'), 'Content-Type': 'application/json' },
    body: JSON.stringify({
      to: '91' + phone,
      templateName: env('WA_TEMPLATE_OTP', 'auth_otp_code'),
      language: env('WA_OTP_LANGUAGE', 'en_US'),
      components: [
        { type: 'body', parameters: [{ type: 'text', text: code }] },
        { type: 'button', sub_type: 'url', index: '0', parameters: [{ type: 'text', text: code }] },
      ],
    }),
  });
  const text = await res.text();
  let parsed: any = {};
  try { parsed = JSON.parse(text); } catch { /* keep text */ }
  if (!res.ok || parsed.success === false) throw new Error(`WAPANEL ${res.status}: ${parsed.message ?? text.slice(0, 200)}`);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const body = await req.json().catch(() => ({}));
  const phone = String(body.phone ?? '').replace(/\D/g, '').slice(-10);
  const chapter = typeof body.chapter === 'string' ? body.chapter.slice(0, 40) : '';
  if (!/^[6-9]\d{9}$/.test(phone) || !chapter) return json({ error: 'invalid' });

  const ip = (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  const code = String(crypto.getRandomValues(new Uint32Array(1))[0] % 1_000_000).padStart(6, '0');

  const { data: id, error } = await sb.rpc('create_edit_otp', { p_phone: phone, p_chapter: chapter, p_ip: ip, p_code: code });
  if (error) {
    const known = /rate_limited|otp_locked|edit_closed/.exec(error.message)?.[0];
    if (!known) console.error('create_edit_otp failed:', error.message);
    return json({ error: known === 'otp_locked' ? 'locked' : known === 'edit_closed' ? 'closed' : known ?? 'send_failed' });
  }
  if (!id) return json({ error: 'not_found' });

  try {
    await sendOtp(phone, code);
  } catch (e) {
    console.error('OTP send failed:', e instanceof Error ? e.message : e);
    await sb.from('edit_otps').delete().eq('id', id); // a failed send must not use up the guest's limit
    return json({ error: 'send_failed' });
  }
  return json({ ok: true });
});
