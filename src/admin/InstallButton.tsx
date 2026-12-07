import { useState } from 'react';
import { isInstalled, isIos, promptInstall } from '../install';

export default function InstallButton() {
  const [help, setHelp] = useState(false);
  if (isInstalled()) return null;
  async function go() {
    // iPhone has no install dialog a page can open, so it gets the two steps instead
    if (!(await promptInstall())) setHelp(true);
  }
  return (
    <div className="install">
      <button type="button" className="btn gold block" onClick={go}>📲 Install app on this phone</button>
      {help &&
        (isIos() ? (
          <p className="alert warn">iPhone: open this page in <b>Safari</b>, tap the <b>Share</b> button (square with arrow), then <b>Add to Home Screen</b>.</p>
        ) : (
          <p className="alert warn">The browser did not offer installing (it may already be installed — check the home screen). Otherwise open this page in <b>Chrome</b>, tap ⋮, then <b>Install app</b>.</p>
        ))}
    </div>
  );
}
