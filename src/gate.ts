// Gate engine: everything a gate phone does works from its own storage.
// Network is only used to refresh the guest list and to upload scans (small, retried, idempotent).
import { backend } from './backend';
import { kvGet, kvSet, requestPersistence } from './kv';
import type { DeviceStatus, Entry, GateGuest } from './model';
import type { Registration } from './types';

const need = () => {
  if (!backend) throw new Error('Backend not configured');
  return backend;
};

export interface GateState {
  guests: GateGuest[];
  serverEntries: Entry[]; // already on the server (all gates)
  outbox: Entry[]; // made on this phone, not yet uploaded
  walkins: Registration[]; // created on this phone, not yet uploaded
  deviceId: string;
  deviceName: string;
  seq: number;
  listUpdatedAt: string | null;
  lastSyncAt: string | null;
}

export async function loadState(): Promise<GateState> {
  let deviceId = await kvGet<string>('gate.deviceId', '');
  if (!deviceId) {
    deviceId = 'dev-' + crypto.randomUUID().slice(0, 8);
    await kvSet('gate.deviceId', deviceId);
  }
  const [guests, serverEntries, outbox, walkins, deviceName, seq, listUpdatedAt, lastSyncAt] = await Promise.all([
    kvGet<GateGuest[]>('gate.guests', []),
    kvGet<Entry[]>('gate.serverEntries', []),
    kvGet<Entry[]>('gate.outbox', []),
    kvGet<Registration[]>('gate.walkins', []),
    kvGet<string>('gate.deviceName', ''),
    kvGet<number>('gate.seq', 0),
    kvGet<string | null>('gate.listUpdatedAt', null),
    kvGet<string | null>('gate.lastSyncAt', null),
  ]);
  return { guests, serverEntries, outbox, walkins, deviceId, deviceName, seq, listUpdatedAt, lastSyncAt };
}

export async function setDeviceName(name: string) {
  await kvSet('gate.deviceName', name);
  await requestPersistence();
}

export const pendingCount = (s: GateState) => s.outbox.length + s.walkins.length;

/** Guests = server list + walk-ins made on this phone (not uploaded yet). */
export function allGuests(s: GateState): GateGuest[] {
  const ids = new Set(s.guests.map((g) => g.id));
  const mine = s.walkins.filter((w) => !ids.has(w.id)).map(({ photo: _p, email: _e, ...rest }) => (void _p, void _e, rest));
  return [...s.guests, ...mine];
}

export function admittedFor(s: GateState, regId: string): { adults: number; kids: number } {
  const seen = new Set<string>();
  let adults = 0;
  let kids = 0;
  for (const e of [...s.serverEntries, ...s.outbox]) {
    if (e.regId !== regId || seen.has(e.id)) continue;
    seen.add(e.id);
    adults += e.adultsIn;
    kids += e.kidsIn;
  }
  return { adults, kids };
}

export function findByCode(s: GateState, raw: string): GateGuest | undefined {
  const code = raw.trim().toUpperCase();
  return allGuests(s).find((g) => g.code === code);
}

export function search(s: GateState, q: string): GateGuest[] {
  const t = q.trim().toLowerCase();
  if (t.length < 2) return [];
  return allGuests(s)
    .filter((g) => g.fullName.toLowerCase().includes(t) || g.phone.includes(t) || g.code.toLowerCase().includes(t))
    .slice(0, 20);
}

export async function admit(s: GateState, guest: GateGuest, adultsIn: number, kidsIn: number): Promise<GateState> {
  const done = admittedFor(s, guest.id);
  const override = done.adults + adultsIn > guest.adults || done.kids + kidsIn > guest.kids;
  const seq = s.seq + 1;
  const entry: Entry = {
    id: crypto.randomUUID(),
    regId: guest.id,
    code: guest.code,
    adultsIn,
    kidsIn,
    deviceId: s.deviceId,
    deviceSeq: seq,
    scannedAt: new Date().toISOString(),
    override,
  };
  const outbox = [...s.outbox, entry];
  await Promise.all([kvSet('gate.outbox', outbox), kvSet('gate.seq', seq)]);
  return { ...s, outbox, seq };
}

