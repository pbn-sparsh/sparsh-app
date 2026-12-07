import { useState } from 'react';
import { isInstalled, isIos, promptInstall } from '../install';


interface Props {
  label?: string;
  /** What to do after adding, on iPhone. */
  hint?: string;
  storageKey?: string;
}

export default function InstallButton({ label, hint = 'Then open Sparsh from the Home Screen icon, sign in once and check the guest list.', storageKey = 'sparsh2027.hideInstall' }: Props) {
  // Safari cannot tell a page that it was added to the Home Screen, so the person can put the button away.
  const [help, setHelp] = useState(false);
  const [hidden, setHidden] = useState(() => localStorage.getItem(storageKey) === '1');
  if (hidden || isInstalled()) return null;
  async function go() {
    // iPhone has no install dialog a page can open, so it gets the two steps instead
    if (!(await promptInstall())) setHelp(true);
  }
  const ios = isIos();
  return (
    <div className="install">
      <button type="button" className="btn gold block" onClick={go}>📲 {label ?? (ios ? 'Add to Home Screen' : 'Install app on this phone')}</button>
      {help &&
        (ios ? (
          // Apple does not let a web page add itself, so show the taps
          <div className="alert warn">
            iPhone needs 3 taps (open this page in <b>Safari</b>):
            <ol>
              <li>Tap <b>Share</b> <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1" /></svg> (if hidden, tap <b>•••</b> first)</li>
              <li>Tap <b>Add to Home Screen</b></li>
              <li>Tap <b>Add</b></li>
            </ol>
            {hint}
          </div>
        ) : (
          <p className="alert warn">The browser did not offer installing (it may already be installed — check the home screen). Otherwise open this page in <b>Chrome</b>, tap ⋮, then <b>Install app</b>.</p>
        ))}
      {help && (
        <button type="button" className="link" onClick={() => { localStorage.setItem(storageKey, '1'); setHidden(true); }}>
          Already added? Hide this button
        </button>
      )}
    </div>
  );
}
