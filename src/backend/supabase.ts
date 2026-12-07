import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { DeviceStatus, Entry, GateGuest, Session, StaffMember, Suggestion } from '../model';
import type { FormData, PassData, Registration } from '../types';
import { DuplicateError, RateLimitError, type Backend } from './types';

const url = import.meta.env.VITE_SUPABASE_URL as string;
const anon = import.meta.env.VITE_SUPABASE_ANON_KEY as string;
// Created on first use so a build without keys can still load (the local dev backend or the 'not configured' notice).
let client: SupabaseClient | null = null;
const sb = () => (client ??= createClient(url, anon, { auth: { persistSession: true, autoRefreshToken: true } }));

const GUEST_COLS =
  'id,code,full_name,phone,chapter_id,company,thumb,attending,adults,kids,jain,special,created_at,source,wa_status,wa_error,updated_at';

/* eslint-disable @typescript-eslint/no-explicit-any */
const toGuest = (r: any): GateGuest => ({
  id: r.id,
  code: r.code,
  fullName: r.full_name,
  phone: r.phone,
  chapterId: r.chapter_id,
  company: r.company ?? '',
  thumb: r.thumb ?? '',
  attending: r.attending,
  adults: r.adults,
  kids: r.kids,
  jain: r.jain,
  special: r.special ?? '',
  createdAt: r.created_at,
  source: r.source,
  waStatus: r.wa_status ?? null,
  waError: r.wa_error ?? null,
  updatedAt: r.updated_at ?? null,
});

const toEntry = (r: any): Entry => ({
  id: r.id,
  regId: r.reg_id,
  code: r.code,
  adultsIn: r.adults_in,
  kidsIn: r.kids_in,
  deviceId: r.device_id,
  deviceSeq: r.device_seq,
  scannedAt: r.scanned_at,
  receivedAt: r.received_at,
  override: r.override,
  gateName: r.gate_name ?? '',
  byName: r.by_name ?? '',
});

const toPass = (r: any): PassData | null =>
  r ? { code: r.code, fullName: r.full_name, chapterId: r.chapter_id, adults: r.adults, kids: r.kids, photo: r.photo ?? '' } : null;

async function fetchAll(table: string, cols: string): Promise<any[]> {
  // PostgREST caps a response at 1000 rows by default; page through it.
  const out: any[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await sb().from(table).select(cols).order('id').range(from, from + 999);
    if (error) throw error;
    out.push(...(data ?? []));
    if (!data || data.length < 1000) break;
  }
  return out;
}

// The signed-in person is remembered on the phone, so a gate phone that is restarted with no
// internet opens the desk instead of a login screen it cannot use. Removed on sign out.
const REMEMBER = 'sparsh2027.session';
const remembered = (): Session | null => {
  try {
    return JSON.parse(localStorage.getItem(REMEMBER) ?? 'null');
  } catch {
    return null;
  }
};

async function check(): Promise<Session | null> {
  const { data, error } = await sb().auth.getSession();
  const user = data.session?.user;
  if (!user) {
    if (error) throw error; // could not reach the server to renew the login
    return null;
  }
  const { data: staff, error: e2 } = await sb().from('staff').select('role,name').eq('user_id', user.id).maybeSingle();
  if (e2) throw e2;
  if (!staff) return null;
  const email = user.email ?? '';
  return { email, role: staff.role, name: staff.name || email.split('@')[0] };
}

async function role(): Promise<Session | null> {
  const saved = remembered();
  const live = check().then((s) => {
    if (s) localStorage.setItem(REMEMBER, JSON.stringify(s));
    else localStorage.removeItem(REMEMBER);
    return s;
  });
  if (!saved) return live;
  // offline, or a network too slow to answer in 4 s: carry on with the remembered login
  return Promise.race([live.catch(() => saved), new Promise<Session>((r) => setTimeout(r, navigator.onLine ? 4000 : 0, saved))]);
}

// The manage-staff Edge Function answers with { error } and a non-2xx status; surface that text.
async function callStaff(body: Record<string, unknown>) {
  const { error } = await sb().functions.invoke('manage-staff', { body });
  if (!error) return;
  let msg = error.message;
  const ctx = (error as { context?: Response }).context;
  if (ctx && typeof ctx.json === 'function') msg = (await ctx.json().catch(() => null))?.error ?? msg;
  throw new Error(msg);
}

