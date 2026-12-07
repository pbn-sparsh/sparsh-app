import { useEffect, useState } from 'react';
import { backend } from '../backend';
import { saveBackup } from '../backup';
import type { Session } from '../model';
import Dashboard from './Dashboard';
import Entries from './Entries';
import Guests from './Guests';
import InstallButton from './InstallButton';
import Scan from './Scan';
import Volunteers from './Volunteers';
import Walkin from './Walkin';
import { useGate } from './useGate';

function Login({ onDone }: { onDone: (s: Session) => void }) {
  const [email, setEmail] = useState('');
  const [pw, setPw] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  async function go(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setErr('');
    try {
      onDone(await backend!.signIn(email.trim(), pw));
    } catch (x) {
      setErr(x instanceof Error ? x.message : 'Sign in failed');
    }
    setBusy(false);
  }
  return (
    <main className="wrap narrow">
      <form className="card" onSubmit={go}>
        <h2>Sparsh 2027 · Desk</h2>
        <label className="field"><span className="field-label">Email</span><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" /></label>
        <label className="field"><span className="field-label">Password</span><input type="password" value={pw} onChange={(e) => setPw(e.target.value)} autoComplete="current-password" /></label>
        {err && <p className="error">{err}</p>}
        <button className="btn gold block" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
        <InstallButton />
        {backend?.mode === 'local' && <p className="hint">Dev mode: any email, password sparsh2027.</p>}
      </form>
    </main>
  );
}

type Tab = 'scan' | 'entries' | 'walkin' | 'dash' | 'guests' | 'staff';

function Desk({ session, onOut }: { session: Session; onOut: () => void }) {
  const gate = useGate(session.name);
  const [tab, setTab] = useState<Tab>('scan');
  const s = gate.state;
  const ready = !!s && s.guests.length > 0;

  // Back must not drop a signed-in volunteer onto the guest form: it returns to Scan and stays on the desk.
  useEffect(() => {
    const hold = () => {
      if (!history.state?.desk) history.pushState({ desk: true }, '');
    };
    const back = () => {
      setTab('scan');
      hold();
    };
    hold();
    // browsers ignore history added before the person has touched the page, so add it again on a tap
    window.addEventListener('pointerdown', hold);
    window.addEventListener('popstate', back);
    return () => {
      window.removeEventListener('pointerdown', hold);
      window.removeEventListener('popstate', back);
    };
  }, []);

  const badge = gate.pending === 0 ? (gate.online ? '✓ Synced' : '✓ Synced · offline') : `${gate.pending} pending`;
  const badgeClass = gate.pending === 0 ? 'ok' : gate.online ? 'warn' : 'bad';

  return (
    <>
      <header className="bar">
        <div className="bar-left">
          <strong>Sparsh 2027</strong>
          <span className="muted">{s?.deviceName || s?.deviceId} · {session.name}</span>
        </div>
        <div className="bar-right">
          <span className={'pill ' + badgeClass} role="status">{gate.syncing ? 'Syncing…' : badge}</span>
          <button className="link light" onClick={onOut}>Sign out</button>
        </div>
      </header>
      <nav className="tabs">
        <button className={tab === 'scan' ? 'on' : ''} onClick={() => setTab('scan')}>Scan</button>
        <button className={tab === 'entries' ? 'on' : ''} onClick={() => setTab('entries')}>Entries</button>
        <button className={tab === 'walkin' ? 'on' : ''} onClick={() => setTab('walkin')}>Walk-in</button>
        {session.role === 'super' && <button className={tab === 'dash' ? 'on' : ''} onClick={() => setTab('dash')}>Dashboard</button>}
        {session.role === 'super' && <button className={tab === 'guests' ? 'on' : ''} onClick={() => setTab('guests')}>Guests</button>}
        {session.role === 'super' && <button className={tab === 'staff' ? 'on' : ''} onClick={() => setTab('staff')}>Volunteers</button>}
      </nav>
      <main className="wrap">
        {s && (
          <section className="card slim">
            <div className="readiness">
              <div>
                <strong>{ready ? `Guest list ${s.guests.length} ✓` : 'Guest list not downloaded'}</strong>
                <div className="muted small">{s.listUpdatedAt ? 'Updated ' + new Date(s.listUpdatedAt).toLocaleString() : 'Download it on good wifi before the event.'}</div>
              </div>
              <button className="btn ghost small" onClick={gate.refreshList}>{ready ? 'Refresh' : 'Download'}</button>
            </div>
            <label className="field inline">
              <span className="small muted">Gate name</span>
              <input defaultValue={s.deviceName} placeholder="e.g. Gate 2" onBlur={(e) => gate.rename(e.target.value.trim())} />
            </label>
            {gate.error && <p className="error">{gate.error}</p>}
            {gate.pending > 0 && <button className="btn ghost small" onClick={() => saveBackup(s)}>Save unsent scans to a file ({gate.pending})</button>}
            <InstallButton />
          </section>
        )}
        {tab === 'scan' && s && <Scan gate={gate} />}
        {tab === 'entries' && s && <Entries gate={gate} />}
        {tab === 'walkin' && s && <Walkin gate={gate} />}
        {tab === 'dash' && <Dashboard online={gate.online} />}
        {tab === 'guests' && session.role === 'super' && <Guests />}
        {tab === 'staff' && session.role === 'super' && <Volunteers me={session.email} />}
      </main>
    </>
  );
}

export default function Admin() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  useEffect(() => {
    document.title = 'Sparsh Desk';
    backend?.getSession().then(setSession, () => setSession(null));
  }, []);
  if (!backend) return <main className="wrap narrow"><section className="card"><h2>Not configured</h2><p>Backend keys are missing.</p></section></main>;
  if (session === undefined) return <p className="boot">Loading…</p>;
  if (!session) return <Login onDone={setSession} />;
  return <Desk session={session} onOut={async () => { await backend!.signOut(); setSession(null); }} />;
}
