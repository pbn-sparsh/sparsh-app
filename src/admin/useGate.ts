import { useCallback, useEffect, useRef, useState } from 'react';
import * as gate from '../gate';
import type { GateState } from '../gate';

export function useGate(userName: string) {
  const [state, setState] = useState<GateState | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [syncing, setSyncing] = useState(false);
  const [lastFailAt, setLastFailAt] = useState<number | null>(null);
  const [error, setError] = useState('');
  const ref = useRef<GateState | null>(null);
  const busy = useRef(false);

  const put = useCallback((s: GateState) => {
    ref.current = s;
    setState(s);
  }, []);

  useEffect(() => {
    gate.loadState().then(put);
  }, [put]);

  const get = useCallback(() => ref.current!, []);
  const commit = useCallback<gate.Commit>(
    (change) => {
      const patch = change(ref.current!);
      put({ ...ref.current!, ...patch });
      return gate.save(patch);
    },
    [put]
  );

  const sync = useCallback(async () => {
    if (busy.current || !ref.current) return;
    busy.current = true;
    setSyncing(true);
    const ok = await gate.syncNow(commit, get, userName);
    setLastFailAt(ok ? null : Date.now());
    busy.current = false;
    setSyncing(false);
  }, [commit, get, userName]);

  // one list download at a time; callers that arrive meanwhile wait for the same one
  const listJob = useRef<Promise<boolean> | null>(null);
  const loadList = useCallback(
    (full: boolean) => {
      listJob.current ??= (full ? gate.downloadList : gate.updateList)(commit, get)
        .then(() => true, () => false)
        .finally(() => (listJob.current = null));
      return listJob.current;
    },
    [commit, get]
  );
  /** Fetches guests registered since the last download. False when it could not reach the server. */
  const updateList = useCallback(async () => !!ref.current && navigator.onLine && loadList(false), [loadList]);

  // auto-sync: when the network returns, every 20 s, and on startup
  useEffect(() => {
    const up = () => {
      setOnline(true);
      sync();
      updateList();
    };
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    const t = setInterval(() => navigator.onLine && sync(), 20000);
    if (navigator.onLine) setTimeout(sync, 800);
    return () => {
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
      clearInterval(t);
    };
  }, [sync, updateList]);

  // guest list: downloaded by itself when the desk opens, then updated every 5 minutes
  const loaded = !!state;
  useEffect(() => {
    if (!loaded) return;
    updateList();
    const t = setInterval(updateList, 5 * 60 * 1000);
    return () => clearInterval(t);
  }, [loaded, updateList]);

  const refreshList = useCallback(async () => {
    if (!ref.current) return;
    setError('');
    if (!(await loadList(true))) setError('Could not download the guest list. Try again on a better connection.');
    sync();
  }, [loadList, sync]);

  const admit = useCallback(
    async (g: Parameters<typeof gate.admit>[1], a: number, k: number) => {
      if (!ref.current) return;
      await gate.admit(commit, g, a, k, userName);
      if (navigator.onLine) sync();
    },
    [commit, sync, userName]
  );

  const addWalkin = useCallback(
    async (w: gate.WalkinInput) => {
      if (!ref.current) throw new Error('not ready');
      const guest = await gate.addWalkin(commit, get, w);
      await gate.admit(commit, guest, w.adults, w.kids, userName);
      if (navigator.onLine) sync();
      return guest;
    },
    [commit, get, sync, userName]
  );

  const rename = useCallback(
    async (name: string) => {
      await gate.setDeviceName(name);
      if (ref.current) put({ ...ref.current, deviceName: name });
    },
    [put]
  );

  const pending = state ? gate.pendingCount(state) : 0;
  const stale = pending > 0 && lastFailAt !== null && Date.now() - lastFailAt > 0 && !online;
  return { state, online, syncing, pending, stale, error, sync, refreshList, updateList, admit, addWalkin, rename };
}

export type Gate = ReturnType<typeof useGate>;