export const supabaseBackend: Backend = {
  mode: 'supabase',
  async submitRegistration(f: FormData) {
    const { data, error } = await sb().rpc('submit_registration', {
      p: {
        full_name: f.fullName,
        phone: f.phone,
        chapter_id: f.chapterId,
        company: f.company,
        email: f.email,
        photo: f.photo,
        thumb: f.thumb,
        attending: f.attending,
        adults: f.adults,
        kids: f.kids,
        jain: f.jain,
        special: f.special,
      },
    });
    if (error) {
      if (/duplicate_phone/.test(error.message)) throw new DuplicateError();
      if (/rate_limited/.test(error.message)) throw new RateLimitError();
      throw error;
    }
    // Not awaited: the pass must not wait for a big upload on a weak network. If it fails,
    // the 800px photo saved with the registration is what gets downloaded.
    if (f.hd) {
      fetch(f.hd)
        .then((r) => r.blob())
        .then((blob) => sb().storage.from('photos').upload(`${data.id}.jpg`, blob, { contentType: 'image/jpeg' }))
        .catch(() => {});
    }
    return { ...f, id: data.id, code: data.code, createdAt: data.created_at, source: 'online' };
  },
  async isRegistered(phone) {
    const { data, error } = await sb().rpc('phone_registered', { p_phone: phone });
    if (error) throw error;
    return data === true;
  },
  async sendSuggestion(name, text) {
    const { error } = await sb().from('suggestions').insert({ name, text });
    if (error) throw error;
  },
  async eventStats() {
    const { data, error } = await sb().rpc('event_stats');
    if (error) throw error;
    return { people: Number(data.people), families: Number(data.families) };
  },
  async findPass(phone, chapterId) {
    const { data, error } = await sb().rpc('find_pass', { p_phone: phone, p_chapter: chapterId });
    if (error) {
      if (/rate_limited/.test(error.message)) throw new RateLimitError();
      throw error;
    }
    return toPass(data);
  },
  async passByCode(code) {
    const { data, error } = await sb().rpc('pass_by_code', { p_code: code });
    if (error) throw error;
    return toPass(data);
  },
  getSession: role,
  async signIn(email, password) {
    localStorage.removeItem(REMEMBER);
    const { error } = await sb().auth.signInWithPassword({ email, password });
    if (error) throw error;
    const s = await role();
    if (!s) {
      await sb().auth.signOut();
      throw new Error('This account is not allowed to use the admin area.');
    }
    return s;
  },
  async signOut() {
    localStorage.removeItem(REMEMBER);
    await sb().auth.signOut();
  },
  async fetchGuestList() {
    return (await fetchAll('registrations', GUEST_COLS)).map(toGuest);
  },
  async fetchGuestIds() {
    return (await fetchAll('registrations', 'id,updated_at')).map((r) => ({ id: r.id as string, updatedAt: (r.updated_at ?? null) as string | null }));
  },
  async fetchGuestsByIds(ids) {
    const out: GateGuest[] = [];
    for (let i = 0; i < ids.length; i += 100) {
      const { data, error } = await sb().from('registrations').select(GUEST_COLS).in('id', ids.slice(i, i + 100));
      if (error) throw error;
      out.push(...(data ?? []).map(toGuest));
    }
    return out;
  },
  async fetchEntries() {
    return (await fetchAll('entries', '*')).map(toEntry);
  },
  async pushEntries(entries) {
    if (!entries.length) return;
    const rows = entries.map((e) => ({
      id: e.id,
      reg_id: e.regId,
      code: e.code,
      adults_in: e.adultsIn,
      kids_in: e.kidsIn,
      device_id: e.deviceId,
      device_seq: e.deviceSeq,
      scanned_at: e.scannedAt,
      override: e.override,
      gate_name: e.gateName ?? null,
      by_name: e.byName ?? null,
    }));
    const { error } = await sb().from('entries').upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw error;
  },
  async pushWalkins(regs) {
    if (!regs.length) return;
    const rows = regs.map((r) => ({
      id: r.id,
      code: r.code,
      full_name: r.fullName,
      phone: r.phone,
      chapter_id: r.chapterId,
      company: r.company,
      email: r.email,
      photo: r.photo,
      thumb: r.thumb,
      attending: true,
      adults: r.adults,
      kids: r.kids,
      jain: r.jain,
      special: r.special,
      created_at: r.createdAt,
      source: 'walkin',
    }));
    const { error } = await sb().from('registrations').upsert(rows, { onConflict: 'id', ignoreDuplicates: true });
    if (error) throw error;
  },
  async heartbeat(d) {
    const { error } = await sb()
      .from('devices')
      .upsert({ id: d.id, name: d.name, seq: d.seq, pending: d.pending, user_name: d.userName ?? null, last_seen: new Date().toISOString() });
    if (error) throw error;
  },
  async fetchDevices() {
    const { data, error } = await sb().from('devices').select('*');
    if (error) throw error;
    return (data ?? []).map((r: any) => ({ id: r.id, name: r.name, lastSeen: r.last_seen, seq: r.seq, pending: r.pending, userName: r.user_name ?? '' }));
  },
  async sendPendingWhatsApp() {
    const { data, error } = await sb().functions.invoke('send-whatsapp', { body: { sweep: true } });
    if (error) throw error;
    const c = data?.counts ?? {};
    return { sent: c.sent ?? 0, failed: c.failed ?? 0, skipped: c.skipped ?? 0 };
  },
  async updateRegistration(id, g) {
    // select() so that a change blocked by the rules is reported instead of silently doing nothing
    const { error } = await sb()
      .from('registrations')
      .update({ full_name: g.fullName, phone: g.phone, chapter_id: g.chapterId, company: g.company, attending: g.attending, adults: g.adults, kids: g.kids, jain: g.jain, special: g.special })
      .eq('id', id)
      .select('id')
      .single();
    if (error?.code === '23505') throw new DuplicateError();
    if (error) throw error;
  },
  async deleteRegistration(id) {
    const { error } = await sb().from('registrations').delete().eq('id', id).select('id').single();
    if (error) throw error;
    await sb().storage.from('photos').remove([`${id}.jpg`]).catch(() => {});
  },
  async resendWhatsApp(id) {
    // the sender only picks up rows that are not already sent
    const { error } = await sb().from('registrations').update({ wa_status: null, wa_error: null }).eq('id', id);
    if (error) throw error;
    const { data, error: e2 } = await sb().functions.invoke('send-whatsapp', { body: { id } });
    if (e2) throw e2;
    return data.result;
  },
  async fetchSuggestions() {
    const { data, error } = await sb().from('suggestions').select('id,name,text,created_at').order('created_at', { ascending: false }).limit(200);
    if (error) throw error;
    return (data ?? []).map((r: any): Suggestion => ({ id: r.id, name: r.name ?? '', text: r.text, createdAt: r.created_at }));
  },
  async listStaff() {
    const { data, error } = await sb().from('staff').select('user_id,name,email,role').order('name');
    if (error) throw error;
    return (data ?? []).map((r: any): StaffMember => ({ userId: r.user_id, name: r.name ?? '', email: r.email ?? '', role: r.role }));
  },
  async addStaff(s) {
    await callStaff({ action: 'add', ...s });
  },
  async removeStaff(userId) {
    await callStaff({ action: 'remove', userId });
  },
  async fetchGuestDetail(id) {
    const { data, error } = await sb().from('registrations').select('photo,email').eq('id', id).single();
    if (error) throw error;
    return { photo: data.photo ?? '', email: data.email ?? '' };
  },
  async fetchPhoto(id) {
    const { data } = await sb().storage.from('photos').download(`${id}.jpg`);
    if (data) return { blob: data, hq: true };
    // walk-ins, older registrations and failed uploads only have the photo kept in the database
    const { photo } = await this.fetchGuestDetail(id);
    return photo ? { blob: await (await fetch(photo)).blob(), hq: false } : null;
  },
  async fetchAllRegistrations(thumbs = true) {
    return (await fetchAll('registrations', thumbs ? GUEST_COLS : GUEST_COLS.replace('thumb,', ''))).map(toGuest);
  },
};
