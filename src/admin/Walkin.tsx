import { useState } from 'react';
import { CHAPTERS } from '../chapters';
import type { GateGuest } from '../model';
import PhotoCropper from '../PhotoCropper';
import type { Gate } from './useGate';
import { phoneDigits } from '../phone';

const PHONE = /^[6-9]\d{9}$/;

export default function Walkin({ gate }: { gate: Gate }) {
  const [f, setF] = useState({ fullName: '', phone: '', chapterId: '', company: '', photo: '', thumb: '', adults: 1, kids: 0, jain: 0 });
  const [err, setErr] = useState('');
  const [done, setDone] = useState<GateGuest | null>(null);
  const [cropFile, setCropFile] = useState<File | null>(null);
  const total = f.adults + f.kids;
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  async function save() {
    const phone = f.phone.replace(/\D/g, '').slice(-10);
    if (!f.fullName.trim() || !PHONE.test(phone) || !f.chapterId || !f.company.trim() || !f.photo) {
      return setErr('Name, valid WhatsApp number, chapter, company and photo are required.');
    }
    setErr('');
    const g = await gate.addWalkin({ ...f, fullName: f.fullName.trim(), phone, jain: Math.min(f.jain, total) });
    setDone(g);
  }

  if (done)
    return (
      <section className="card">
        <p className="alert ok">{done.fullName} registered and admitted ✓</p>
        <p className="mono">{done.code}</p>
        <p className="muted small">Saved on this phone; it uploads automatically when internet is available.</p>
        <button className="btn gold block" onClick={() => { setDone(null); setF({ fullName: '', phone: '', chapterId: '', company: '', photo: '', thumb: '', adults: 1, kids: 0, jain: 0 }); }}>Next walk-in</button>
      </section>
    );

  return (
    <section className="card">
      <h2>Walk-in registration</h2>
      <label className="field"><span className="field-label">Full name *</span><input value={f.fullName} onChange={(e) => set({ fullName: e.target.value })} /></label>
      <label className="field"><span className="field-label">WhatsApp number *</span><input inputMode="numeric" value={f.phone} onChange={(e) => set({ phone: phoneDigits(e.target.value) })} /></label>
      <label className="field"><span className="field-label">Chapter *</span>
        <select value={f.chapterId} onChange={(e) => set({ chapterId: e.target.value })}>
          <option value="">Select</option>
          {CHAPTERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      <label className="field"><span className="field-label">Company *</span><input value={f.company} onChange={(e) => set({ company: e.target.value })} /></label>
      <div className="field">
        <span className="field-label">Photo *</span>
        <div className="photo-row">
          <div className="photo-preview">{f.photo ? <img src={f.photo} alt="" /> : 'Photo'}</div>
          <label className="btn ghost">Take photo<input type="file" accept="image/*" capture="user" hidden onChange={(e) => { setCropFile(e.target.files?.[0] ?? null); e.target.value = ''; }} /></label>
        </div>
      </div>
      <div className="steppers">
        <div className="mini-stepper"><span>Adults</span><button onClick={() => set({ adults: Math.max(1, f.adults - 1) })}>−</button><output>{f.adults}</output><button onClick={() => set({ adults: f.adults + 1 })}>+</button></div>
        <div className="mini-stepper"><span>Kids</span><button onClick={() => set({ kids: Math.max(0, f.kids - 1) })}>−</button><output>{f.kids}</output><button onClick={() => set({ kids: f.kids + 1 })}>+</button></div>
        <div className="mini-stepper"><span>No onion-garlic</span><button onClick={() => set({ jain: Math.max(0, f.jain - 1) })}>−</button><output>{Math.min(f.jain, total)}</output><button onClick={() => set({ jain: Math.min(total, f.jain + 1) })}>+</button></div>
      </div>
      {err && <p className="error">{err}</p>}
      <button className="btn gold block" onClick={save}>Register and admit {total}</button>
      {cropFile && (
        <PhotoCropper
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onError={() => { setCropFile(null); setErr('Could not read that photo. Try again.'); }}
          onDone={(photo, thumb) => { set({ photo, thumb }); setCropFile(null); }}
        />
      )}
    </section>
  );
}
