import { useEffect, useMemo, useState } from 'react';
import { backend } from '../backend';
import { DuplicateError } from '../backend/types';
import { AREAS } from '../areas';
import { CHAPTERS } from '../chapters';
import { AGE_BANDS, childList, companionLabel } from '../family';
import { whoWhere, type Entry, type GateGuest } from '../model';
import { qrDataUrl } from '../pass';
import GuestEdit from './GuestEdit';
import { downloadPhoto, downloadPhotos } from './photos';

const PAGE = 50;
const chapterName = (id: string) => CHAPTERS.find((c) => c.id === id)?.name ?? id;
const cityOf = (id: string) => CHAPTERS.find((c) => c.id === id)?.city ?? '';
const when = (iso: string) => new Date(iso).toLocaleString([], { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });

type Att = 'all' | 'yes' | 'no';
type Wa = 'all' | 'sent' | 'failed' | 'pending';
const waOf = (g: GateGuest): Wa => (g.waStatus === 'sent' ? 'sent' : g.waStatus === 'failed' ? 'failed' : 'pending');

// "vesu" and "Vesu " are one area in the filter
const areaKey = (a = '') => a.trim().toLowerCase();
const NO_AREA = '-';

function csvCell(v: string | number) {
  const s = String(v);
  return /[",\n\r]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}
type Log = Map<string, Entry[]>;
type Contacts = Record<string, { address: string; area: string }>;
const logLine = (e: Entry) => `${when(e.scannedAt)} · ${e.adultsIn}+${e.kidsIn} · ${whoWhere(e)}${e.override ? ' · extra' : ''}`;

function downloadCsv(rows: GateGuest[], log: Log, contacts: Contacts) {
  const head = ['Code', 'Name', 'Phone', 'Chapter', 'City', 'Company', 'Attending', 'Adults', 'Kids', 'No onion-garlic', 'Regular', 'Special', 'Source', 'Registered at', 'WhatsApp', 'WhatsApp error', 'Adults in', 'Kids in', 'Entry log', 'Home address', 'Area', 'Coming with', ...AGE_BANDS.flatMap((a) => [`Son ${a}`, `Daughter ${a}`])];
  const lines = rows.map((g) => [
    g.code, g.fullName, g.phone, chapterName(g.chapterId), cityOf(g.chapterId), g.company, g.attending ? 'Yes' : 'No', g.adults, g.kids, g.jain,
    g.adults + g.kids - g.jain, g.special, g.source, g.createdAt, g.waStatus ?? 'pending', g.waError ?? '',
    (log.get(g.id) ?? []).reduce((n, e) => n + e.adultsIn, 0), (log.get(g.id) ?? []).reduce((n, e) => n + e.kidsIn, 0),
    (log.get(g.id) ?? []).map(logLine).join('; '),
    contacts[g.id]?.address ?? '', contacts[g.id]?.area ?? '', companionLabel(g.details?.companion ?? ''),
    ...(g.details?.children ?? Array(8).fill('')),
  ].map(csvCell).join(','));
  // BOM so Excel reads Gujarati names correctly. Some phone apps ignore it, so our own dashes and dots go as plain ones.
  const text = [head.join(','), ...lines].join('\r\n').replace(/[–—]/g, '-').replace(/·/g, '|');
  const blob = new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `sparsh-2027-guests-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(a.href);
}

function Detail({ g, entries, onClose, onChanged }: { g: GateGuest; entries: Entry[]; onClose: () => void; onChanged: (next: GateGuest | null, area?: string) => void }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState('');

  async function resend() {
    if (!window.confirm(`Send the WhatsApp message to ${g.fullName} (${g.phone}) again?`)) return;
    setBusy(true);
    setMsg('');
    try {
      const r = await backend!.resendWhatsApp(g.id);
      setMsg(r === 'sent' ? 'Sent.' : r === 'failed' ? 'Sending failed. Check the error above.' : 'Not sent (no template for this reply).');
      const fresh = (await backend!.fetchGuestsByIds([g.id]))[0];
      if (fresh) onChanged(fresh);
    } catch {
      setMsg('Could not reach the WhatsApp sender.');
    }
    setBusy(false);
  }

  async function remove() {
    if (!window.confirm(`Delete ${g.fullName} (${g.code})? Their pass will stop working. This cannot be undone.`)) return;
    setBusy(true);
    setMsg('');
    try {
      await backend!.deleteRegistration(g.id);
      onChanged(null);
    } catch {
      setMsg('Could not delete. Check the internet and try again.');
      setBusy(false);
    }
  }

  const [more, setMore] = useState<{ photo: string; address: string; area: string; failed?: boolean } | null>(null);
  const [qr, setQr] = useState('');
  useEffect(() => {
    backend!.fetchGuestDetail(g.id).then(setMore, () => setMore({ photo: '', address: '', area: '', failed: true }));
    qrDataUrl(g.code, 240).then(setQr);
  }, [g.id, g.code]);
  const photo = more?.photo || g.thumb;
  if (editing)
    return (
      <GuestEdit
        g={g}
        contact={more && !more.failed ? more : null}
        onCancel={() => setEditing(false)}
        onSave={async (patch) => {
          try {
            await backend!.updateRegistration(g.id, patch);
          } catch (x) {
            return x instanceof DuplicateError ? 'Another registration already uses this number.' : 'Could not save. Check the internet and try again.';
          }
          setEditing(false);
          setMore((m) => m && { ...m, address: patch.address ?? m.address, area: patch.area ?? m.area });
          setMsg('Saved. The QR stays the same, so there is no need to resend WhatsApp.');
          const { address: _a, area: _ar, ...rest } = patch; // not part of the cached list
          void _a;
          void _ar;
          onChanged({ ...g, ...rest, details: patch.details ?? g.details }, patch.area);
          return '';
        }}
      />
    );
  return (
    <section className="card">
      <div className="person-row">
        {photo ? <img src={photo} alt="" style={{ width: 88, height: 88 }} /> : <div className="avatar-s" />}
        <div>
          <strong>{g.fullName}</strong>
          <small>{chapterName(g.chapterId)}{g.company ? ' · ' + g.company : ''}</small>
        </div>
      </div>
      <table className="kv">
        <tbody>
          <tr><td>Phone</td><td>{g.phone}</td></tr>
          <tr><td>Address</td><td>{more ? more.address || '—' : '…'}</td></tr>
          <tr><td>Area</td><td>{more ? more.area || '—' : '…'}</td></tr>
          <tr><td>City</td><td>{cityOf(g.chapterId)}</td></tr>
          <tr><td>Attending</td><td>{g.attending ? `Yes · ${g.adults} adults, ${g.kids} kids` : 'No (declined)'}</td></tr>
          {g.attending && <tr><td>Food</td><td>{g.jain} No onion-garlic · {g.adults + g.kids - g.jain} Regular</td></tr>}
          {g.details && g.attending && <tr><td>Coming with</td><td>{companionLabel(g.details.companion) || '—'}</td></tr>}
          {g.details && g.attending && <tr><td>Children</td><td>{childList(g.details.children).map((c) => <div key={c}>{c}</div>)}{childList(g.details.children).length ? '' : '—'}</td></tr>}
          <tr><td>Special</td><td>{g.special || '—'}</td></tr>
          <tr><td>Source</td><td>{g.source === 'walkin' ? 'Walk-in' : 'Online'} · {when(g.createdAt)}</td></tr>
          <tr><td>WhatsApp</td><td>{g.waStatus ?? 'pending'}{g.waError ? ' — ' + g.waError : ''}</td></tr>
          <tr><td>Entry</td><td>{entries.length ? entries.map((e) => <div key={e.id}>{logLine(e)}</div>) : 'Not arrived'}</td></tr>
          <tr><td>Code</td><td>{g.code}</td></tr>
        </tbody>
      </table>
      {qr && <img src={qr} alt={g.code} width={160} height={160} style={{ display: 'block', margin: '10px auto' }} />}
      {msg && <p className="alert warn">{msg}</p>}
      <button
        className="btn gold block"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          setMsg(await downloadPhoto(g).catch(() => 'Could not download the photo. Check the internet.'));
          setBusy(false);
        }}
      >
        Download photo
      </button>
      <div className="seg">
        <button disabled={busy || !more} onClick={() => setEditing(true)}>Edit</button>
        {backend!.mode === 'supabase' && <button disabled={busy} onClick={resend}>{busy ? 'Please wait…' : 'Resend WhatsApp'}</button>}
        <button disabled={busy} onClick={remove}>Delete</button>
      </div>
      <button className="btn ghost block" onClick={onClose}>Back to list</button>
    </section>
  );
}

export default function Guests() {
  const [all, setAll] = useState<GateGuest[] | null>(null);
  const [err, setErr] = useState('');
  const [q, setQ] = useState('');
  const [chapter, setChapter] = useState('');
  const [area, setArea] = useState('');
  const [areas, setAreas] = useState<Record<string, string> | null>(null); // guest id -> area; null until loaded
  const [att, setAtt] = useState<Att>('all');
  const [wa, setWa] = useState<Wa>('all');
  const [limit, setLimit] = useState(PAGE);
  const [open, setOpen] = useState<GateGuest | null>(null);
  const [log, setLog] = useState<Log>(new Map());
  const [picked, setPicked] = useState<Set<string> | null>(null); // null = not selecting
  const [photoMsg, setPhotoMsg] = useState('');
  const [photoBusy, setPhotoBusy] = useState(false);
  const [csv, setCsv] = useState<'' | 'busy' | 'done'>('');

  const load = () => {
    setErr('');
    backend!.fetchEntries().then((list) => {
      const m: Log = new Map();
      [...list].sort((a, b) => (a.scannedAt < b.scannedAt ? -1 : 1)).forEach((e) => m.set(e.regId, [...(m.get(e.regId) ?? []), e]));
      setLog(m);
    }, () => setErr('Could not load the entry records.'));
    backend!.fetchAllRegistrations().then((r) => setAll(r.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))), () => setErr('Could not load the list (needs internet).'));
    // the area is kept with the address, apart from the list
    backend!.fetchContacts().then(
      (c) => setAreas(Object.fromEntries(Object.entries(c).map(([id, x]) => [id, x.area]))),
      () => setErr('Could not load the areas.'),
    );
  };
  useEffect(load, []);

  // only areas that guests really have, with how many registrations each
  const areaOptions = useMemo(() => {
    const found = new Map<string, { name: string; n: number }>();
    for (const g of all ?? []) {
      const name = areas?.[g.id]?.trim() ?? '';
      const k = areaKey(name) || NO_AREA;
      const x = found.get(k) ?? { name: AREAS.find((a) => areaKey(a) === k) ?? (name || 'No area'), n: 0 };
      x.n++;
      found.set(k, x);
    }
    return [...found].sort(([a, x], [b, y]) => Number(a === NO_AREA) - Number(b === NO_AREA) || x.name.localeCompare(y.name));
  }, [all, areas]);

  const rows = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (all ?? []).filter(
      (g) =>
        (!chapter || g.chapterId === chapter) &&
        (!area || (areaKey(areas?.[g.id]) || NO_AREA) === area) &&
        (att === 'all' || (att === 'yes') === g.attending) &&
        (wa === 'all' || waOf(g) === wa) &&
        (!t || g.fullName.toLowerCase().includes(t) || g.phone.includes(t) || g.code.toLowerCase().includes(t) || g.company.toLowerCase().includes(t)),
    );
  }, [all, q, chapter, area, areas, att, wa]);

  const changed = (next: GateGuest | null, newArea?: string) => {
    if (next && newArea !== undefined) setAreas((m) => m && { ...m, [next.id]: newArea });
    setAll((list) => (list ?? []).flatMap((x) => (x.id !== open!.id ? [x] : next ? [next] : [])));
    setOpen(next);
  };
  if (open) return <Detail key={open.id} g={open} entries={log.get(open.id) ?? []} onClose={() => setOpen(null)} onChanged={changed} />;
  const people = rows.filter((g) => g.attending).reduce((n, g) => n + g.adults + g.kids, 0);
  // only what is still visible under the current filters is downloaded
  const chosen = picked ? rows.filter((g) => picked.has(g.id)) : [];
  const toggle = (id: string) =>
    setPicked((old) => {
      const next = new Set(old);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  async function exportCsv() {
    setCsv('busy');
    setErr('');
    try {
      downloadCsv(rows, log, await backend!.fetchContacts());
      setCsv('done');
      // stays disabled for a moment: the file can take a second to show up, and a second tap would save it twice
      setTimeout(() => setCsv(''), 2500);
    } catch {
      setErr('Could not load addresses (needs internet).');
      setCsv('');
    }
  }
  async function zip() {
    setPhotoBusy(true);
    setPhotoMsg(await downloadPhotos(chosen, setPhotoMsg).catch(() => 'Could not make the ZIP. Select fewer guests and try again.'));
    setPhotoBusy(false);
  }

  return (
    <section className="card">
      <h2>Guests {all && <span className="muted small">({rows.length} of {all.length} · {people} people attending)</span>}</h2>
      <label className="field"><span className="field-label">Search name, phone, code, company</span><input value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} /></label>
      <label className="field">
        <span className="field-label">Chapter</span>
        <select value={chapter} onChange={(e) => { setChapter(e.target.value); setLimit(PAGE); }}>
          <option value="">All chapters</option>
          {CHAPTERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className="field">
        <span className="field-label">Area</span>
        <select value={area} disabled={!areas} onChange={(e) => { setArea(e.target.value); setLimit(PAGE); }}>
          <option value="">All areas</option>
          {areas && areaOptions.map(([k, x]) => <option key={k} value={k}>{x.name} ({x.n})</option>)}
        </select>
      </label>
      <div className="two-col">
        <label className="field">
          <span className="field-label">Reply</span>
          <select value={att} onChange={(e) => { setAtt(e.target.value as Att); setLimit(PAGE); }}>
            <option value="all">All</option>
            <option value="yes">Attending</option>
            <option value="no">Declined</option>
          </select>
        </label>
        <label className="field">
          <span className="field-label">WhatsApp</span>
          <select value={wa} onChange={(e) => { setWa(e.target.value as Wa); setLimit(PAGE); }}>
            <option value="all">All</option>
            <option value="sent">Sent</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
          </select>
        </label>
      </div>
      <div className="list-tools">
        <button className="link" onClick={load}>↻ Refresh</button>
        <button className="link" disabled={!rows.length || !!csv} aria-live="polite" onClick={exportCsv}>
          {csv === 'busy' ? 'Preparing CSV…' : csv === 'done' ? '✓ CSV downloaded' : `⤓ Download CSV (${rows.length})`}
        </button>
        <button className="link" disabled={photoBusy} onClick={() => { setPicked(picked ? null : new Set()); setPhotoMsg(''); }}>{picked ? '✕ Cancel' : 'Select photos'}</button>
      </div>
      {picked && (
        <div className="select-bar">
          <label className="check">
            <input
              type="checkbox"
              disabled={photoBusy || !rows.length}
              checked={rows.length > 0 && chosen.length === rows.length}
              onChange={(e) => setPicked(new Set(e.target.checked ? rows.map((g) => g.id) : []))}
            />
            Select all {rows.length}
          </label>
          <button className="btn gold small" disabled={photoBusy || !chosen.length} onClick={zip}>{photoBusy ? 'Please wait…' : `Download ZIP (${chosen.length})`}</button>
          {photoMsg && <p className="muted small">{photoMsg}</p>}
        </div>
      )}
      {err && <p className="error">{err}</p>}
      {!all && !err && <p className="muted">Loading…</p>}
      <ul className="list">
        {rows.slice(0, limit).map((g) => (
          <li key={g.id}>
            <button aria-pressed={picked ? picked.has(g.id) : undefined} onClick={() => (picked ? toggle(g.id) : setOpen(g))}>
              <span className="person-row">
                {picked && <input type="checkbox" checked={picked.has(g.id)} readOnly tabIndex={-1} />}
                {g.thumb ? <img src={g.thumb} alt="" /> : <span className="avatar-s" />}
                <span>
                  {g.fullName}
                  <small>{chapterName(g.chapterId)} · {g.phone}</small>
                  <small>{g.attending ? `${g.adults}A + ${g.kids}K · ${g.jain} No O/G` : 'Declined'}{g.source === 'walkin' ? ' · walk-in' : ''} · WA {g.waStatus ?? 'pending'}</small>
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
      {rows.length > limit && <button className="btn ghost block" onClick={() => setLimit(limit + PAGE)}>Show more</button>}
    </section>
  );
}
