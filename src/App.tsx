import { useEffect, useRef, useState } from 'react';
import { CHAPTERS } from './chapters';
import { T } from './i18n';
import EditResponse, { canEdit } from './EditResponse';
import EventCard from './EventCard';
import FamilyStep from './FamilyStep';
import { childCount, childList, companionLabel, emptyDetails, type Details } from './family';
import FindPass from './FindPass';
import { dropPass, passUrl, savePass } from './myPass';
import { isInstalled, promptInstall } from './install';
import AreaPicker from './AreaPicker';
import { keepArea } from './areas';
import PhotoCropper from './PhotoCropper';
import { passBlob, savePassBlob } from './pass';
import { backend, DuplicateError, DuplicatePersonError, EditClosedError, RateLimitError } from './backend';
import { clearDraft, loadDraft, saveDraft } from './storage';
import type { FormData, Registration } from './types';
import { emptyForm } from './types';
import { phoneDigits } from './phone';

type Errors = Partial<Record<string, string>>;

function normalizePhone(input: string): string {
  let d = input.replace(/\D/g, '');
  if (d.length === 12 && d.startsWith('91')) d = d.slice(2);
  if (d.length === 11 && d.startsWith('0')) d = d.slice(1);
  return d;
}

const PHONE = /^[6-9]\d{9}$/;

/** First page: kept to four fields so it is quick. */
function validateStart(f: FormData): Errors {
  const e: Errors = {};
  if (!f.details?.first.trim()) e.first = T.required;
  if (!f.details?.last.trim()) e.last = T.required;
  if (!f.chapterId) e.chapterId = T.required;
  if (!f.photo) e.photo = T.photoRequired;
  return e;
}

/** Contact page. Someone who cannot come only gives the number. */
function validateContact(f: FormData): Errors {
  const e: Errors = {};
  if (!PHONE.test(normalizePhone(f.phone))) e.phone = T.phoneInvalid;
  if (f.attending === false) return e;
  if (!f.address?.trim()) e.address = T.required;
  if (!f.area?.trim()) e.area = T.required;
  return e;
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

function Pass({ reg, onReady }: { reg: Registration; onReady: (b: Blob) => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    passBlob(reg).then((b) => {
      onReady(b);
      setUrl(URL.createObjectURL(b));
    });
  }, [reg, onReady]);
  return url ? <img className="pass" src={url} alt={`Sparsh 2027 pass: ${reg.fullName}, ${reg.code}`} /> : <p className="muted">…</p>;
}

