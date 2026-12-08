// DEV-ONLY backend: pretends to be the server using this browser's IndexedDB,
// so the whole flow can be tried without Supabase. Never used in production builds.
import { kvGet, kvSet } from '../kv';
import type { DeviceStatus, Entry, GateGuest, Session, StaffMember, Suggestion } from '../model';
import type { FormData, Registration } from '../types';
import { DuplicateError, DuplicatePersonError, type Backend } from './types';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const makeCode = () => {
  const b = new Uint8Array(10);
  crypto.getRandomValues(b);
  return 'SP27-' + Array.from(b, (x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
};
const strip = (r: Registration): GateGuest => {
  const { photo: _p, email: _e, address: _a, area: _ar, hd: _h, ...rest } = r;
  void _p;
  void _e;
  void _a;
  void _h;
  return rest;
};

export const localBackend: Backend = {
  mode: 'local',
  async submitRegistration(form: FormData) {
    const all = await kvGet<Registration[]>('srv.regs', []);
    if (all.some((r) => r.source === 'online' && r.phone === form.phone)) throw new DuplicateError();
    const same = await this.personRegistered(form.fullName, form.chapterId);
    if (same) throw new DuplicatePersonError(same);
    const reg: Registration = { ...form, id: crypto.randomUUID(), code: makeCode(), createdAt: new Date().toISOString(), source: 'online' };
    await kvSet('srv.regs', [...all, reg]);
    return reg;
  },
  // Dev only: no WhatsApp here, the code is always 123456.
  async sendEditOtp(phone, chapterId) {
    const all = await kvGet<Registration[]>('srv.regs', []);
    return all.some((x) => x.source === 'online' && x.phone === phone && x.chapterId === chapterId) ? 'sent' : 'not_found';
  },
  async verifyEditOtp(phone, code) {
    return code === '123456' ? { token: 'dev-' + phone } : { error: 'wrong' };
  },
  async findResponse(phone, chapterId, token) {
    if (token !== 'dev-' + phone) throw new Error('otp_required');
    const r = (await kvGet<Registration[]>('srv.regs', [])).find((x) => x.source === 'online' && x.phone === phone && x.chapterId === chapterId);
    return r ? { ...r, editCode: r.code, editToken: token, hd: undefined } : null;
  },
  async updateResponse(form) {
    const all = await kvGet<Registration[]>('srv.regs', []);
    const old = all.find((r) => r.code === form.editCode && r.phone === form.phone);
    if (!old) throw new Error('not found');
    const reg = { ...old, ...form, updatedAt: new Date().toISOString() };
    await kvSet('srv.regs', all.map((r) => (r === old ? reg : r)));
    return reg;
  },
  async personRegistered(fullName, chapterId) {
    const key = (s: string) => s.trim().replace(/\s+/g, ' ').toLowerCase();
    const r = (await kvGet<Registration[]>('srv.regs', [])).find((x) => x.source === 'online' && x.chapterId === chapterId && key(x.fullName) === key(fullName));
    return r ? r.phone.slice(-4) : null;
  },
  async isRegistered(phone) {
    return (await kvGet<Registration[]>('srv.regs', [])).some((r) => r.source === 'online' && r.phone === phone);
  },
  async sendSuggestion(name, text) {
    const all = await kvGet<unknown[]>('srv.sugg', []);
    await kvSet('srv.sugg', [...all, { id: crypto.randomUUID(), name, text, createdAt: new Date().toISOString() }]);
  },
  async eventStats() {
    const all = (await kvGet<Registration[]>('srv.regs', [])).filter((r) => r.attending);
    return { people: all.reduce((n, r) => n + r.adults + r.kids, 0), families: all.length };
  },
  async findPass(phone, chapterId) {
    return (await kvGet<Registration[]>('srv.regs', [])).find((r) => r.attending && r.phone === phone && r.chapterId === chapterId) ?? null;
  },
  async passByCode(code) {
    return (await kvGet<Registration[]>('srv.regs', [])).find((r) => r.attending && r.code === code) ?? null;
  },
  async getSession() {
    return kvGet<Session | null>('srv.session', null);
  },
  async signIn(email, password) {
    if (password !== 'sparsh2027') throw new Error('Wrong password (dev mode password: sparsh2027)');
    const s: Session = { email, role: 'super', name: email.split('@')[0] };
    await kvSet('srv.session', s);
    return s;
  },
  async signOut() {
    await kvSet('srv.session', null);
  },
  async fetchGuestList() {
    return (await kvGet<Registration[]>('srv.regs', [])).map(strip);
  },
  async fetchGuestIds() {
    return (await kvGet<GateGuest[]>('srv.regs', [])).map((r) => ({ id: r.id, updatedAt: r.updatedAt ?? null }));
  },
  async fetchGuestsByIds(ids) {
    return (await kvGet<Registration[]>('srv.regs', [])).filter((r) => ids.includes(r.id)).map(strip);
  },
  async fetchEntries() {
    return kvGet<Entry[]>('srv.entries', []);
  },
  async pushEntries(entries) {
    const all = await kvGet<Entry[]>('srv.entries', []);
    const seen = new Set(all.map((e) => e.id));
    const add = entries.filter((e) => !seen.has(e.id)).map((e) => ({ ...e, receivedAt: new Date().toISOString() }));
    await kvSet('srv.entries', [...all, ...add]);
  },
  async pushWalkins(regs) {
    const all = await kvGet<Registration[]>('srv.regs', []);
    const seen = new Set(all.map((r) => r.id));
    await kvSet('srv.regs', [...all, ...regs.filter((r) => !seen.has(r.id))]);
  },
  async heartbeat(d) {
    const all = await kvGet<DeviceStatus[]>('srv.devices', []);
    await kvSet('srv.devices', [...all.filter((x) => x.id !== d.id), { ...d, lastSeen: new Date().toISOString() }]);
  },
  async fetchDevices() {
    return kvGet<DeviceStatus[]>('srv.devices', []);
  },
  async sendPendingWhatsApp() {
    return { sent: 0, failed: 0, skipped: 0 }; // WhatsApp only exists with the real backend
  },
  async updateRegistration(id, patch) {
    const all = await kvGet<Registration[]>('srv.regs', []);
    if (all.some((r) => r.id !== id && r.source === 'online' && r.phone === patch.phone && all.find((x) => x.id === id)?.source === 'online')) throw new DuplicateError();
    await kvSet('srv.regs', all.map((r) => (r.id === id ? { ...r, ...patch, updatedAt: new Date().toISOString() } : r)));
  },
  async deleteRegistration(id) {
    const all = await kvGet<Registration[]>('srv.regs', []);
    await kvSet('srv.regs', all.filter((r) => r.id !== id));
  },
  async resendWhatsApp() {
    return 'skipped' as const; // WhatsApp only exists with the real backend
  },
  async fetchPhoto(id) {
    const r = (await kvGet<Registration[]>('srv.regs', [])).find((x) => x.id === id);
    const url = r?.hd || r?.photo;
    return url ? { blob: await (await fetch(url)).blob(), hq: !!r?.hd } : null;
  },
  async fetchSuggestions() {
    return (await kvGet<Suggestion[]>('srv.sugg', [])).slice().reverse();
  },
  async listStaff() {
    const me = await kvGet<Session | null>('srv.session', null);
    const all = await kvGet<StaffMember[]>('srv.staff', []);
    return me && !all.some((x) => x.email === me.email) ? [{ userId: 'me', name: 'You (dev)', email: me.email, role: me.role }, ...all] : all;
  },
  async addStaff(s) {
    const all = await kvGet<StaffMember[]>('srv.staff', []);
    if (all.some((x) => x.email === s.email.toLowerCase())) throw new Error('A user with this email already exists');
    if (s.password.length < 8) throw new Error('Password must be at least 8 characters');
    await kvSet('srv.staff', [...all, { userId: crypto.randomUUID(), name: s.name, email: s.email.toLowerCase(), role: s.role }]);
  },
  async removeStaff(userId) {
    const me = await kvGet<Session | null>('srv.session', null);
    const all = await kvGet<StaffMember[]>('srv.staff', []);
    if (userId === 'me' || all.find((x) => x.userId === userId)?.email === me?.email) throw new Error('You cannot remove yourself');
    await kvSet('srv.staff', all.filter((x) => x.userId !== userId));
  },
  async fetchGuestDetail(id) {
    const r = (await kvGet<Registration[]>('srv.regs', [])).find((x) => x.id === id);
    return { photo: r?.photo ?? '', address: r?.address ?? '', area: r?.area ?? '' };
  },
  async fetchContacts() {
    const all = await kvGet<Registration[]>('srv.regs', []);
    return Object.fromEntries(all.map((r) => [r.id, { address: r.address ?? '', area: r.area ?? '' }]));
  },
  async fetchAllRegistrations() {
    return (await kvGet<Registration[]>('srv.regs', [])).map(strip);
  },
};
