// "Install app" support. Imported at startup because the browser's install event can fire
// before the desk screen has loaded.
interface InstallEvent extends Event {
  prompt(): Promise<void>;
}

let deferred: InstallEvent | null = null;

export function watchInstall() {
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); // we show our own button
    deferred = e as InstallEvent;
  });
  window.addEventListener('appinstalled', () => (deferred = null));
}

/** True when running as the installed app. */
export const isInstalled = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

export const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

/** Opens the browser's install dialog; false when the browser did not offer one. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const e = deferred;
  deferred = null; // the browser allows each offer to be used once
  await e.prompt();
  return true;
}
