import { useEffect, useState } from 'react';
import { backend } from './backend';
import { T } from './i18n';
import InstallButton from './admin/InstallButton';
import { dropPass, loadPass, passUrl, savePass } from './myPass';
import { passDataUrl, savePassBlob } from './pass';
import type { PassData } from './types';

/** /pass#CODE: the entry QR. Opens from this phone's storage, so it works at the gate without internet. */
export default function PassPage() {
  const [pass, setPass] = useState<PassData | null>(null);
  const [image, setImage] = useState('');
  const [file, setFile] = useState<Blob | null>(null);
  // came here by tapping "Add Pass to Home Screen" (read now: the address is tidied once the pass shows)
  const [asked] = useState(() => new URLSearchParams(location.search).has('add'));
  const [state, setState] = useState<'loading' | 'ok' | 'none' | 'offline'>('loading');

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
        const fresh = await backend.passByCode(code);
        if (!fresh) {
          await dropPass(code);
          if (live) setState('none');
        } else {
          await savePass(fresh);
          if (JSON.stringify(fresh) !== JSON.stringify(saved)) await show(fresh);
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
              <img className="pass" src={image} alt={`Sparsh 2027 pass: ${pass.fullName}, ${pass.code}`} />
              <p className="muted small">{T.passHint} {T.passOffline}</p>
              <button type="button" className="btn gold block" onClick={() => file && savePassBlob(pass.code, file)} disabled={!file}>{T.passDownload}</button>
              <InstallButton label={T.addHome} hint={T.passAfterAdd} storageKey="sparsh2027.hideInstallPass" asked={asked} />
            </>
          )}
          <a className="link center" href="/">{T.backHome}</a>
        </section>
      </main>
    </>
  );
}
