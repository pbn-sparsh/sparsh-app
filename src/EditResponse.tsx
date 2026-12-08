import { useEffect, useState } from 'react';
import { backend, EditClosedError, RateLimitError } from './backend';
import { CHAPTERS } from './chapters';
import { T } from './i18n';
import type { FormData } from './types';
import { phoneDigits } from './phone';

// Last day to change a response is 26 December 2026 (India time). The server enforces the same moment.
const EDIT_UNTIL = Date.parse('2026-12-27T00:00:00+05:30');
export const canEdit = () => Date.now() < EDIT_UNTIL;

const RESEND_AFTER = 60; // seconds

/** "Edit your response": number and chapter, then the WhatsApp OTP, then the member's own registration. */
export default function EditResponse({ onFound, onBack }: { onFound: (f: FormData) => void; onBack: () => void }) {
  const [phone, setPhone] = useState('');
  const [chapter, setChapter] = useState('');
  const [sent, setSent] = useState(false);
  const [code, setCode] = useState('');
  const [wait, setWait] = useState(0);
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (wait <= 0) return;
    const t = setTimeout(() => setWait(wait - 1), 1000);
    return () => clearTimeout(t);
  }, [wait]);

  const p = phone.replace(/\D/g, '').slice(-10);
  const failMsg = (err: unknown) => (err instanceof EditClosedError ? T.editClosed : err instanceof RateLimitError ? T.passTooMany : T.needInternetShort);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (!/^[6-9]\d{9}$/.test(p)) return setMsg(T.phoneInvalid);
    if (!chapter) return setMsg(T.chapterPick);
    setBusy(true);
    setMsg('');
    try {
      const r = await backend!.sendEditOtp(p, chapter);
      if (r === 'sent') {
        setSent(true);
        setCode('');
        setWait(RESEND_AFTER);
      } else {
        setMsg({ not_found: T.responseNotFound, rate_limited: T.passTooMany, locked: T.otpLocked, closed: T.editClosed, send_failed: T.otpSendFailed }[r]);
      }
    } catch (err) {
      setMsg(failMsg(err));
    }
    setBusy(false);
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    if (!/^\d{6}$/.test(code)) return setMsg(T.otpInvalid);
    setBusy(true);
    setMsg('');
    try {
      const v = await backend!.verifyEditOtp(p, code);
      if ('error' in v) {
        setMsg({ wrong: T.otpWrong, expired: T.otpExpired, locked: T.otpLocked }[v.error]);
      } else {
        const found = await backend!.findResponse(p, chapter, v.token);
        if (found) return onFound(found);
        setMsg(T.responseNotFound);
      }
    } catch (err) {
      setMsg(failMsg(err));
    }
    setBusy(false);
  }

  if (sent) {
    return (
      <form className="card" onSubmit={verify}>
        <h2>{T.editResponse}</h2>
        <p className="muted">{T.otpSent(p.slice(-4))}</p>
        <label className="field">
          <span className="field-label">{T.otpLabel}</span>
          {/* One real input (paste, autofill and backspace just work) lying over six drawn boxes. */}
          <span className={msg ? 'otp bad' : 'otp'}>
            {Array.from({ length: 6 }, (_, i) => (
              <span key={i} aria-hidden="true" className={`otp-box${code[i] ? ' filled' : ''}${i === Math.min(code.length, 5) ? ' active' : ''}`}>
                {code[i] && <b>{code[i]}</b>}
              </span>
            ))}
            <input
              value={code}
              inputMode="numeric"
              autoComplete="one-time-code"
              autoFocus
              onSelect={(e) => e.currentTarget.setSelectionRange(code.length, code.length)}
              onChange={(e) => { setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setMsg(''); }}
            />
          </span>
        </label>
        {msg && <p className="error otp-error">{msg}</p>}
        <button className="btn gold block otp-verify" disabled={busy}>{busy ? '…' : T.otpVerify}</button>
        <div className="otp-links">
          <button type="button" className="link" onClick={() => { setSent(false); setMsg(''); }}>{T.otpChangeNumber}</button>
          <button type="button" className="link" disabled={busy || wait > 0} onClick={() => send()}>
            {wait > 0 ? T.otpResendIn(wait) : T.otpResend}
          </button>
        </div>
      </form>
    );
  }

  return (
    <form className="card" onSubmit={send}>
      <h2>{T.editResponse}</h2>
      <p className="muted">{T.editIntro}</p>
      <label className="field">
        <span className="field-label">{T.whatsapp}</span>
        <input value={phone} inputMode="numeric" autoComplete="tel" maxLength={16} placeholder="9876543210" onChange={(e) => setPhone(phoneDigits(e.target.value))} />
      </label>
      <label className="field">
        <span className="field-label">{T.chapter}</span>
        <select value={chapter} onChange={(e) => setChapter(e.target.value)}>
          <option value="">{T.chapterPick}</option>
          {CHAPTERS.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
        </select>
      </label>
      {msg && <p className="error">{msg}</p>}
      <div className="row">
        <button type="button" className="btn ghost" onClick={onBack}>{T.back}</button>
        <button className="btn gold" disabled={busy}>{busy ? '…' : T.sendOtp}</button>
      </div>
    </form>
  );
}
