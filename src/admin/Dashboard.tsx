import { useCallback, useEffect, useMemo, useState } from 'react';
import { backend } from '../backend';
import { importBackup } from '../backup';
import { CHAPTERS } from '../chapters';
import { AGE_BANDS, COMPANIONS } from '../family';
import { whoWhere, type DeviceStatus, type Entry, type GateGuest, type Suggestion } from '../model';

interface Data {
  regs: GateGuest[];
  entries: Entry[];
  devices: DeviceStatus[];
  at: Date;
}

function Bars({ rows, max }: { rows: { label: string; a: number; b?: number }[]; max?: number }) {
  const m = max ?? Math.max(1, ...rows.map((r) => Math.max(r.a, r.b ?? 0)));
  return (
    <div className="bars">
      {rows.map((r) => (
        <div className="bar-row" key={r.label}>
          <span className="bar-label">{r.label}</span>
          <div className="bar-track">
            <i className="bar-a" style={{ width: (r.a / m) * 100 + '%' }} />
            {r.b !== undefined && <i className="bar-b" style={{ width: (r.b / m) * 100 + '%' }} />}
          </div>
          <span className="bar-num">{r.b !== undefined ? `${r.b}/${r.a}` : r.a}</span>
        </div>
      ))}
    </div>
  );
}

function Stat({ n, label, sub }: { n: number | string; label: string; sub?: string }) {
  return (
    <div className="stat">
      <b>{n}</b>
      <span>{label}</span>
      {sub && <small>{sub}</small>}
    </div>
  );
}

