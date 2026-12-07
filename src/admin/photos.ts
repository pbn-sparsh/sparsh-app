// Downloading member photos: one JPEG, or many inside ZIP files.
import { backend } from '../backend';
import { CHAPTERS } from '../chapters';
import type { GateGuest } from '../model';
import { makeZip } from '../zip';

const PER_ZIP = 200; // keeps each file small enough for a phone to build

const fileName = (g: GateGuest) =>
  [g.fullName, CHAPTERS.find((c) => c.id === g.chapterId)?.name ?? g.chapterId, g.code]
    .join('_')
    .replace(/[\\/:*?"<>|\u0000-\u001f]+/g, '')
    .replace(/\s+/g, ' ') + '.jpg';

function save(blob: Blob, name: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  a.click();
  // the browser needs the link for a moment after the click
  setTimeout(() => URL.revokeObjectURL(a.href), 30000);
}

export async function downloadPhoto(g: GateGuest): Promise<string> {
  const p = await backend!.fetchPhoto(g.id);
  if (!p) return 'No photo saved for this guest.';
  save(p.blob, fileName(g));
  return p.hq ? 'High-quality photo downloaded.' : 'Downloaded. Only the 800px copy exists for this guest.';
}

export async function downloadPhotos(guests: GateGuest[], progress: (text: string) => void): Promise<string> {
  const parts = Math.ceil(guests.length / PER_ZIP);
  const day = new Date().toISOString().slice(0, 10);
  let done = 0;
  let low = 0;
  const missing: string[] = [];
  for (let part = 0; part < parts; part++) {
    const files: { name: string; blob: Blob }[] = [];
    const list = guests.slice(part * PER_ZIP, (part + 1) * PER_ZIP);
    // four at a time: quick, without flooding a weak connection
    for (let i = 0; i < list.length; i += 4) {
      await Promise.all(
        list.slice(i, i + 4).map(async (g) => {
          const p = await backend!.fetchPhoto(g.id).catch(() => null);
          if (!p) missing.push(g.fullName);
          else {
            files.push({ name: fileName(g), blob: p.blob });
            if (!p.hq) low++;
          }
          progress(`Getting photos ${++done} of ${guests.length}…`);
        }),
      );
    }
    if (files.length) save(await makeZip(files), `sparsh-photos-${day}${parts > 1 ? `-part${part + 1}of${parts}` : ''}.zip`);
  }
  return [
    `Downloaded ${guests.length - missing.length} photo(s)${parts > 1 ? ` in ${parts} ZIP files` : ''}.`,
    low ? `${low} of them only exist at 800px.` : '',
    missing.length ? `Not downloaded (no photo or network): ${missing.slice(0, 5).join(', ')}${missing.length > 5 ? '…' : ''}.` : '',
  ].filter(Boolean).join(' ');
}
