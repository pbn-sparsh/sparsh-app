import { useMemo, useState } from 'react';
import { CHAPTERS } from '../chapters';
import { allGuests } from '../gate';
import type { Entry, GateGuest } from '../model';

interface Info {
  adults: number;
  kids: number;
  last: Entry;
  override: boolean;
  pending: boolean;
  devices: Set<string>;
}
interface Row {
  g: GateGuest;
  info?: Info;
}
import type { Gate } from './useGate';

type View = 'inside' | 'notyet';
const PAGE = 50;

const time = (iso: string) => new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

export default function Entries({ gate }: { gate: Gate }) {
  const s = gate.state!;
  const [view, setView] = useState<View>('inside');
  const [q, setQ] = useState('');
  const [limit, setLimit] = useState(PAGE);

  const data = useMemo(() => {
    const guests = allGuests(s);
    const pendingIds = new Set(s.outbox.map((e) => e.id));
    const seen = new Set<string>();
    const byReg = new Map<string, Info>();
    for (const e of [...s.serverEntries, ...s.outbox]) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      const x = byReg.get(e.regId);
      if (!x) byReg.set(e.regId, { adults: e.adultsIn, kids: e.kidsIn, last: e, override: e.override, pending: pendingIds.has(e.id), devices: new Set([e.deviceId]) });
      else {
        x.adults += e.adultsIn;
        x.kids += e.kidsIn;
        x.override ||= e.override;
        x.pending ||= pendingIds.has(e.id);
        x.devices.add(e.deviceId);
        if (e.scannedAt > x.last.scannedAt) x.last = e;
      }
    }
    const inside = guests
      .filter((g) => byReg.has(g.id))
      .map((g): Row => ({ g, info: byReg.get(g.id)! }))
      .sort((a, b) => (a.info!.last.scannedAt < b.info!.last.scannedAt ? 1 : -1));
    const notYet = guests.filter((g) => g.attending && !byReg.has(g.id)).sort((a, b) => a.fullName.localeCompare(b.fullName));
    const people = inside.reduce((n, r) => n + r.info!.adults + r.info!.kids, 0);
    return { inside, notYet, people, expected: guests.filter((g) => g.attending).reduce((n, g) => n + g.adults + g.kids, 0) };
  }, [s]);

  const term = q.trim().toLowerCase();
  const match = (g: GateGuest) => !term || g.fullName.toLowerCase().includes(term) || g.phone.includes(term) || g.code.toLowerCase().includes(term) || g.company.toLowerCase().includes(term);
  const rows: Row[] = view === 'inside' ? data.inside.filter((r) => match(r.g)) : data.notYet.filter(match).map((g) => ({ g }));
  const chapterName = (id: string) => CHAPTERS.find((c) => c.id === id)?.name ?? id;

  return (
    <section className="card">
      <div className="row-between">
        <h2>Entries</h2>
        <span className="pill ok">{data.people} / {data.expected} people in</span>
      </div>
      <div className="seg">
        <button className={view === 'inside' ? 'on' : ''} onClick={() => { setView('inside'); setLimit(PAGE); }}>Inside ({data.inside.length})</button>
        <button className={view === 'notyet' ? 'on' : ''} onClick={() => { setView('notyet'); setLimit(PAGE); }}>Not yet ({data.notYet.length})</button>
      </div>
      <label className="field">
        <input value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} placeholder="Search name, phone, company or code" />
      </label>
      {rows.length === 0 && <p className="muted">{view === 'inside' ? 'No one has been scanned in yet.' : 'Everyone registered has arrived.'}</p>}
      <ul className="list static">
        {rows.slice(0, limit).map((r) => (
          <li key={r.g.id}>
            <span className="person-row">
              {r.g.thumb ? <img src={r.g.thumb} alt="" /> : <i className="avatar-s">{r.g.fullName[0]}</i>}
              <span>
                <b>{r.g.fullName}</b>
                <small>{chapterName(r.g.chapterId)} · {r.g.company}</small>
                {r.info ? (
                  <small>{time(r.info.last.scannedAt)} · {r.info.adults}/{r.g.adults} adults, {r.info.kids}/{r.g.kids} kids · {[...r.info.devices].map((d) => (d === s.deviceId ? 'this phone' : d.slice(-4))).join(', ')}</small>
                ) : (
                  <small>{r.g.phone} · {r.g.adults} adults, {r.g.kids} kids</small>
                )}
              </span>
            </span>
            <span className="tags">
              {r.info?.pending && <span className="pill warn">not synced</span>}
              {r.info?.override && <span className="pill bad">extra</span>}
              {r.g.source === 'walkin' && <span className="pill warn">walk-in</span>}
            </span>
          </li>
        ))}
      </ul>
      {rows.length > limit && <button className="btn ghost block" onClick={() => setLimit(limit + PAGE)}>Show more ({rows.length - limit})</button>}
    </section>
  );
}
