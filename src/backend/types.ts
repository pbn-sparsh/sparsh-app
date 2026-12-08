import type { DeviceStatus, Entry, GateGuest, Session, StaffMember, GuestPatch, GuestStamp, Suggestion } from '../model';
import type { FormData, PassData, Registration } from '../types';

export interface Backend {
  mode: 'local' | 'supabase';
  /** Guest form. The server creates the pass code. */
  submitRegistration(form: FormData): Promise<Registration>;
  sendSuggestion(name: string, text: string): Promise<void>;
  /** Whether this 10 digit number already has an online registration. */
  isRegistered(phone: string): Promise<boolean>;
  /** Last 4 digits of the number already registered with this name and chapter, or null. */
  personRegistered(fullName: string, chapterId: string): Promise<string | null>;
  /** Sends a 6 digit code on WhatsApp to a registered number (number and chapter must match). */
  sendEditOtp(phone: string, chapterId: string): Promise<OtpSendResult>;
  /** Checks the code; a token on success. */
  verifyEditOtp(phone: string, code: string): Promise<{ token: string } | { error: 'wrong' | 'expired' | 'locked' }>;
  /** A member's own earlier response (number, chapter and OTP token), ready to edit; null when nothing matches. */
  findResponse(phone: string, chapterId: string, token: string): Promise<FormData | null>;
  /** Saves an edited response (form.editCode). The server refuses after the last edit date. */
  updateResponse(form: FormData): Promise<Registration>;

  /** Totals shown on the form: people attending (adults + kids) and registrations. */
  eventStats(): Promise<{ people: number; families: number }>;
  /** A registered guest's own pass: by number and chapter, or by the secret pass code. */
  findPass(phone: string, chapterId: string): Promise<PassData | null>;
  passByCode(code: string): Promise<PassData | null>;

  getSession(): Promise<Session | null>;
  signIn(email: string, password: string): Promise<Session>;
  signOut(): Promise<void>;

  fetchGuestList(): Promise<GateGuest[]>;
  /** Id and edit time of all registrations (tiny), and the rows for some of them: used to update the cached list cheaply. */
  fetchGuestIds(): Promise<GuestStamp[]>;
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
  /** Full-size photo, home address and area of one guest (not part of the cached gate list). */
  fetchGuestDetail(id: string): Promise<{ photo: string; address: string; area: string }>;
  /** Address and area of every guest, by id: used for the CSV. */
  fetchContacts(): Promise<Record<string, { address: string; area: string }>>;
  /** Asks the server to (re)send WhatsApp messages that are pending or failed. */
  sendPendingWhatsApp(): Promise<{ sent: number; failed: number; skipped: number }>;

  // super admin only: corrections
  updateRegistration(id: string, patch: GuestPatch): Promise<void>;
  deleteRegistration(id: string): Promise<void>;
  /** Sends this guest's WhatsApp message again, even if it was already sent. */
  resendWhatsApp(id: string): Promise<'sent' | 'failed' | 'skipped'>;
  fetchSuggestions(): Promise<Suggestion[]>;
  /** The best photo stored for a guest; hq=false when only the 800px copy exists. */
  fetchPhoto(id: string): Promise<{ blob: Blob; hq: boolean } | null>;

  // super admin only: desk volunteers
  listStaff(): Promise<StaffMember[]>;
  addStaff(s: { name: string; email: string; password: string; role: 'super' | 'gate' }): Promise<void>;
  removeStaff(userId: string): Promise<void>;
}

export type OtpSendResult = 'sent' | 'not_found' | 'rate_limited' | 'locked' | 'closed' | 'send_failed';

export class RateLimitError extends Error {}
/** The OTP token is missing or older than 60 minutes. */
export class OtpRequiredError extends Error {}
export class DuplicateError extends Error {}
/** Same name and chapter already registered; `last4` is the end of that number. */
export class DuplicatePersonError extends Error {
  last4: string;
  constructor(last4: string) {
    super('duplicate_person');
    this.last4 = last4;
  }
}
export class EditClosedError extends Error {}
export class NotConfiguredError extends Error {}
