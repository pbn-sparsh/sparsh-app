import { useEffect, useState } from 'react';
import { backend, RateLimitError } from './backend';
import { CHAPTERS } from './chapters';
import { T } from './i18n';
import { loadPass, passUrl, savePass } from './myPass';
import { phoneDigits } from './phone';

/** "Already registered? Get your Entry QR": the saved pass, or find it by number and chapter. */
export default function FindPass() {
  const [saved, setSaved] = useState('');
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState('');
  const [chapter, setChapter] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    loadPass().then((p) => setSaved(p?.code ?? ''), () => {});
  }, []);

  async function find(e: React.FormEvent) {
    e.preventDefault();
    const p = phone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(p)) return setMsg(T.phoneInvalid);
    if (!chapter) return setMsg(T.chapterPick);
    setBusy(true);
    setMsg('');
    try {
      const pass = await backend!.findPass(p, chapter);
      if (!pass) setMsg(T.passNotFound);
      else {
        await savePass(pass);
        location.assign(passUrl(pass.code));
        return;
      }
    } catch (err) {
      setMsg(err instanceof RateLimitError ? T.passTooMany : T.needInternetShort);
    }
    setBusy(false);
  }

  return (
    <section className="card slim">
      {saved && <a className="btn gold block as-link" href={passUrl(saved)}>{T.myPass}</a>}
      <button type="button" className="find-toggle" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span>{T.alreadyRegistered}</span>
        <b>{T.getQr} {open ? '▴' : '▾'}</b>
      </button>
      {open && (
        <form onSubmit={find}>
          <label className="field">
            <span className="field-label">{T.whatsapp}</span>
            <input value={phone} inputMode="numeric" autoComplete="tel" maxLength={16} onChange={(e) => setPhone(phoneDigits(e.target.value))} />
          </label>
          <label className="field">
            <span className="field-label">{T.chapter}</span>
            <select value={chapter} onChange={(e) => setChapter(e.target.value)}>
              <option value="">{T.chapterPick}</option>
              {CHAPTERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
            </select>
          </label>
          {msg && <p className="error">{msg}</p>}
          <button className="btn maroon block" disabled={busy}>{busy ? '…' : T.getQr}</button>
        </form>
      )}
    </section>
  );
}
