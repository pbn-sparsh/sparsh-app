// Passes kept on this phone, so the QR opens at the gate without internet.
import { kvGet, kvSet } from './kv';
import type { PassData } from './types';

type Saved = Record<string, PassData>;

export async function savePass(p: PassData) {
  const all = await kvGet<Saved>('my.passes', {});
  // keep only what the pass shows
  const slim: PassData = { code: p.code, fullName: p.fullName, chapterId: p.chapterId, adults: p.adults, kids: p.kids, photo: p.photo };
  await kvSet('my.passes', { ...all, [p.code]: slim });
  await kvSet('my.last', p.code);
}

/** The pass with this code, or the one saved last when no code is given. */
export async function loadPass(code = ''): Promise<PassData | null> {
  const all = await kvGet<Saved>('my.passes', {});
  return all[code || (await kvGet<string>('my.last', ''))] ?? null;
}

export async function dropPass(code: string) {
  const all = await kvGet<Saved>('my.passes', {});
  delete all[code];
  await kvSet('my.passes', all);
}

/** `add`: the person asked to put it on the Home Screen. */
export const passUrl = (code: string, add = false) => `/pass${add ? '?add' : ''}#${code}`;
