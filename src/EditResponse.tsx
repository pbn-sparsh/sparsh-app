import { useState } from 'react';
import { backend, EditClosedError, RateLimitError } from './backend';
import { CHAPTERS } from './chapters';
import { T } from './i18n';
import type { FormData } from './types';
import { phoneDigits } from './phone';

// Last day to change a response is 26 December 2026 (India time). The server enforces the same moment.
const EDIT_UNTIL = Date.parse('2026-12-27T00:00:00+05:30');
export const canEdit = () => Date.now() < EDIT_UNTIL;

/** "Edit your response": find your own registration by WhatsApp number and chapter. */
export default function EditResponse({ onFound, onBack }: { onFound: (f: FormData) => void; onBack: () => void }) {
  const [phone, setPhone] = useState('');
  const [chapter, setChapter] = useState('');
  const [msg, setMsg] = useState('');
  const [busy, setBusy] = useState(false);

  async function find(e: React.FormEvent) {
    e.preventDefault();
    const p = phone.replace(/\D/g, '').slice(-10);
    if (!/^[6-9]\d{9}$/.test(p)) return setMsg(T.phoneInvalid);
    if (!chapter) return setMsg(T.chapterPick);
    setBusy(true);
    setMsg('');
    try {
      const found = await backend!.findResponse(p, chapter);
      if (found) return onFound(found);
      setMsg(T.responseNotFound);
    } catch (err) {
      setMsg(err instanceof EditClosedError ? T.editClosed : err instanceof RateLimitError ? T.passTooMany : T.needInternetShort);
    }
    setBusy(false);
  }

  return (
    <form className="card" onSubmit={find}>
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
        <button className="btn gold" disabled={busy}>{busy ? '…' : T.findResponse}</button>
      </div>
    </form>
  );
}
