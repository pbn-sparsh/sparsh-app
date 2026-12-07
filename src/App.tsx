import { useEffect, useRef, useState } from 'react';
import { CHAPTERS } from './chapters';
import { T } from './i18n';
import EventCard from './EventCard';
import FindPass from './FindPass';
import { passUrl, savePass } from './myPass';
import PhotoCropper from './PhotoCropper';
import { downloadPass, passDataUrl } from './pass';
import { backend, DuplicateError, RateLimitError } from './backend';
import { clearDraft, loadDraft, saveDraft } from './storage';
import type { FormData, Registration } from './types';
import { emptyForm } from './types';

type Errors = Partial<Record<string, string>>;

function normalizePhone(input: string): string {
  let d = input.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
}

function validateDetails(f: FormData): Errors {
  const e: Errors = {};
  if (!f.fullName.trim()) e.fullName = T.required;
  if (!/^[6-9]\d{9}$/.test(normalizePhone(f.phone))) e.phone = T.phoneInvalid;
  if (!f.chapterId) e.chapterId = T.required;
  if (!f.company.trim()) e.company = T.required;
  if (f.email.trim() && !/^\S+@\S+\.\S+$/.test(f.email.trim())) e.email = T.emailInvalid;
  if (!f.photo) e.photo = T.photoRequired;
  return e;
}

function Stepper(props: { label: string; value: number; min: number; max: number; onChange: (n: number) => void }) {
  const { label, value, min, max, onChange } = props;
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="stepper">
        <button type="button" aria-label="−" disabled={value <= min} onClick={() => onChange(value - 1)}>
          −
        </button>
        <output>{value}</output>
        <button type="button" aria-label="+" disabled={value >= max} onClick={() => onChange(value + 1)}>
          +
        </button>
      </div>
    </div>
  );
}

function Field(props: { label: string; error?: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="field">
      <span className="field-label">{props.label}</span>
      {props.children}
      {props.hint && !props.error && <span className="hint">{props.hint}</span>}
      {props.error && <span className="error">{props.error}</span>}
    </label>
  );
}

function SuggestionBox() {
  const [name, setName] = useState('');
  const [text, setText] = useState('');
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');
  async function send() {
    if (!text.trim()) return setErr(T.required);
    setErr('');
    try {
      await backend?.sendSuggestion(name.trim(), text.trim());
    } catch {
      return setErr(T.needInternet);
    }
    setName('');
    setText('');
    setMsg(T.suggestThanks);
  }
  return (
    <section className="card">
      <h2>{T.suggestTitle}</h2>
      <p className="muted">{T.suggestIntro}</p>
      <Field label={T.suggestName}>
        <input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </Field>
      <Field label={T.suggestText} error={err}>
        <textarea value={text} maxLength={800} onChange={(e) => setText(e.target.value)} />
      </Field>
      <button type="button" className="btn gold block" onClick={send}>
        {T.suggestSend}
      </button>
      {msg && <p className="ok" role="status">{msg}</p>}
    </section>
  );
}

function Pass({ reg }: { reg: Registration }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    passDataUrl(reg).then(setUrl);
  }, [reg]);
  return url ? <img className="pass" src={url} alt={`Sparsh 2027 pass: ${reg.fullName}, ${reg.code}`} /> : <p className="muted">…</p>;
}

