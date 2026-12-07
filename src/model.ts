import type { Registration } from './types';

/** One row of the guest list cached on a gate phone (no big photo). */
export type GateGuest = Pick<
  Registration,
  'id' | 'code' | 'fullName' | 'phone' | 'chapterId' | 'company' | 'thumb' | 'attending' | 'adults' | 'kids' | 'jain' | 'special' | 'createdAt' | 'source' | 'details'
> & { waStatus?: string | null; waError?: string | null; updatedAt?: string | null }; // WhatsApp state and last edit time are set by the server

/** Id and last edit time of a registration: enough to know what a phone has to download again. */
export type GuestStamp = { id: string; updatedAt: string | null };

/** What a super admin can correct. */
export type GuestPatch = Pick<GateGuest, 'fullName' | 'phone' | 'chapterId' | 'company' | 'attending' | 'adults' | 'kids' | 'jain' | 'special'> & Pick<Registration, 'details'> & { email?: string; address?: string };

/** One admit action at a gate. id makes retries idempotent. */
export interface Entry {
  id: string;
  regId: string;
  code: string;
  adultsIn: number;
  kidsIn: number;
  deviceId: string;
  deviceSeq: number;
  scannedAt: string; // device clock
  receivedAt?: string; // server clock (set by the server)
  override: boolean; // admitted more than registered
  gateName?: string; // the phone's gate name at the time of the scan
  byName?: string; // who was signed in
}

/** "Gate 2 · Rahul" for one entry. */
export const whoWhere = (e: Entry) => [e.gateName || e.deviceId.slice(-4), e.byName].filter(Boolean).join(' · ');

export interface DeviceStatus {
  id: string;
  name: string;
  lastSeen: string;
  seq: number; // how many scans the device says it made
  pending: number; // how many it says are not yet uploaded
  userName?: string; // who is signed in on it
}

export interface Suggestion {
  id: string;
  name: string;
  text: string;
  createdAt: string;
}

export interface Session {
  email: string;
  name: string;
  role: 'super' | 'gate';
}

export interface StaffMember {
  userId: string;
  name: string;
  email: string;
  role: 'super' | 'gate';
}
