import type { FormData } from './types';
import { emptyForm } from './types';

// Keeps the half-filled guest form on the phone so a dropped connection never loses it.

const DRAFT_KEY = 'sparsh2027.draft2';

export function loadDraft(): { form: FormData; step: number } {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    if (raw) {
      const d = JSON.parse(raw);
      return { form: { ...emptyForm(), ...d.form }, step: d.step || 1 };
    }
  } catch {
    /* ignore corrupt draft */
  }
  return { form: emptyForm(), step: 1 };
}

export function saveDraft(form: FormData, step: number) {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify({ form, step }));
  } catch {
    /* storage full: draft is best effort */
  }
}

export function clearDraft() {
  localStorage.removeItem(DRAFT_KEY);
}
