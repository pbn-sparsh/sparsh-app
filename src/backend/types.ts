import type { DeviceStatus, Entry, GateGuest, Session, StaffMember } from '../model';
import type { FormData, Registration } from '../types';

export interface Backend {
  mode: 'local' | 'supabase';
  /** Guest form. The server creates the pass code. */
  submitRegistration(form: FormData): Promise<Registration>;
  sendSuggestion(name: string, text: string): Promise<void>;

  getSession(): Promise<Session | null>;
  signIn(email: string, password: string): Promise<Session>;
  signOut(): Promise<void>;

  fetchGuestList(): Promise<GateGuest[]>;
  /** Ids of all registrations (tiny), and the rows for some of them: used to update the cached list cheaply. */
  fetchGuestIds(): Promise<string[]>;
  fetchGuestsByIds(ids: string[]): Promise<GateGuest[]>;
  fetchEntries(): Promise<Entry[]>;
  /** Idempotent: entries with a known id are ignored. */
  pushEntries(entries: Entry[]): Promise<void>;
  pushWalkins(regs: Registration[]): Promise<void>;
  heartbeat(device: DeviceStatus): Promise<void>;

  // super admin only
  fetchDevices(): Promise<DeviceStatus[]>;
  /** thumbs=false leaves the pictures out (the dashboard reloads often and does not show them). */
  fetchAllRegistrations(thumbs?: boolean): Promise<GateGuest[]>;
  /** Full-size photo and email of one guest (not part of the cached gate list). */
  fetchGuestDetail(id: string): Promise<{ photo: string; email: string }>;
  /** Asks the server to (re)send WhatsApp messages that are pending or failed. */
  sendPendingWhatsApp(): Promise<{ sent: number; failed: number; skipped: number }>;

  // super admin only: desk volunteers
  listStaff(): Promise<StaffMember[]>;
  addStaff(s: { name: string; email: string; password: string; role: 'super' | 'gate' }): Promise<void>;
  removeStaff(userId: string): Promise<void>;
}

export class RateLimitError extends Error {}
export class DuplicateError extends Error {}
export class NotConfiguredError extends Error {}
