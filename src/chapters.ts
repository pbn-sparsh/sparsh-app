export interface Chapter {
  id: string;
  name: string;
  city: string;
}

export const CHAPTERS: Chapter[] = [
  ...['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Omega', 'Sigma', 'Ethos'].map((n) => ({
    id: 'SRT-' + n,
    name: 'SRT – ' + n,
    city: 'Surat',
  })),
  ...['Alchemist', 'Benzene', 'Carbon'].map((n) => ({
    id: 'ANK-' + n,
    name: 'ANK – ' + n,
    city: 'Ankleshwar',
  })),
  { id: 'VAPI-Oxygen', name: 'Vapi – Oxygen', city: 'Vapi' },
  { id: 'NAV-Salt', name: 'Navsari – Salt', city: 'Navsari' },
];
