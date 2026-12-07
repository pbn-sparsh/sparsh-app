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

/** This guest's entries from all gates (uploaded and not yet), oldest first. */
export function entriesFor(s: GateState, regId: string): Entry[] {
  const byId = new Map([...s.serverEntries, ...s.outbox].filter((e) => e.regId === regId).map((e) => [e.id, e]));
  return [...byId.values()].sort((a, b) => (a.scannedAt < b.scannedAt ? -1 : 1));
}

export function admittedFor(s: GateState, regId: string): { adults: number; kids: number } {
  const list = entriesFor(s, regId);
  return { adults: list.reduce((n, e) => n + e.adultsIn, 0), kids: list.reduce((n, e) => n + e.kidsIn, 0) };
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

/**
 * Every change goes through commit: it is applied to the latest state (never to an old copy) and saved.
 * A scan made while a slow upload is running must not be overwritten when that upload finishes.
 */
export type Commit = (change: (cur: GateState) => Partial<GateState>) => Promise<void>;
export type Get = () => GateState;

export function save(patch: Partial<GateState>) {
  return Promise.all(Object.entries(patch).map(([k, v]) => kvSet('gate.' + k, v))).then(() => {});
}

export function admit(commit: Commit, guest: GateGuest, adultsIn: number, kidsIn: number, byName: string): Promise<void> {
  return commit((s) => {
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
      gateName: s.deviceName || s.deviceId,
      byName,
    };
    return { outbox: [...s.outbox, entry], seq };
  });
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

const slim = ({ photo: _p, email: _e, ...rest }: Registration): GateGuest => (void _p, void _e, rest);

export async function addWalkin(commit: Commit, get: Get, w: WalkinInput): Promise<GateGuest> {
  // Code carries the device id so two gates can never create the same code.
  const b = new Uint8Array(6);
  crypto.getRandomValues(b);
  const tag = get().deviceId.replace('dev-', '').slice(0, 3).toUpperCase();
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
  await commit((s) => ({ walkins: [...s.walkins, reg] }));
  return slim(reg);
}

/** Download the whole guest list (first time, or the Refresh button). */
export async function downloadList(commit: Commit, get: Get): Promise<void> {
  const before = new Set(get().guests.map((g) => g.id));
  const fetched = await need().fetchGuestList();
  const ids = new Set(fetched.map((g) => g.id));
  await commit((s) => ({
    // keep anything added on this phone while the download was running
    guests: [...fetched, ...s.guests.filter((g) => !ids.has(g.id) && !before.has(g.id))],
    listUpdatedAt: new Date().toISOString(),
  }));
}

/** Light update: ask for ids and edit times, then download only guests that are new or were edited. */
export async function updateList(commit: Commit, get: Get): Promise<void> {
  if (!get().guests.length) return downloadList(commit, get);
  const b = need();
  const before = new Map(get().guests.map((g) => [g.id, g.updatedAt ?? null]));
  const server = await b.fetchGuestIds();
  const ids = new Set(server.map((x) => x.id));
  const fresh = await b.fetchGuestsByIds(server.filter((x) => !before.has(x.id) || before.get(x.id) !== x.updatedAt).map((x) => x.id));
  await commit((s) => {
    const next = new Map(fresh.map((g) => [g.id, g]));
    // drop deleted guests, replace edited ones, add new ones
    const kept = s.guests.filter((g) => ids.has(g.id) || !before.has(g.id)).map((g) => next.get(g.id) ?? g);
    const have = new Set(kept.map((g) => g.id));
    return { guests: [...kept, ...fresh.filter((g) => !have.has(g.id))], listUpdatedAt: new Date().toISOString() };
  });
}

/** Upload what this phone holds. Safe to call any time; failures leave everything in place. */
export async function syncNow(commit: Commit, get: Get, userName: string): Promise<boolean> {
  const b = need();
  try {
    // 1. tiny heartbeat first: it can get through even when big uploads cannot
    const first = get();
    const status: DeviceStatus = { id: first.deviceId, name: first.deviceName || first.deviceId, lastSeen: '', seq: first.seq, pending: pendingCount(first), userName };
    await b.heartbeat(status);
    // 2. walk-ins before their entries (entries reference them)
    const walkins = get().walkins;
    if (walkins.length) {
      await b.pushWalkins(walkins);
      const sent = new Set(walkins.map((w) => w.id));
      await commit((s) => {
        const have = new Set(s.guests.map((g) => g.id));
        return {
          walkins: s.walkins.filter((w) => !sent.has(w.id)),
          // keep them visible in the guest list
          guests: [...s.guests, ...walkins.filter((w) => !have.has(w.id)).map(slim)],
        };
      });
    }
    // 3. scans, in small batches
    for (;;) {
      // a walk-in added during this run is not uploaded yet, so its scan waits for the next run
      const waiting = new Set(get().walkins.map((w) => w.id));
      const batch = get().outbox.filter((e) => !waiting.has(e.regId)).slice(0, 50);
      if (!batch.length) break;
      await b.pushEntries(batch);
      const sent = new Set(batch.map((e) => e.id));
      await commit((s) => ({ outbox: s.outbox.filter((e) => !sent.has(e.id)), serverEntries: [...s.serverEntries, ...batch] }));
    }
    // 4. pick up other gates' scans so "already admitted" stays accurate
    try {
      const serverEntries = await b.fetchEntries();
      await commit(() => ({ serverEntries }));
    } catch {
      /* optional */
    }
    const now = get();
    await b.heartbeat({ ...status, seq: now.seq, pending: pendingCount(now) });
    await commit(() => ({ lastSyncAt: new Date().toISOString() }));
    return true;
  } catch {
    return false;
  }
}