export default function Dashboard({ online }: { online: boolean }) {
  const [data, setData] = useState<Data | null>(null);
  const [err, setErr] = useState('');
  const [waMsg, setWaMsg] = useState('');
  const [waBusy, setWaBusy] = useState(false);
  const [waList, setWaList] = useState(false);
  const [ideas, setIdeas] = useState<Suggestion[] | null>(null);

  async function retryWhatsApp() {
    setWaBusy(true);
    setWaMsg('');
    try {
      const r = await backend!.sendPendingWhatsApp();
      setWaMsg(`Sent ${r.sent}, failed ${r.failed}.`);
      await load();
    } catch {
      setWaMsg('Could not reach the WhatsApp sender.');
    }
    setWaBusy(false);
  }

  const [importMsg, setImportMsg] = useState('');
  async function restore(file?: File) {
    if (!file) return;
    setImportMsg('Importing…');
    try {
      const r = await importBackup(file);
      setImportMsg(`Imported ${r.scans} scan(s) and ${r.walkins} walk-in(s).`);
      await load();
    } catch (x) {
      setImportMsg(x instanceof Error && x.message.startsWith('Not a') ? x.message : 'Import failed. Check the internet and try the same file again.');
    }
  }

  const load = useCallback(async () => {
    if (!backend) return;
    try {
      const [regs, entries, devices] = await Promise.all([backend.fetchAllRegistrations(false), backend.fetchEntries(), backend.fetchDevices()]);
      setData({ regs, entries, devices, at: new Date() });
      setErr('');
    } catch {
      setErr('Could not load. Showing the last data received.');
    }
  }, []);

  useEffect(() => {
    load();
    const t = setInterval(() => navigator.onLine && load(), 30000);
    return () => clearInterval(t);
  }, [load, online]);

  const m = useMemo(() => {
    if (!data) return null;
    const { regs, entries } = data;
    const att = regs.filter((r) => r.attending);
    const declined = regs.length - att.length;
    const adults = att.reduce((s, r) => s + r.adults, 0);
    const kids = att.reduce((s, r) => s + r.kids, 0);
    const jain = att.reduce((s, r) => s + r.jain, 0);
    const inBy = new Map<string, { a: number; k: number }>();
    const seen = new Set<string>();
    for (const e of entries) {
      if (seen.has(e.id)) continue;
      seen.add(e.id);
      const x = inBy.get(e.regId) ?? { a: 0, k: 0 };
      x.a += e.adultsIn;
      x.k += e.kidsIn;
      inBy.set(e.regId, x);
    }
    let inA = 0;
    let inK = 0;
    let inJain = 0;
    const byChapter = new Map<string, { reg: number; arr: number }>();
    for (const r of regs) {
      const i = inBy.get(r.id) ?? { a: 0, k: 0 };
      inA += i.a;
      inK += i.k;
      const regPeople = r.adults + r.kids;
      if (regPeople > 0) inJain += Math.round((r.jain * (i.a + i.k)) / regPeople); // pro-rata estimate
      const c = byChapter.get(r.chapterId) ?? { reg: 0, arr: 0 };
      c.reg += regPeople;
      c.arr += i.a + i.k;
      byChapter.set(r.chapterId, c);
    }
    const chapters = CHAPTERS.map((c) => ({ ...c, ...(byChapter.get(c.id) ?? { reg: 0, arr: 0 }) }));
    const cities = [...new Set(CHAPTERS.map((c) => c.city))].map((city) => {
      const cs = chapters.filter((c) => c.city === city);
      return { city, reg: cs.reduce((s, c) => s + c.reg, 0), arr: cs.reduce((s, c) => s + c.arr, 0) };
    });
    const buckets = new Map<string, number>();
    for (const e of entries) {
      const d = new Date(e.scannedAt);
      const key = `${String(d.getHours()).padStart(2, '0')}:${String(Math.floor(d.getMinutes() / 15) * 15).padStart(2, '0')}`;
      buckets.set(key, (buckets.get(key) ?? 0) + e.adultsIn + e.kidsIn);
    }
    // two gates that are offline can both admit the same pass; this shows it once both have uploaded
    const over = regs.flatMap((r) => {
      const i = inBy.get(r.id);
      if (!i || (i.a <= r.adults && i.k <= r.kids)) return [];
      const where = entries.filter((e) => e.regId === r.id).map(whoWhere);
      return [{ id: r.id, text: `${r.fullName} (${r.code}): inside ${i.a} + ${i.k}, registered ${r.adults} + ${r.kids} · ${[...new Set(where)].join(', ')}` }];
    });
    const timeline = [...buckets.entries()].sort().map(([label, a]) => ({ label, a }));
    const peak = timeline.reduce((p, t) => (t.a > p.a ? t : p), { label: '-', a: 0 });
    const phoneCount = new Map<string, number>();
    regs.forEach((r) => phoneCount.set(r.phone, (phoneCount.get(r.phone) ?? 0) + 1));
    const wa = {
      sent: regs.filter((r) => r.waStatus === 'sent').length,
      failed: regs.filter((r) => r.waStatus === 'failed').length,
      pending: regs.filter((r) => !r.waStatus || r.waStatus === 'sending').length,
    };
    const byAge = AGE_BANDS.map((label, b) => ({ label: `Age ${label}`, a: att.reduce((n, r) => n + (r.details?.children[b * 2] ?? 0) + (r.details?.children[b * 2 + 1] ?? 0), 0) }));
    const withWhom = COMPANIONS.map((c) => ({ label: c.label, a: att.filter((r) => r.details?.companion === c.id).length }));
    return {
      byAge, withWhom,
      wa,
      att: att.length, declined, adults, kids, jain, regular: adults + kids - jain,
      inA, inK, inJain, inRegular: inA + inK - inJain,
      walkins: regs.filter((r) => r.source === 'walkin').length,
      overrides: entries.filter((e) => e.override).length,
      dupPhones: [...phoneCount.values()].filter((n) => n > 1).length,
      chapters, cities, timeline, peak, over,
    };
  }, [data]);

  if (!data || !m) return <section className="card"><p>{err || 'Loading dashboard…'}</p></section>;

  const received = new Map<string, number>();
  data.entries.forEach((e) => received.set(e.deviceId, (received.get(e.deviceId) ?? 0) + 1));
  const health = data.devices.map((d) => {
    const missing = Math.max(0, d.seq - (received.get(d.id) ?? 0));
    const ageMin = Math.round((Date.now() - new Date(d.lastSeen).getTime()) / 60000);
    const stuck = missing || d.pending;
    // "pending" only when scans are really waiting; a device that has just gone quiet is "Silent"
    return { ...d, ageMin, bad: stuck > 0 || ageMin > 10, status: stuck > 0 ? `${stuck} pending` : ageMin > 10 ? 'Silent' : 'OK' };
  });
  // set-up mistakes among the phones that are active now
  const active = health.filter((h) => h.ageMin <= 10);
  const repeated = (values: string[]) => [...new Set(values.filter((v, i) => v && values.indexOf(v) !== i))];
  const warnings = [
    ...repeated(active.map((h) => h.name.trim())).map((n) => `Two or more phones are named "${n}". Give each phone its own gate name.`),
    ...repeated(active.map((h) => h.userName ?? '')).map((n) => `${n} is signed in on more than one phone. Use one login per volunteer.`),
  ];

  // the same guests the Pending and Failed bars count
  const waWaiting = data.regs.filter((r) => !r.waStatus || r.waStatus === 'sending' || r.waStatus === 'failed');

  return (
    <>
      <section className="card">
        <div className="row-between">
          <h2>Overview</h2>
          <button className="btn ghost small" onClick={load}>Refresh</button>
        </div>
        <p className="muted small">Updated {data.at.toLocaleTimeString()} · counts only data that reached the server. {err}</p>
        <div className="stats">
          <Stat n={m.inA + m.inK} label="Arrived" sub={`${m.inA} adults · ${m.inK} kids`} />
          <Stat n={m.adults + m.kids} label="Expected" sub={`${m.adults} adults · ${m.kids} kids`} />
          <Stat n={m.att} label="Registrations" sub={`${m.declined} declined`} />
          <Stat n={m.walkins} label="Walk-ins" sub={`${m.overrides} overrides`} />
        </div>
      </section>
      {m.over.length > 0 && (
        <section className="card">
          <h2>More inside than registered ({m.over.length})</h2>
          {m.over.map((o) => <p key={o.id} className="muted small">{o.text}</p>)}
        </section>
      )}
      <section className="card">
        <h2>Food</h2>
        <Bars rows={[{ label: 'No O/G', a: m.jain, b: m.inJain }, { label: 'Regular', a: m.regular, b: m.inRegular }]} />
        <p className="muted small">Bars show arrived/expected. Arrived food is a pro-rata estimate.</p>
      </section>
      <section className="card">
        <h2>Family</h2>
        <p className="muted small">Children by age</p>
        <Bars rows={m.byAge} />
        <p className="muted small">Coming with</p>
        <Bars rows={m.withWhom} />
      </section>
      <section className="card">
        <h2>Chapters</h2>
        <Bars rows={m.chapters.map((c) => ({ label: c.name, a: c.reg, b: c.arr }))} />
      </section>
      <section className="card">
        <h2>Cities</h2>
        <Bars rows={m.cities.map((c) => ({ label: c.city, a: c.reg, b: c.arr }))} />
      </section>
      <section className="card">
        <h2>Arrivals by time</h2>
        {m.timeline.length === 0 ? <p className="muted">No scans yet.</p> : <Bars rows={m.timeline} />}
        {m.peak.a > 0 && <p className="muted small">Peak: {m.peak.label} ({m.peak.a} people per 15 min)</p>}
      </section>
      {backend?.mode === 'supabase' && (
        <section className="card">
          <h2>WhatsApp</h2>
          <Bars rows={[{ label: 'Sent', a: m.wa.sent }, { label: 'Pending', a: m.wa.pending }, { label: 'Failed', a: m.wa.failed }]} max={Math.max(1, data.regs.length)} />
          {m.wa.pending + m.wa.failed > 0 ? (
            <button className="btn gold block" disabled={waBusy} onClick={retryWhatsApp}>
              {waBusy ? <><span className="spin" />Sending…</> : `Send ${m.wa.pending + m.wa.failed} pending / failed`}
            </button>
          ) : (
            <p className="muted small">All passes are sent.</p>
          )}
          {waMsg && <p className="muted small">{waMsg}</p>}
          {waWaiting.length > 0 && (
            <button type="button" className="link" aria-expanded={waList} onClick={() => setWaList(!waList)}>
              {waList ? 'Hide list' : `View pending / failed list (${waWaiting.length})`}
            </button>
          )}
          {waList && waWaiting.length > 0 && (
            <ul className="list static">
              {waWaiting.map((r) => (
                <li key={r.id}>
                  <span>
                    <b>{r.fullName}</b>
                    <small>{CHAPTERS.find((c) => c.id === r.chapterId)?.name ?? r.chapterId} · {r.phone}</small>
                    {r.waStatus === 'failed' && <small>{r.waError || 'unknown error'}</small>}
                  </span>
                  <span className={'pill ' + (r.waStatus === 'failed' ? 'bad' : 'warn')}>{r.waStatus === 'failed' ? 'Failed' : r.waStatus === 'sending' ? 'Sending' : 'Pending'}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
      <section className="card">
        <h2>Sync health</h2>
        {warnings.map((w) => <p key={w} className="alert warn">{w}</p>)}
        {health.length === 0 ? <p className="muted">No device has reported yet.</p> : (
          <ul className="list static">
            {health.map((h) => (
              <li key={h.id}>
                <span><b>{h.name}</b><small>{h.userName ? h.userName + ' · ' : ''}{h.seq} scans · last heard {h.ageMin} min ago</small></span>
                <span className={'pill ' + (h.bad ? 'bad' : 'ok')}>{h.status}</span>
              </li>
            ))}
          </ul>
        )}
        {m.dupPhones > 0 && <p className="alert warn">{m.dupPhones} phone number(s) appear more than once (walk-in clash). Search the number in the Guests tab.</p>}
        <label className="btn ghost small">Import a backup file<input type="file" accept=".json,application/json" hidden onChange={(e) => { restore(e.target.files?.[0]); e.target.value = ''; }} /></label>
        {importMsg && <p className="muted small">{importMsg}</p>}
      </section>
      <section className="card">
        <div className="row-between">
          <h2>Suggestions</h2>
          <button className="btn ghost small" onClick={() => backend!.fetchSuggestions().then(setIdeas, () => setErr('Could not load suggestions.'))}>{ideas ? 'Refresh' : 'Show'}</button>
        </div>
        {ideas?.length === 0 && <p className="muted">No suggestions yet.</p>}
        {ideas?.map((x) => (
          <p key={x.id} className="small">{x.text}<br /><span className="muted">{x.name || 'No name'} · {new Date(x.createdAt).toLocaleDateString()}</span></p>
        ))}
      </section>
    </>
  );
}
