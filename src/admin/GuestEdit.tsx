import { useState } from 'react';
import { CHAPTERS } from '../chapters';
import type { GateGuest, GuestPatch } from '../model';

interface Props {
  g: GateGuest;
  onCancel: () => void;
  /** Returns an error message, or '' when saved. */
  onSave: (patch: GuestPatch) => Promise<string>;
}

export default function GuestEdit({ g, onCancel, onSave }: Props) {
  const [f, setF] = useState<GuestPatch>({
    fullName: g.fullName, phone: g.phone, chapterId: g.chapterId, company: g.company,
    attending: g.attending, adults: g.adults, kids: g.kids, jain: g.jain, special: g.special,
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const set = (p: Partial<GuestPatch>) => setF((x) => ({ ...x, ...p }));
  const total = f.adults + f.kids;

  async function save() {
    const phone = f.phone.replace(/\D/g, '').slice(-10);
    if (!f.fullName.trim() || !/^[6-9]\d{9}$/.test(phone)) return setErr('Name and a valid WhatsApp number are required.');
    if (f.attending && total === 0) return setErr('An attending guest needs at least one person.');
    setErr('');
    setBusy(true);
    const counts = f.attending ? { adults: f.adults, kids: f.kids, jain: Math.min(f.jain, total) } : { adults: 0, kids: 0, jain: 0 };
    const msg = await onSave({ ...f, ...counts, fullName: f.fullName.trim(), phone });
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
      <label className="field"><span className="field-label">Full name</span><input value={f.fullName} onChange={(e) => set({ fullName: e.target.value })} /></label>
      <label className="field"><span className="field-label">WhatsApp number</span><input inputMode="numeric" value={f.phone} onChange={(e) => set({ phone: e.target.value })} /></label>
      <label className="field"><span className="field-label">Chapter</span>
        <select value={f.chapterId} onChange={(e) => set({ chapterId: e.target.value })}>
          {CHAPTERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className="field"><span className="field-label">Company</span><input value={f.company} onChange={(e) => set({ company: e.target.value })} /></label>
      <label className="check"><input type="checkbox" checked={!!f.attending} onChange={(e) => set({ attending: e.target.checked, adults: e.target.checked ? Math.max(1, f.adults) : f.adults })} /> Attending</label>
      {f.attending && (
        <div className="steppers">
          {stepper('Adults', 'adults', 20)}
          {stepper('Kids', 'kids', 20)}
          {stepper('Jain', 'jain', total)}
        </div>
      )}
      <label className="field"><span className="field-label">Special</span><input value={f.special} onChange={(e) => set({ special: e.target.value })} /></label>
      {err && <p className="error">{err}</p>}
      <div className="row">
        <button className="btn ghost" disabled={busy} onClick={onCancel}>Cancel</button>
        <button className="btn gold" disabled={busy} onClick={save}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </section>
  );
}
