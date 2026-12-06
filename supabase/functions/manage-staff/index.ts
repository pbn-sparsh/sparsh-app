// Super-admin only: add / list / remove desk volunteers. Uses the service role, which never leaves the server.
// Body: { action: 'add', name, email, password, role: 'gate'|'super' } | { action: 'remove', userId }
import { createClient } from '@supabase/supabase-js';

const env = (k: string) => Deno.env.get(k) ?? '';
const sb = createClient(env('SUPABASE_URL'), env('SUPABASE_SERVICE_ROLE_KEY'), { auth: { persistSession: false } });
const cors = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'Content-Type': 'application/json' } });

// Returns the caller's user id when they are a super admin, else a reason string.
async function superCaller(req: Request): Promise<{ id: string } | { reason: string }> {
  const auth = req.headers.get('Authorization') ?? '';
  if (!auth.startsWith('Bearer ')) return { reason: 'no_credentials' };
  const { data, error } = await sb.auth.getUser(auth.slice(7));
  if (error || !data.user) return { reason: 'invalid_login' };
  const { data: staff, error: e2 } = await sb.from('staff').select('role').eq('user_id', data.user.id).maybeSingle();
  if (e2) return { reason: 'staff_lookup_failed: ' + e2.message };
  return staff?.role === 'super' ? { id: data.user.id } : { reason: 'not_super_admin' };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: cors });
  if (req.method !== 'POST') return json({ error: 'method' }, 405);
  const who = await superCaller(req);
  if ('reason' in who) return json({ error: 'unauthorized', reason: who.reason }, 401);
  const b = await req.json().catch(() => ({}));

  if (b.action === 'add') {
    const name = String(b.name ?? '').trim().slice(0, 80);
    const email = String(b.email ?? '').trim().toLowerCase();
    const password = String(b.password ?? '');
    const role = b.role === 'super' ? 'super' : 'gate';
    if (!name) return json({ error: 'Name is required' }, 400);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) return json({ error: 'Valid email is required' }, 400);
    if (password.length < 8) return json({ error: 'Password must be at least 8 characters' }, 400);
    const { data, error } = await sb.auth.admin.createUser({ email, password, email_confirm: true });
    if (error || !data.user) return json({ error: error?.message ?? 'Could not create user' }, 400);
    const { error: e2 } = await sb.from('staff').insert({ user_id: data.user.id, role, name, email });
    if (e2) {
      await sb.auth.admin.deleteUser(data.user.id); // do not leave a login without a staff row
      return json({ error: e2.message }, 500);
    }
    return json({ ok: true, userId: data.user.id });
  }

  if (b.action === 'remove') {
    const userId = String(b.userId ?? '');
    if (!userId) return json({ error: 'userId required' }, 400);
    if (userId === who.id) return json({ error: 'You cannot remove yourself' }, 400);
    const { error } = await sb.auth.admin.deleteUser(userId); // staff row goes with it (on delete cascade)
    if (error) return json({ error: error.message }, 400);
    return json({ ok: true });
  }
  return json({ error: 'unknown action' }, 400);
});
