import { useCallback, useEffect, useRef, useState } from 'react';
import * as gate from '../gate';
import type { GateState } from '../gate';

export function useGate() {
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

  const sync = useCallback(async () => {
    if (busy.current || !ref.current) return;
    busy.current = true;
    setSyncing(true);
    const { state: next, ok } = await gate.syncNow(ref.current);
    put(next);
    setLastFailAt(ok ? null : Date.now());
    busy.current = false;
    setSyncing(false);
  }, [put]);

  // auto-sync: when the network returns, every 20 s, and on startup
  useEffect(() => {
    const up = () => {
      setOnline(true);
      sync();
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
  }, [sync]);

  const refreshList = useCallback(async () => {
    if (!ref.current) return;
    setError('');
    try {
      put(await gate.refreshList(ref.current));
    } catch {
      setError('Could not download the guest list. Try again on a better connection.');
    }
  }, [put]);

  const admit = useCallback(
    async (g: Parameters<typeof gate.admit>[1], a: number, k: number) => {
      if (!ref.current) return;
      put(await gate.admit(ref.current, g, a, k));
      if (navigator.onLine) sync();
    },
    [put, sync]
  );

  const addWalkin = useCallback(
    async (w: gate.WalkinInput) => {
      if (!ref.current) throw new Error('not ready');
      const { state: s2, guest } = await gate.addWalkin(ref.current, w);
      put(s2);
      put(await gate.admit(s2, guest, w.adults, w.kids));
      if (navigator.onLine) sync();
      return guest;
    },
    [put, sync]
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
  return { state, online, syncing, pending, stale, error, sync, refreshList, admit, addWalkin, rename };
}

export type Gate = ReturnType<typeof useGate>;
