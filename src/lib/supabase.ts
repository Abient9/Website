import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as
  | string
  | undefined;

/**
 * True only when both Supabase env vars are present.
 * Auth code checks this before sign-up so a missing .env produces a clear
 * development message instead of a generic "Could not create account".
 * Production behaviour is unchanged when the vars are set.
 */
export const isSupabaseConfigured = Boolean(supabaseUrl && supabaseAnonKey);

export const SUPABASE_CONFIG_ERROR =
  'Supabase is not configured in this build — VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY is missing from .env.';

if (!isSupabaseConfigured) {
  console.error(
    'Missing VITE_SUPABASE_URL or VITE_SUPABASE_ANON_KEY in .env'
  );
}

// NOTE: the fallback values below are NOT real credentials — they are
// inert placeholders so importing this module does not throw when .env
// is missing. Any auth call made with them fails, and vaultApi surfaces
// SUPABASE_CONFIG_ERROR (in development) instead of a generic error.
// When the env vars are set, they are used exactly as before.
// Per-tab session storage. Supabase's default keeps ONE session in
// localStorage for the whole browser, so logging in as a second user in
// another tab/window replaced the first user's session and kicked them
// back to the login page. Scoping the stored session to this tab (the
// tab id lives in sessionStorage, the session itself in localStorage
// under a tab-specific key) lets different tabs stay logged in as
// different users at the same time, and a refresh keeps you logged in.
function tabScopedAuthStorage() {
  const TAB_ID_KEY = 'cyber-vault-tab-id';
  let tabId = 'main';
  try {
    tabId = window.sessionStorage.getItem(TAB_ID_KEY) ?? '';
    if (!tabId) {
      tabId =
        typeof crypto !== 'undefined' && 'randomUUID' in crypto
          ? crypto.randomUUID()
          : Math.random().toString(36).slice(2);
      window.sessionStorage.setItem(TAB_ID_KEY, tabId);
    }
  } catch {
    tabId = 'main';
  }
  const prefix = `cyber-vault-auth-${tabId}-`;
  return {
    getItem: (key: string) => {
      try {
        return window.localStorage.getItem(prefix + key);
      } catch {
        return null;
      }
    },
    setItem: (key: string, value: string) => {
      try {
        window.localStorage.setItem(prefix + key, value);
      } catch {
        // Storage full/blocked — session simply will not persist.
      }
    },
    removeItem: (key: string) => {
      try {
        window.localStorage.removeItem(prefix + key);
      } catch {
        // ignore
      }
    },
  };
}

export const supabase = createClient(
  supabaseUrl || 'https://missing.supabase.co',
  supabaseAnonKey || 'missing-anon-key',
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      storage: tabScopedAuthStorage(),
    },
  }
);
