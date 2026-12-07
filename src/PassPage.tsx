import { useEffect, useRef, useState } from 'react';
import { backend } from './backend';
import { T } from './i18n';
import InstallButton from './admin/InstallButton';
import { dropPass, loadPass, passUrl, savePass } from './myPass';
import { passDataUrl, savePassBlob } from './pass';
import type { PassData } from './types';
import { confetti } from './motion';

/** /pass#CODE: the entry QR. Opens from this phone's storage, so it works at the gate without internet. */
export default function PassPage() {
  const [pass, setPass] = useState<PassData | null>(null);
  const [image, setImage] = useState('');
  const [file, setFile] = useState<Blob | null>(null);
  // just registered or just edited (read now: the address is tidied once the pass shows)
  const [fresh] = useState(() => new URLSearchParams(location.search).get('new'));
  const [state, setState] = useState<'loading' | 'ok' | 'none' | 'offline'>('loading');
  // a celebration once, right after registering
  const cheered = useRef(false);
  useEffect(() => {
    if (state !== 'ok' || !fresh || cheered.current) return;
    cheered.current = true;
    const t = setTimeout(confetti, 450);
    return () => clearTimeout(t);
  }, [state, fresh]);

  useEffect(() => {
    let live = true;
    const show = async (p: PassData) => {
      const url = await passDataUrl(p);
      if (!live) return;
      setPass(p);
      setImage(url);
      setFile(await (await fetch(url)).blob());
      setState('ok');
      // the address carries the code, so a Home Screen icon opens this very pass
      history.replaceState(null, '', passUrl(p.code));
    };
    (async () => {
      const asked = location.hash.slice(1);
      const saved = await loadPass(asked).catch(() => null);
      if (saved) await show(saved);
      const code = asked || saved?.code || '';
      if (!code) return setState('none');
      if (!backend || !navigator.onLine) return saved ? undefined : setState('offline');
      // refresh quietly: the team may have corrected the counts, or removed the registration
      try {
        const latest = await backend.passByCode(code);
        if (!latest) {
          await dropPass(code);
          if (live) setState('none');
        } else {
          await savePass(latest);
          if (JSON.stringify(latest) !== JSON.stringify(saved)) await show(latest);
        }
      } catch {
        if (!saved && live) setState('offline');
      }
    })();
    return () => {
      live = false;
    };
  }, []);

  return (
    <>
      <header className="hero small-hero">
        <img src="/images/logo.png" alt="Sparsh 2027" />
      </header>
      <main className="wrap">
        <section className="card" aria-live="polite">
          {state === 'loading' && <p className="muted">…</p>}
          {state === 'offline' && <p className="alert warn">{T.passNeedsNet}</p>}
          {state === 'none' && <p className="alert warn">{T.passMissing}</p>}
          {state === 'ok' && pass && (
            <>
              {fresh && (
                <h2 className="words">
                  {(fresh === 'updated' ? T.updated : T.thanksYes).split(' ').map((w, i) => (
                    <span key={i} style={{ animationDelay: `${i * 70}ms` }}>{w} </span>
                  ))}
                </h2>
              )}
              <div className="pass-wrap">
                <img className="pass" src={image} alt={`Sparsh 2027 pass: ${pass.fullName}, ${pass.code}`} />
              </div>
              <p className="muted small">{T.passHint} {T.passOffline}{fresh && ` ${T.changeNote}`}</p>
              <button type="button" className="btn gold block" onClick={() => file && savePassBlob(pass.code, file)} disabled={!file}>{T.passDownload}</button>
              <InstallButton label={T.addHome} hint={T.passAfterAdd} storageKey="sparsh2027.hideInstallPass" />
            </>
          )}
          <a className="link center" href="/">{T.backHome}</a>
        </section>
      </main>
    </>
  );
}
