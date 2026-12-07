import { useState } from 'react';
import { CHAPTERS } from '../chapters';
import { childCount, emptyDetails, type Details } from '../family';
import FamilyStep from '../FamilyStep';
import type { GateGuest, GuestPatch } from '../model';
import AreaPicker from '../AreaPicker';
import { phoneDigits } from '../phone';

interface Props {
  g: GateGuest;
  /** Home address and area; null when they could not be loaded (they are then left as they are). */
  contact: { address: string; area: string } | null;
  onCancel: () => void;
  /** Returns an error message, or '' when saved. */
  onSave: (patch: GuestPatch) => Promise<string>;
}

export default function GuestEdit({ g, contact, onCancel, onSave }: Props) {
  const [f, setF] = useState<GuestPatch>({
    fullName: g.fullName, phone: g.phone, chapterId: g.chapterId, company: g.company,
    attending: g.attending, adults: g.adults, kids: g.kids, jain: g.jain, special: g.special,
  });
  // registrations from the new form also keep who is coming; older ones and walk-ins only have counts
  const [details, setDetails] = useState<Details | undefined>(g.details && { ...emptyDetails(), ...g.details, food: g.jain > 0 ? 'nog' : 'regular' });
  const [address, setAddress] = useState(contact?.address ?? '');
  const [area, setArea] = useState(contact?.area ?? '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<GuestPatch>) => setF((x) => ({ ...x, ...p }));
  const total = f.adults + f.kids;

  async function save() {
    const phone = f.phone.replace(/\D/g, '').slice(-10);
    const fullName = details ? `${details.first.trim()} ${details.last.trim()}`.trim() : f.fullName.trim();
    if (!fullName || !/^[6-9]\d{9}$/.test(phone)) return setErr('Name and a valid WhatsApp number are required.');
    if (f.attending && !details && total === 0) return setErr('An attending guest needs at least one person.');
    setErr('');
    setBusy(true);
    let counts = { adults: f.adults, kids: f.kids, jain: Math.min(f.jain, total) };
    if (details) {
      const adults = 1 + (details.companion ? 1 : 0);
      const kids = childCount(details.children);
      counts = { adults, kids, jain: details.food === 'nog' ? adults + kids : 0 };
    }
    if (!f.attending) counts = { adults: 0, kids: 0, jain: 0 };
    const family = details && (f.attending ? details : { ...details, companion: '' as const, children: emptyDetails().children });
    const msg = await onSave({
      ...f, ...counts, fullName, phone, details: family,
      address: contact && address.trim() !== contact.address ? address.trim() : undefined,
      area: contact && area.trim() !== contact.area ? area.trim() : undefined,
    });
    if (msg) {
      setErr(msg);
      setBusy(false);
    }
  }

  const stepper = (label: string, key: 'adults' | 'kids' | 'jain', max: number) => (
    <div className="mini-stepper">
      <span>{label}</span>
      <button type="button" onClick={() => set({ [key]: Math.max(0, f[key] - 1) })}>−</button>
      <output>{Math.min(f[key], max)}</output>
      <button type="button" onClick={() => set({ [key]: Math.min(max, f[key] + 1) })}>+</button>
    </div>
  );

  return (
    <section className="card">
      <h2>Edit · {g.code}</h2>
      {details ? (
        <div className="two-col">
          <label className="field"><span className="field-label">First name</span><input value={details.first} maxLength={60} onChange={(e) => setDetails({ ...details, first: e.target.value })} /></label>
          <label className="field"><span className="field-label">Last name</span><input value={details.last} maxLength={60} onChange={(e) => setDetails({ ...details, last: e.target.value })} /></label>
        </div>
      ) : (
        <label className="field"><span className="field-label">Full name</span><input value={f.fullName} onChange={(e) => set({ fullName: e.target.value })} /></label>
      )}
      <label className="field"><span className="field-label">WhatsApp number</span><input inputMode="numeric" value={f.phone} onChange={(e) => set({ phone: phoneDigits(e.target.value) })} /></label>
      <label className="field"><span className="field-label">Chapter</span>
        <select value={f.chapterId} onChange={(e) => set({ chapterId: e.target.value })}>
          {CHAPTERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className="field"><span className="field-label">Company</span><input value={f.company} onChange={(e) => set({ company: e.target.value })} /></label>
      {contact ? (
        <>
          <label className="field"><span className="field-label">Home address</span><textarea value={address} maxLength={300} rows={3} onChange={(e) => setAddress(e.target.value)} /></label>
          <AreaPicker label="Area" city={CHAPTERS.find((c) => c.id === f.chapterId)?.city} value={area} onChange={setArea} />
        </>
      ) : (
        <p className="muted small">Address and area could not be loaded, so they cannot be changed now.</p>
      )}
      <label className="check"><input type="checkbox" checked={!!f.attending} onChange={(e) => set({ attending: e.target.checked, adults: e.target.checked ? Math.max(1, f.adults) : f.adults })} /> Attending</label>
      {f.attending && (details ? (
        <FamilyStep details={details} onChange={setDetails} you="Member" />
      ) : (
        <div className="steppers">
          {stepper('Adults', 'adults', 20)}
          {stepper('Kids', 'kids', 20)}
          {stepper('No onion-garlic', 'jain', total)}
        </div>
      ))}
      <label className="field"><span className="field-label">Special</span><input value={f.special} onChange={(e) => set({ special: e.target.value })} /></label>
      {err && <p className="error">{err}</p>}
      <div className="row">
        <button className="btn ghost" disabled={busy} onClick={onCancel}>Cancel</button>
        <button className="btn gold" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </section>
  );
}
