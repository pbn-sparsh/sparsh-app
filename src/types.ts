import { emptyDetails, type Details } from './family';

export interface FormData {
  fullName: string;
  phone: string;
  chapterId: string;
  email: string;
  company: string;
  photo: string; // compressed JPEG data URL (800px)
  thumb: string; // 160px JPEG data URL for gate lists
  hd?: string; // up to 1600px JPEG data URL, uploaded as a file after registering
  attending: boolean | null;
  adults: number;
  kids: number;
  jain: number; // regular = adults + kids - jain
  special: string;
  address?: string; // home address, readable by super admins only
  area?: string; // locality, kept and shown together with the address
  details?: Details; // who is coming; walk-ins do not have it
  editCode?: string; // set while a member is changing their own earlier response
  editToken?: string; // proof of the WhatsApp OTP, sent with the change
}

export interface Registration extends FormData {
  id: string;
  code: string;
  createdAt: string;
  source: 'online' | 'walkin';
}

/** What is needed to draw an entry pass. */
export type PassData = Pick<Registration, 'code' | 'fullName' | 'chapterId' | 'adults' | 'kids' | 'photo'>;

export const emptyForm = (): FormData => ({
  fullName: '',
  phone: '',
  chapterId: '',
  email: '',
  company: '',
  photo: '',
  thumb: '',
  attending: null,
  adults: 1,
  kids: 0,
  jain: 0,
  special: '',
  address: '',
  area: '',
  details: emptyDetails(),
});
