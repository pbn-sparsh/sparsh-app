import { useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import { CHAPTERS } from '../chapters';
import { admittedFor, entriesFor, findByCode, search } from '../gate';
import { whoWhere, type GateGuest } from '../model';
import type { Gate } from './useGate';

function Camera({ onCode }: { onCode: (c: string) => void }) {
  const video = useRef<HTMLVideoElement>(null);
  const [msg, setMsg] = useState('Starting camera…');
  useEffect(() => {
    let stop = false;
    let stream: MediaStream | null = null;
    let raf = 0;
    let last = 0;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true })!;
    navigator.mediaDevices
      ?.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      .then((st) => {
        if (stop) return st.getTracks().forEach((t) => t.stop());
        stream = st;
        const v = video.current!;
        v.srcObject = st;
        v.play();
        setMsg('Point the camera at the QR');
        const tick = (t: number) => {
          if (stop) return;
          if (t - last > 120 && v.readyState >= 2 && v.videoWidth) {
            last = t;
            const scale = Math.min(1, 480 / v.videoWidth);
            canvas.width = Math.round(v.videoWidth * scale);
            canvas.height = Math.round(v.videoHeight * scale);
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            const img = ctx.getImageData(0, 0, canvas.width, canvas.height);
            const r = jsQR(img.data, img.width, img.height, { inversionAttempts: 'dontInvert' });
            if (r?.data) onCode(r.data);
          }
          raf = requestAnimationFrame(tick);
        };
        raf = requestAnimationFrame(tick);
      })
      .catch(() => setMsg('Camera not available. Type the code below.'));
    return () => {
      stop = true;
      cancelAnimationFrame(raf);
      stream?.getTracks().forEach((t) => t.stop());
    };
  }, [onCode]);
  return (
    <div className="camera">
      <video ref={video} playsInline muted />
      <div className="camera-frame" />
      <p className="camera-msg">{msg}</p>
    </div>
  );
}

function Stepper({ label, value, max, onChange }: { label: string; value: number; max: number; onChange: (n: number) => void }) {
  return (
    <div className="mini-stepper">
      <span>{label}</span>
      <button type="button" disabled={value <= 0} onClick={() => onChange(value - 1)}>−</button>
      <output>{value}</output>
      <button type="button" disabled={value >= max} onClick={() => onChange(value + 1)}>+</button>
    </div>
  );
}

