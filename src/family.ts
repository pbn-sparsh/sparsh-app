// Who comes with a member: at most one adult, and children by age.
export type Companion = '' | 'spouse' | 'fiance' | 'parent';
export type Food = '' | 'regular' | 'nog';

export interface Details {
  first: string;
  last: string;
  companion: Companion;
  /** Eight counts: for each age band, sons then daughters. */
  children: number[];
  food?: Food;
}

export const AGE_BANDS = ['0–3', '4–8', '9–15', '16+'];
export const COMPANIONS: { id: Companion; label: string }[] = [
  { id: 'spouse', label: 'Spouse' },
  { id: 'fiance', label: 'Fiancé' },
  { id: 'parent', label: 'Parent' },
];
export const MAX_CHILDREN = 10;

export const emptyDetails = (): Details => ({ first: '', last: '', companion: '', children: Array(8).fill(0), food: '' });
export const childCount = (children: number[]) => children.reduce((n, x) => n + x, 0);
export const companionLabel = (id: Companion) => COMPANIONS.find((c) => c.id === id)?.label ?? '';

/** ["1 son (0–3)", "2 daughters (9–15)"] */
export const childList = (children: number[]) =>
  children.flatMap((n, i) => (n ? [`${n} ${i % 2 ? 'daughter' : 'son'}${n > 1 ? 's' : ''} (${AGE_BANDS[i >> 1]})`] : []));
