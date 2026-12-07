// Safety net for a gate phone that cannot upload: save what it holds to a file,
// move the file to any phone with internet, and a super admin imports it there.
import { backend } from './backend';
import type { Entry } from './model';
import type { Registration } from './types';

const KIND = 'sparsh2027-backup';

export function saveBackup(data: { deviceName: string; walkins: Registration[]; outbox: Entry[] }) {
  const name = data.deviceName.replace(/[^\w-]+/g, '-') || 'gate';
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify({ kind: KIND, ...data })], { type: 'application/json' }));
  a.download = `sparsh-backup-${name}-${new Date().toISOString().slice(0, 16).replace(':', '')}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
}

/** Safe to run twice, or after the phone has uploaded by itself: known records are ignored. */
export async function importBackup(file: File): Promise<{ walkins: number; scans: number }> {
  const data = JSON.parse(await file.text());
  if (data?.kind !== KIND || !Array.isArray(data.walkins) || !Array.isArray(data.outbox)) throw new Error('Not a Sparsh backup file.');
  const walkins = data.walkins as Registration[];
  const scans = data.outbox as Entry[];
  for (let i = 0; i < walkins.length; i += 20) await backend!.pushWalkins(walkins.slice(i, i + 20));
  for (let i = 0; i < scans.length; i += 50) await backend!.pushEntries(scans.slice(i, i + 50));
  return { walkins: walkins.length, scans: scans.length };
}