function Result({ gate, guest, onClose }: { gate: Gate; guest: GateGuest; onClose: () => void }) {
  const s = gate.state!;
  const done = admittedFor(s, guest.id);
  const before = entriesFor(s, guest.id);
  const leftA = Math.max(0, guest.adults - done.adults);
  const leftK = Math.max(0, guest.kids - done.kids);
  const [a, setA] = useState(leftA);
  const [k, setK] = useState(leftK);
  const [extra, setExtra] = useState(false);
  const [ok, setOk] = useState('');
  const chapter = CHAPTERS.find((c) => c.id === guest.chapterId);
  const full = leftA + leftK === 0;
  const maxA = extra ? 20 : leftA;
  const maxK = extra ? 20 : leftK;

  async function go() {
    await gate.admit(guest, a, k);
    setOk(`Admitted ${a} adult${a === 1 ? '' : 's'} + ${k} kid${k === 1 ? '' : 's'} ✓`);
  }

  return (
    <section className="card result">
      <div className="person">
        {guest.thumb ? <img src={guest.thumb} alt="" /> : <div className="avatar">{guest.fullName[0]}</div>}
        <div>
          <h3>{guest.fullName}</h3>
          <p className="muted small">{chapter?.name ?? guest.chapterId} · {guest.company}</p>
          <p className="mono small">{guest.code}</p>
        </div>
      </div>
      {!guest.attending && <p className="alert warn">This person replied “not attending”. Admitting counts as an override.</p>}
      <p className="counts">
        Registered <b>{guest.adults}</b> adults + <b>{guest.kids}</b> kids · Inside <b>{done.adults}</b> + <b>{done.kids}</b>
      </p>
      {before.map((e) => (
        <p key={e.id} className="muted small">{new Date(e.scannedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · {e.adultsIn} + {e.kidsIn} · {whoWhere(e)}</p>
      ))}
      {ok ? (
        <>
          <p className="alert ok">{ok}</p>
          <button className="btn gold block" onClick={onClose}>Next guest</button>
        </>
      ) : (
        <>
          {full && !extra && <p className="alert warn">Everyone registered is already inside.</p>}
          {(!full || extra) && (
            <div className="steppers">
              <Stepper label="Adults" value={a} max={maxA} onChange={setA} />
              <Stepper label="Kids" value={k} max={maxK} onChange={setK} />
            </div>
          )}
          <div className="row">
            <button className="btn ghost" onClick={onClose}>Cancel</button>
            {(!full || extra) && <button className="btn gold" disabled={a + k === 0} onClick={go}>Admit {a + k}</button>}
          </div>
          <label className="check"><input type="checkbox" checked={extra} onChange={(e) => { setExtra(e.target.checked); if (!e.target.checked) { setA(Math.min(a, leftA)); setK(Math.min(k, leftK)); } }} /> Allow extra people (override, will be flagged)</label>
        </>
      )}
    </section>
  );
}

export default function Scan({ gate }: { gate: Gate }) {
  const [guest, setGuest] = useState<GateGuest | null>(null);
  const [notFound, setNotFound] = useState('');
  const [q, setQ] = useState('');
  const [camOn, setCamOn] = useState(true);
  const stateRef = useRef(gate.state);
  stateRef.current = gate.state;

  const [checking, setChecking] = useState(false);
  const gateRef = useRef(gate);
  gateRef.current = gate;
  const asked = useRef({ code: '', at: 0 });

  const open = (g: GateGuest) => {
    setNotFound('');
    setGuest(g);
    setCamOn(false);
    navigator.vibrate?.(60);
  };
  const onCode = useRef(async (raw: string) => {
    const g = stateRef.current && findByCode(stateRef.current, raw);
    if (g) return open(g);
    // Not on this phone: the guest may have registered after the last download, so ask the server once.
    const code = raw.trim();
    if (asked.current.code === code && Date.now() - asked.current.at < 15000) return;
    asked.current = { code, at: Date.now() };
    setNotFound('');
    setChecking(true);
    // give up after 6 s so a weak network never holds the gate
    await Promise.race([gateRef.current.updateList(), new Promise((r) => setTimeout(r, 6000))]);
    setChecking(false);
    const now = stateRef.current && findByCode(stateRef.current, raw);
    if (now) open(now);
    else setNotFound(raw.slice(0, 40));
  }).current;

  const results = gate.state ? search(gate.state, q) : [];
  const typedCode = /^SP27-/i.test(q.trim()) && gate.state ? findByCode(gate.state, q) : undefined;

  function close() {
    setGuest(null);
    setQ('');
    setNotFound('');
    setCamOn(true);
  }

  return (
    <>
      {guest ? (
        <Result gate={gate} guest={guest} onClose={close} />
      ) : (
        <section className="card slim">
          {camOn ? <Camera onCode={onCode} /> : <button className="btn ghost block" onClick={() => setCamOn(true)}>Open camera</button>}
          {checking && <p className="alert warn">Checking the latest list…</p>}
          {notFound && <p className="alert bad">Not found: {notFound}{gate.online ? '' : ' (phone is offline, list may be old)'}</p>}
          <label className="field">
            <span className="field-label">Search by name, phone or code</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Type at least 2 letters" />
          </label>
          {typedCode && <button className="btn gold block" onClick={() => setGuest(typedCode)}>Open {typedCode.fullName}</button>}
          <ul className="list">
            {results.map((g) => (
              <li key={g.id}>
                <button onClick={() => { setGuest(g); setCamOn(false); }}>
                  <span><b>{g.fullName}</b><small>{g.company}</small></span>
                  <span className="mono small">{g.code}</span>
                </button>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
