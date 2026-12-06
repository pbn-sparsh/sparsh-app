import { useEffect, useState } from 'react';
import { backend } from '../backend';
import type { StaffMember } from '../model';

const empty = { name: '', email: '', password: '', role: 'gate' as 'gate' | 'super' };

export default function Volunteers({ me }: { me: string }) {
  const [list, setList] = useState<StaffMember[]>([]);
  const [f, setF] = useState(empty);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [ok, setOk] = useState('');

  const load = () => backend!.listStaff().then(setList, (e) => setErr(e instanceof Error ? e.message : 'Could not load'));
  useEffect(() => { void load(); }, []);

  async function add(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    setOk('');
    try {
      await backend!.addStaff({ ...f, name: f.name.trim(), email: f.email.trim() });
      setOk(`${f.name.trim()} added. Share the email + password with them (they can sign in at /admin).`);
      setF(empty);
      await load();
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Failed');
    }
    setBusy(false);
  }

  async function remove(m: StaffMember) {
    if (!confirm(`Remove ${m.name || m.email}? They will no longer be able to sign in.`)) return;
    setErr('');
    setOk('');
    try {
      await backend!.removeStaff(m.userId);
      await load();
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Failed');
    }
  }

  return (
    <>
      <form className="card" onSubmit={add}>
        <h2>Add volunteer</h2>
        <label className="field"><span className="field-label">Name</span><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></label>
        <label className="field"><span className="field-label">Email</span><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} autoComplete="off" required /></label>
        <label className="field"><span className="field-label">Temporary password (min 8)</span><input value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} minLength={8} autoComplete="off" required /></label>
        <div className="seg">
          <button type="button" className={f.role === 'gate' ? 'on' : ''} onClick={() => setF({ ...f, role: 'gate' })}>Gate volunteer</button>
          <button type="button" className={f.role === 'super' ? 'on' : ''} onClick={() => setF({ ...f, role: 'super' })}>Super admin</button>
        </div>
        {err && <p className="error">{err}</p>}
        {ok && <p className="hint">{ok}</p>}
        <button className="btn gold block" disabled={busy}>{busy ? 'Adding…' : 'Add volunteer'}</button>
      </form>
      <section className="card">
        <h2>Desk team ({list.length})</h2>
        <ul className="list static">
          {list.map((m) => (
            <li key={m.userId}>
              <span>{m.name || '—'} <small>{m.email} · {m.role === 'super' ? 'Super admin' : 'Gate'}</small></span>
              {m.email !== me && m.userId !== 'me' && <button className="btn ghost small" style={{ width: 'auto' }} onClick={() => remove(m)}>Remove</button>}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