// Android: opens the phone's own install box right here. iPhone and others have none, so the pass page shows the steps.
async function addHome(code: string) {
  if (!(await promptInstall())) location.assign(passUrl(code, true));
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
  const [fileBlob, setFileBlob] = useState<Blob | null>(null);

  useEffect(() => {
    if (!done) saveDraft(form, step);
  }, [form, step, done]);

  const set = <K extends keyof FormData>(k: K, v: FormData[K]) => setForm((f) => ({ ...f, [k]: v }));
  const chapter = CHAPTERS.find((c) => c.id === form.chapterId);
  const details = form.details ?? emptyDetails();
  const kids = childCount(details.children);
  const adults = 1 + (details.companion ? 1 : 0);
  /** The pass, the gate and the admin all use fullName, so it follows first and last name. */
  const setDetails = (d: Details) => setForm((f) => ({ ...f, details: d, fullName: `${d.first.trim()} ${d.last.trim()}`.trim() }));
  const declined = form.attending === false;
  const editing = !!form.editCode;
  const [lookup, setLookup] = useState(false);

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
    if (step === 2 && !editing) checkPhone(phone);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [phone, step]);

  // The same name in the same chapter is already registered with another number. The message
  // belongs to the details it was found for, so it goes away as soon as they are changed.
  const [sameFound, setSameFound] = useState({ key: '', last4: '' });
  const personKey = `${form.fullName.trim().toLowerCase()}|${form.chapterId}`;
  const samePerson = !editing && sameFound.key === personKey ? sameFound.last4 : '';

  async function answer(attending: boolean) {
    const e = validateStart(form);
    setErrors(e);
    setSubmitError('');
    if (Object.keys(e).length) return;
    if (!editing && backend && navigator.onLine) {
      setChecking(true);
      // no answer within 4 s: carry on, the server checks again on submit
      const found = await Promise.race([
        backend.personRegistered(form.fullName.trim(), form.chapterId).catch(() => null),
        new Promise<null>((r) => setTimeout(r, 4000, null)),
      ]);
      setChecking(false);
      if (found) return setSameFound({ key: personKey, last4: found });
    }
    set('attending', attending);
    setStep(2);
  }

  async function fromContact() {
    const e = validateContact(form);
    setErrors(e);
    if (e.phone) return;
    setChecking(true);
    const taken = !editing && (phoneTaken || (await checkPhone(phone)));
    setChecking(false);
    if (taken || Object.keys(e).length) return;
    if (declined) submit({ ...form, adults: 0, kids: 0, jain: 0, special: '', details: { ...details, companion: '', children: emptyDetails().children } });
    else setStep(3);
  }

  function toReview() {
    if (!details.food) return setErrors({ food: T.foodRequired });
    setErrors({});
    setStep(4);
  }

  /** Counts as the gate and the dashboard use them; the server works them out again. */
  const complete = (): FormData => ({ ...form, attending: true, adults, kids, jain: details.food === 'nog' ? adults + kids : 0 });

  async function submit(f: FormData) {
    setSubmitError('');
    if (!navigator.onLine) return setSubmitError(T.needInternet);
    setBusy(true);
    try {
      if (!backend) throw new Error('not configured');
      const data = { ...f, phone: normalizePhone(f.phone), fullName: f.fullName.trim() };
      const reg = await (data.editCode ? backend.updateResponse(data) : backend.submitRegistration(data));
      clearDraft();
      await (reg.attending ? savePass(reg) : dropPass(reg.code)).catch(() => {});
      setDone(reg);
      setStep(5);
    } catch (err) {
      setSubmitError(err instanceof DuplicatePersonError ? T.samePerson(err.last4) : err instanceof EditClosedError ? T.editClosed : err instanceof DuplicateError ? T.duplicate : err instanceof RateLimitError ? T.tooMany : T.needInternet);
    } finally {
      setBusy(false);
    }
  }

  function again() {
    clearDraft();
    setForm(emptyForm());
    setDone(null);
    setStep(1);
  }


  return (
    <>
      <header className="hero">
        <img className="pbn" src="/images/pbn-logo.svg" alt="PBN – Patel Business Network" width={1057} height={244} />
        <img src="/images/logo.png" alt="Sparsh 2027" />
      </header>
      <main className="wrap">
        {!backend && <p className="alert bad">Backend is not configured (missing Supabase keys).</p>}
        {step === 1 && !editing && !lookup && (
          <>
            <EventCard />
            <FindPass />
          </>
        )}
        {step === 1 && lookup && (
          <EditResponse
            onBack={() => setLookup(false)}
            onFound={(found) => { setForm(found); setErrors({}); setSubmitError(''); setLookup(false); window.scrollTo(0, 0); }}
          />
        )}
        {step < 5 && !lookup && (
          <section className="card">
            {editing && (
              <p className="alert warn">
                {T.editing} <button type="button" className="link" onClick={again}>{T.editCancel}</button>
              </p>
            )}
            {step > 1 && !declined && (
              <>
                <div className="progress" aria-hidden>
                  {[2, 3, 4].map((n) => (
                    <span key={n} className={n <= step ? 'on' : ''} />
                  ))}
                </div>
                <p className="step-label">{T.step(step - 1, T.stepNames[step - 2])}</p>
              </>
            )}
            {step > 1 && <p className="who">{form.fullName} · {chapter?.name}</p>}

            {step === 1 && (
              <div>
                <h2>{T.attendTitle}</h2>
                <div className="two-col">
                  <Field label={T.firstName + ' *'} error={errors.first}>
                    <input value={details.first} maxLength={60} autoComplete="given-name" onChange={(e) => setDetails({ ...details, first: e.target.value })} />
                  </Field>
                  <Field label={T.lastName + ' *'} error={errors.last}>
                    <input value={details.last} maxLength={60} autoComplete="family-name" onChange={(e) => setDetails({ ...details, last: e.target.value })} />
                  </Field>
                </div>
                <Field label={T.chapter + ' *'} error={errors.chapterId}>
                  <select
                    value={form.chapterId}
                    onChange={(e) => {
                      set('chapterId', e.target.value);
                      set('area', keepArea(form.area ?? '', CHAPTERS.find((c) => c.id === e.target.value)?.city));
                    }}
                  >
                    <option value="">{T.chapterPick}</option>
                    {CHAPTERS.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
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
                {Object.values(errors).some(Boolean) && <p className="error">{T.checkAbove}</p>}
                {samePerson && <p className="alert bad" role="alert">{T.samePerson(samePerson)}</p>}
                <div className="choices">
                  <button type="button" className="btn gold choice" disabled={checking || !!samePerson} onClick={() => answer(true)}>
                    {T.attendYes}
                    <small>{T.attendYesSub}</small>
                  </button>
                  <button type="button" className="btn ghost choice" disabled={checking || !!samePerson} onClick={() => answer(false)}>
                    {T.attendNo}
                  </button>
                </div>
                {!editing && canEdit() && (
                  <button type="button" className="link center" onClick={() => { setLookup(true); window.scrollTo(0, 0); }}>{T.editResponse}</button>
                )}
              </div>
            )}

            {step === 2 && (
              <div>
                {declined && <h2>{T.declineTitle}</h2>}
                <Field label={T.whatsapp + ' *'} error={phoneTaken && !editing ? T.duplicate : errors.phone} hint={editing ? T.phoneLocked : T.whatsappHint}>
                  <input value={form.phone} readOnly={editing} inputMode="numeric" autoComplete="tel" maxLength={16} placeholder="9876543210" onChange={(e) => set('phone', phoneDigits(e.target.value))} />
                </Field>
                {!declined && (
                  <>
                    <Field label={T.address + ' *'} error={errors.address}>
                      <textarea value={form.address ?? ''} maxLength={300} autoComplete="street-address" rows={3} onChange={(e) => set('address', e.target.value)} />
                    </Field>
                    <AreaPicker label={T.area + ' *'} city={chapter?.city} value={form.area ?? ''} error={errors.area} onChange={(v) => set('area', v)} />
                    <Field label={T.company}>
                      <input value={form.company} maxLength={120} autoComplete="organization" onChange={(e) => set('company', e.target.value)} />
                    </Field>
                  </>
                )}
                {submitError && <p className="error">{submitError}</p>}
                <div className="row">
                  <button type="button" className="btn ghost" onClick={() => setStep(1)}>{T.back}</button>
                  <button type="button" className="btn gold" disabled={(phoneTaken && !editing) || checking || busy} onClick={fromContact}>
                    {busy ? T.submitting : checking ? '…' : declined ? T.submit : T.cont}
                  </button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div>
                <FamilyStep details={details} onChange={setDetails} foodError={details.food ? undefined : errors.food} />
                <Field label={T.special}>
                  <textarea value={form.special} maxLength={500} onChange={(e) => set('special', e.target.value)} />
                </Field>
                <div className="row">
                  <button type="button" className="btn ghost" onClick={() => setStep(2)}>{T.back}</button>
                  <button type="button" className="btn gold" onClick={toReview}>{T.review}</button>
                </div>
              </div>
            )}

            {step === 4 && (
              <div>
                <h2>{T.reviewTitle}</h2>
                <div className="review">
                  <div className="review-head"><strong>{T.reviewYou}</strong><button type="button" className="link" onClick={() => setStep(1)}>{T.edit}</button></div>
                  {form.photo && <img className="review-photo" src={form.photo} alt="" />}
                  <dl>
                    <dt>{T.fullName}</dt><dd>{form.fullName}</dd>
                    <dt>{T.chapter}</dt><dd>{chapter?.name} · {chapter?.city}</dd>
                  </dl>
                </div>
                <div className="review">
                  <div className="review-head"><strong>{T.stepNames[0]}</strong><button type="button" className="link" onClick={() => setStep(2)}>{T.edit}</button></div>
                  <dl>
                    <dt>{T.whatsapp}</dt><dd>+91 {phone}</dd>
                    <dt>{T.address}</dt><dd>{form.address}</dd>
                    <dt>Area</dt><dd>{form.area}</dd>
                    {form.company && (<><dt>{T.company}</dt><dd>{form.company}</dd></>)}
                  </dl>
                </div>
                <div className="review">
                  <div className="review-head"><strong>{T.stepNames[1]}</strong><button type="button" className="link" onClick={() => setStep(3)}>{T.edit}</button></div>
                  <dl>
                    <dt>{T.food}</dt><dd>{details.food === 'nog' ? T.noOnion : T.regular}</dd>
                    <dt>{T.companionShort}</dt><dd>{companionLabel(details.companion) || '—'}</dd>
                    <dt>{T.children}</dt><dd>{kids ? childList(details.children).map((c) => <div key={c}>{c}</div>) : '—'}</dd>
                    <dt>{T.total}</dt><dd><strong>{adults + kids}</strong></dd>
                    {form.special && (<><dt>{T.special}</dt><dd>{form.special}</dd></>)}
                  </dl>
                </div>
                {submitError && <p className="error">{submitError}</p>}
                <div className="row">
                  <button type="button" className="btn ghost" onClick={() => setStep(3)}>{T.back}</button>
                  <button type="button" className="btn gold" disabled={busy} onClick={() => submit(complete())}>
                    {busy ? T.submitting : T.submit}
                  </button>
                </div>
              </div>
            )}
          </section>
        )}

        {step === 5 && done && (
          <section className="card" aria-live="polite">
            <h2>{done.editCode ? T.updated : done.attending ? T.thanksYes : T.thanksNo}</h2>
            {done.attending && (
              <>
                <Pass reg={done} onReady={setFileBlob} />
                <p className="muted">{T.passHint} {T.changeNote}</p>
                <button type="button" className="btn gold block" onClick={() => fileBlob && savePassBlob(done.code, fileBlob)} disabled={!fileBlob}>{T.passDownload}</button>
                {!isInstalled() && <button type="button" className="btn maroon block" onClick={() => addHome(done.code)}>{T.addHome}</button>}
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