export default function App() {
  const initial = loadDraft();
  const [form, setForm] = useState<FormData>(initial.form);
  // 1 details, 2 attendance, 3 members+food, 4 review, 5 done
  const [step, setStep] = useState<number>(initial.step > 4 ? 1 : initial.step);
  const [errors, setErrors] = useState<Errors>({});
  const [submitError, setSubmitError] = useState('');
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState<Registration | null>(null);

  useEffect(() => {
    if (!done) saveDraft(form, step);
  }, [form, step, done]);

  const set = <K extends keyof FormData>(k: K, v: FormData[K]) => setForm((f) => ({ ...f, [k]: v }));
  const chapter = CHAPTERS.find((c) => c.id === form.chapterId);
  const total = form.adults + form.kids;
  const jain = Math.min(form.jain, total);

  function setCounts(adults: number, kids: number) {
    setForm((f) => ({ ...f, adults, kids, jain: Math.min(f.jain, adults + kids) }));
  }

  const [cropFile, setCropFile] = useState<File | null>(null);

  // each new step starts at the top of the page
  const shown = useRef(step);
  useEffect(() => {
    if (shown.current === step) return;
    shown.current = step;
    window.scrollTo(0, 0);
  }, [step]);

  // Tell the guest about a number that is already registered while they are still on the first step.
  const [takenPhone, setTakenPhone] = useState('');
  const [checking, setChecking] = useState(false);
  const phone = normalizePhone(form.phone);
  const phoneTaken = takenPhone !== '' && phone === takenPhone;

  /** False when the number is free, or when the server cannot be asked quickly (submit checks again). */
  async function checkPhone(p: string): Promise<boolean> {
    if (!backend || !/^[6-9]\d{9}$/.test(p) || !navigator.onLine) return false;
    const answer = backend.isRegistered(p).catch(() => false);
    const taken = await Promise.race([answer, new Promise<boolean>((r) => setTimeout(r, 4000, false))]);
    if (taken) setTakenPhone(p);
    return taken;
  }

  useEffect(() => {
    if (step === 1) checkPhone(phone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, step]);

  async function toAttend() {
    const e = validateDetails(form);
    setErrors(e);
    if (e.phone) return;
    setChecking(true);
    const taken = phoneTaken || (await checkPhone(phone));
    setChecking(false);
    if (!taken && Object.keys(e).length === 0) setStep(2);
  }

  async function submit(f: FormData) {
    setSubmitError('');
    if (!navigator.onLine) return setSubmitError(T.needInternet);
    setBusy(true);
    try {
      if (!backend) throw new Error('not configured');
      const reg = await backend.submitRegistration({ ...f, phone: normalizePhone(f.phone), fullName: f.fullName.trim() });
      clearDraft();
      if (reg.attending) await savePass(reg).catch(() => {});
      setDone(reg);
      setStep(5);
    } catch (err) {
      setSubmitError(err instanceof DuplicateError ? T.duplicate : err instanceof RateLimitError ? T.tooMany : T.needInternet);
    } finally {
      setBusy(false);
    }
  }

  function declineAndSubmit() {
    const f = { ...form, attending: false, adults: 0, kids: 0, jain: 0, special: '' };
    setForm(f);
    submit(f);
  }

  function again() {
    clearDraft();
    setForm(emptyForm());
    setDone(null);
    setStep(1);
  }

  const progress = Math.min(step, 4);

  return (
    <>
      <header className="hero">
        <img className="pbn" src="/images/pbn-logo.svg" alt="PBN – Patel Business Network" width={1057} height={244} />
        <img src="/images/logo.png" alt="Sparsh 2027" />
        <p>{T.eventLine}</p>
      </header>
      <main className="wrap">
        {!backend && <p className="alert bad">Backend is not configured (missing Supabase keys).</p>}
        {step === 1 && (
          <>
            <EventCard />
            <FindPass />
          </>
        )}
        {step < 5 && (
          <section className="card">
            <div className="progress" aria-hidden>
              {[1, 2, 3, 4].map((n) => (
                <span key={n} className={n <= progress ? 'on' : ''} />
              ))}
            </div>
            <p className="step-label">{T.step(progress, T.stepNames[progress - 1])}</p>

            {step === 1 && (
              <div>
                <Field label={T.fullName + ' *'} error={errors.fullName}>
                  <input value={form.fullName} maxLength={120} autoComplete="name" onChange={(e) => set('fullName', e.target.value)} />
                </Field>
                <Field label={T.whatsapp + ' *'} error={phoneTaken ? T.duplicate : errors.phone} hint={T.whatsappHint}>
                  <input value={form.phone} inputMode="numeric" autoComplete="tel" maxLength={16} placeholder="9876543210" onChange={(e) => set('phone', e.target.value)} />
                </Field>
                <Field label={T.chapter + ' *'} error={errors.chapterId}>
                  <select value={form.chapterId} onChange={(e) => set('chapterId', e.target.value)}>
                    <option value="">{T.chapterPick}</option>
                    {CHAPTERS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label={T.city}>
                  <input value={chapter?.city ?? ''} readOnly tabIndex={-1} className="readonly" />
                </Field>
                <Field label={T.company + ' *'} error={errors.company}>
                  <input value={form.company} maxLength={120} autoComplete="organization" onChange={(e) => set('company', e.target.value)} />
                </Field>
                <Field label={T.email} error={errors.email}>
                  <input type="email" value={form.email} maxLength={120} autoComplete="email" onChange={(e) => set('email', e.target.value)} />
                </Field>
                <div className="field">
                  <span className="field-label">{T.photo} *</span>
                  <div className="photo-row">
                    <div className="photo-preview">{form.photo ? <img src={form.photo} alt="" /> : 'Photo'}</div>
                    <label className="btn ghost">
                      {form.photo ? T.photoChange : T.photoPick}
                      <input type="file" accept="image/*" hidden onChange={(e) => { setCropFile(e.target.files?.[0] ?? null); e.target.value = ''; }} />
                    </label>
                  </div>
                  {errors.photo && <span className="error">{errors.photo}</span>}
                </div>
                <p className="muted small">{T.privacy}</p>
                {phoneTaken && <p className="error">{T.duplicate}</p>}
                <button type="button" className="btn gold block" disabled={phoneTaken || checking} onClick={toAttend}>
                  {checking ? '…' : T.cont}
                </button>
              </div>
            )}

            {step === 2 && (
              <div>
                <h2>{T.attendTitle}</h2>
                <div className="choices">
                  <button type="button" className="btn gold choice" disabled={busy} onClick={() => { set('attending', true); setStep(3); }}>
                    {T.attendYes}
                    <small>{T.attendYesSub}</small>
                  </button>
                  <button type="button" className="btn maroon choice" disabled={busy} onClick={declineAndSubmit}>
                    {busy ? T.submitting : T.attendNo}
                    <small>{T.attendNoSub}</small>
                  </button>
                </div>
                {submitError && <p className="error">{submitError}</p>}
                <button type="button" className="btn ghost" onClick={() => setStep(1)}>
                  {T.back}
                </button>
              </div>
            )}

            {step === 3 && (
              <div>
                <Stepper label={T.adults} value={form.adults} min={1} max={10} onChange={(n) => setCounts(n, form.kids)} />
                <Stepper label={T.kids} value={form.kids} min={0} max={10} onChange={(n) => setCounts(form.adults, n)} />
                <p className="total">{T.total}: <strong>{total}</strong></p>
                <h3>{T.food}</h3>
                <Stepper label={T.jain} value={jain} min={0} max={total} onChange={(n) => set('jain', n)} />
                <p className="total">{T.regular}: <strong>{total - jain}</strong></p>
                <Field label={T.special}>
                  <textarea value={form.special} maxLength={500} onChange={(e) => set('special', e.target.value)} />
                </Field>
                <div className="row">
                  <button type="button" className="btn ghost" onClick={() => setStep(2)}>{T.back}</button>
                  <button type="button" className="btn gold" onClick={() => { set('jain', jain); setStep(4); }}>{T.review}</button>
                </div>
              </div>
            )}

            {step === 4 && (
              <div>
                <h2>{T.reviewTitle}</h2>
                <div className="review">
                  <div className="review-head"><strong>{T.stepNames[0]}</strong><button type="button" className="link" onClick={() => setStep(1)}>{T.edit}</button></div>
                  {form.photo && <img className="review-photo" src={form.photo} alt="" />}
                  <dl>
                    <dt>{T.fullName}</dt><dd>{form.fullName}</dd>
                    <dt>{T.whatsapp}</dt><dd>+91 {normalizePhone(form.phone)}</dd>
                    <dt>{T.chapter}</dt><dd>{chapter?.name} · {chapter?.city}</dd>
                    <dt>{T.company}</dt><dd>{form.company}</dd>
                    {form.email && (<><dt>Email</dt><dd>{form.email}</dd></>)}
                  </dl>
                </div>
                <div className="review">
                  <div className="review-head"><strong>{T.stepNames[2]}</strong><button type="button" className="link" onClick={() => setStep(3)}>{T.edit}</button></div>
                  <dl>
                    <dt>Adults</dt><dd>{form.adults}</dd>
                    <dt>{T.kids}</dt><dd>{form.kids}</dd>
                    <dt>{T.jain}</dt><dd>{jain}</dd>
                    <dt>{T.regular}</dt><dd>{total - jain}</dd>
                    {form.special && (<><dt>{T.special}</dt><dd>{form.special}</dd></>)}
                  </dl>
                </div>
                {submitError && <p className="error">{submitError}</p>}
                <p className="muted small">{T.privacy}</p>
                <div className="row">
                  <button type="button" className="btn ghost" onClick={() => setStep(3)}>{T.back}</button>
                  <button type="button" className="btn gold" disabled={busy} onClick={() => submit({ ...form, attending: true, jain })}>
                    {busy ? T.submitting : T.submit}
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {step === 5 && done && (
          <section className="card" aria-live="polite">
            <h2>{done.attending ? T.thanksYes : T.thanksNo}</h2>
            {done.attending && (
              <>
                <Pass reg={done} />
                <p className="muted">{T.passHint} {T.changeNote}</p>
                <button type="button" className="btn gold block" onClick={() => downloadPass(done)}>{T.passDownload}</button>
                <a className="btn maroon block as-link" href={passUrl(done.code)}>📲 {T.addHome}</a>
              </>
            )}
            {!done.attending && <p className="muted">{T.changeNote}</p>}
            <button type="button" className="btn ghost block" onClick={again}>{T.newOne}</button>
          </section>
        )}

        <SuggestionBox />
        {cropFile && (
          <PhotoCropper
            file={cropFile}
            onCancel={() => setCropFile(null)}
            onError={() => { setCropFile(null); setErrors((e) => ({ ...e, photo: T.photoRequired })); }}
            onDone={(photo, thumb, hd) => {
              setForm((f) => ({ ...f, photo, thumb, hd }));
              setErrors((e) => ({ ...e, photo: undefined }));
              setCropFile(null);
            }}
          />
        )}
      </main>
    </>
  );
}
