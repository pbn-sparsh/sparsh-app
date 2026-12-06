import { localBackend } from './local';
import { supabaseBackend } from './supabase';
import type { Backend } from './types';

export * from './types';

const configured = !!import.meta.env.VITE_SUPABASE_URL && !!import.meta.env.VITE_SUPABASE_ANON_KEY;

/** Supabase when keys exist; the local dev backend only in `npm run dev`; otherwise null (not configured). */
export const backend: Backend | null = configured ? supabaseBackend : import.meta.env.DEV ? localBackend : null;