export interface WalkinInput {
  fullName: string;
  phone: string;
  chapterId: string;
  company: string;
  photo: string;
  thumb: string;
  adults: number;
  kids: number;
  jain: number;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export async function addWalkin(s: GateState, w: WalkinInput): Promise<{ state: GateState; guest: GateGuest }> {
  // Code carries the device id so two gates can never create the same code.
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  const tag = s.deviceId.replace('dev-', '').slice(0, 3).toUpperCase();
  const code = `SP27-W${tag}-` + Array.from(b, (x) => CODE_CHARS[x % CODE_CHARS.length]).join('');
  const reg: Registration = {
    ...w,
    email: '',
    attending: true,
    special: '',
    id: crypto.randomUUID(),
    code,
    createdAt: new Date().toISOString(),
    source: 'walkin',
  };
  const walkins = [...s.walkins, reg];
  await kvSet('gate.walkins', walkins);
  const { photo: _p, email: _e, ...guest } = reg;
  void _p;
  void _e;
  return { state: { ...s, walkins }, guest };
}

/** Download the guest list and all entries (needs a decent connection; do it before the event). */
export async function refreshList(s: GateState): Promise<GateState> {
  const b = need();
  const [guests, serverEntries] = await Promise.all([b.fetchGuestList(), b.fetchEntries()]);
  const listUpdatedAt = new Date().toISOString();
  await Promise.all([kvSet('gate.guests', guests), kvSet('gate.serverEntries', serverEntries), kvSet('gate.listUpdatedAt', listUpdatedAt)]);
  return { ...s, guests, serverEntries, listUpdatedAt };
}

/** Upload what this phone holds. Safe to call any time; failures leave everything in place. */
export async function syncNow(s: GateState): Promise<{ state: GateState; ok: boolean }> {
  const b = need();
  let state = s;
  try {
    // 1. tiny heartbeat first: it can get through even when big uploads cannot
    const status: DeviceStatus = { id: s.deviceId, name: s.deviceName || s.deviceId, lastSeen: '', seq: s.seq, pending: pendingCount(s) };
    await b.heartbeat(status);
    // 2. walk-ins before their entries (entries reference them)
    if (s.walkins.length) {
      await b.pushWalkins(s.walkins);
      state = { ...state, walkins: [] };
      await kvSet('gate.walkins', []);
      // keep them visible in the guest list
      const ids = new Set(state.guests.map((g) => g.id));
      const extra = s.walkins.filter((w) => !ids.has(w.id)).map(({ photo: _p, email: _e, ...rest }) => (void _p, void _e, rest));
      state = { ...state, guests: [...state.guests, ...extra] };
      await kvSet('gate.guests', state.guests);
    }
    // 3. scans, in small batches
    let outbox = state.outbox;
    while (outbox.length) {
      const batch = outbox.slice(0, 50);
      await b.pushEntries(batch);
      outbox = outbox.slice(batch.length);
      state = { ...state, serverEntries: [...state.serverEntries, ...batch], outbox };
      await Promise.all([kvSet('gate.outbox', outbox), kvSet('gate.serverEntries', state.serverEntries)]);
    }
    // 4. pick up other gates' scans so "already admitted" stays accurate
    try {
      const serverEntries = await b.fetchEntries();
      state = { ...state, serverEntries };
      await kvSet('gate.serverEntries', serverEntries);
    } catch {
      /* optional */
    }
    await b.heartbeat({ ...status, pending: 0 });
    const lastSyncAt = new Date().toISOString();
    await kvSet('gate.lastSyncAt', lastSyncAt);
    return { state: { ...state, lastSyncAt }, ok: true };
  } catch {
    return { state, ok: false };
  }
}
