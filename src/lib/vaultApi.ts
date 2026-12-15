import {
  SUPABASE_CONFIG_ERROR,
  isSupabaseConfigured,
  supabase,
} from './supabase';
import type {
  BookEntry,
  BookNote,
  BookStatus,
  CommandEntry,
  ResearchSection,
} from '../data/vaultData';
import {
  COMMANDS_STORAGE_KEY,
  loadAndMigrateResearchBooks,
} from '../data/vaultData';

export interface ProfileLinks {
  github?: string;
  tryhackme?: string;
  hackthebox?: string;
  website?: string;
}

export type UserRole = 'admin' | 'user';

export interface UserProfile {
  id: string;
  name: string;
  /** From profiles.role (migration 004). Defaults to 'user'. */
  role?: UserRole;
  createdAt: string;
  bio?: string;
  location?: string;
  avatarUrl?: string | null;
  isPublic?: boolean;
  links?: ProfileLinks;
  /** Owner-only: never populated from a public query. */
  email?: string | null;
  /** Owner-only. */
  emailVerified?: boolean;
}

export interface UserSummary extends UserProfile {
  bookCount: number;
  noteCount: number;
  commandCount: number;
}

export const LEGACY_EMAIL_DOMAIN = '@users.cybervault.app';
export const HAS_ACCOUNT_FLAG = 'cybervault-has-account';

export function isLegacyEmail(email: string | null | undefined): boolean {
  return !!email && email.toLowerCase().endsWith(LEGACY_EMAIL_DOMAIN);
}

/* ------------------------------------------------------------------ */
/* Validation                                                          */
/* ------------------------------------------------------------------ */

// Display names: letters from ANY language, numbers, spaces, dots, dashes, underscores.
const DISPLAY_NAME_REGEX = /^[\p{L}\p{N} .\-_]+$/u;
const LEGACY_NAME_REGEX = /^[a-zA-Z0-9 _-]+$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export function validateDisplayName(rawName: string): string | null {
  const trimmed = rawName.trim();
  if (trimmed.length < 2 || trimmed.length > 24) {
    return 'Name must be 2 to 24 characters';
  }
  if (!DISPLAY_NAME_REGEX.test(trimmed)) {
    return 'Name can only contain letters, numbers, spaces, dots, dashes and underscores';
  }
  return null;
}

/** Backwards-compatible name for the legacy (ASCII-only) login. */
export function validateUserName(rawName: string): string | null {
  const trimmed = rawName.trim();
  if (trimmed.length < 2 || trimmed.length > 24) {
    return 'Name must be 2 to 24 characters';
  }
  if (!LEGACY_NAME_REGEX.test(trimmed)) {
    return 'Name can only contain letters, numbers, spaces, - and _';
  }
  return null;
}

export function normalizeEmail(raw: string): string {
  return raw.trim().toLowerCase();
}

export function validateEmail(raw: string): string | null {
  const email = normalizeEmail(raw);
  if (!email) return 'Enter your email address';
  if (!EMAIL_REGEX.test(email)) return 'Enter a valid email address';
  return null;
}

export function passwordStrength(password: string): {
  score: number;
  label: string;
} {
  let score = 0;
  if (password.length >= 8) score++;
  if (password.length >= 12) score++;
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++;
  if (/\d/.test(password)) score++;
  if (/[^a-zA-Z0-9]/.test(password)) score++;
  const label =
    score <= 1 ? 'Weak' : score <= 3 ? 'Okay' : score === 4 ? 'Good' : 'Strong';
  return { score, label };
}

export function validateHttpsUrl(raw: string): string | null {
  const value = raw.trim();
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return 'Links must start with https://';
    return null;
  } catch {
    return 'Enter a valid https:// link';
  }
}

export function nameToEmail(name: string): string {
  const slug = name.trim().toLowerCase().replace(/\s+/g, '');
  return `${slug}${LEGACY_EMAIL_DOMAIN}`;
}

/* ------------------------------------------------------------------ */
/* Friendly errors (never surface raw Supabase text)                   */
/* Reference codes — one per stage, so Smith can read the code out    */
/* and we can tell exactly where sign-up failed:                      */
/*   SU-1001 name check · SU-1002 signUp · SU-1003 profile creation   */
/*   SU-1004 code sending/verification · SU-1099 unexpected            */
/* ------------------------------------------------------------------ */

export type SignUpRefCode =
  | 'SU-1001'
  | 'SU-1002'
  | 'SU-1003'
  | 'SU-1004'
  | 'SU-1099';

/** Append a reference code to a user-facing message, once only. */
export function withRef(message: string, ref: SignUpRefCode): string {
  return message.includes('(Ref ') ? message : `${message} (Ref ${ref})`;
}

type AuthErrorLike = {
  message?: unknown;
  status?: unknown;
  code?: unknown;
};

/**
 * Development-only diagnostics. Logs ONLY the error message/status/code
 * and the stage that failed — never passwords, codes, emails or keys.
 * In production this is a no-op, so nothing leaks to the console there.
 */
export function devLogAuthError(stage: string, err: unknown): void {
  if (!import.meta.env.DEV) return;
  const e = (err ?? {}) as AuthErrorLike;
  console.error(`[vault][auth][${stage}]`, {
    message:
      typeof e.message === 'string'
        ? e.message
        : String(e.message ?? err ?? 'unknown error'),
    status: e.status ?? null,
    code: e.code ?? null,
  });
}

function isNetworkError(err: unknown): boolean {
  if (!err || typeof err !== 'object') return false;
  const msg = String((err as { message?: string }).message || '').toLowerCase();
  return (
    msg.includes('failed to fetch') ||
    msg.includes('network') ||
    msg.includes('fetch')
  );
}

export function friendlyError(
  err: unknown,
  fallback: string,
  ref?: SignUpRefCode
): string {
  const applyRef = (msg: string) => (ref ? withRef(msg, ref) : msg);
  if (isNetworkError(err)) {
    return applyRef('Network error. Check your connection and try again.');
  }
  const msg = String(
    (err as { message?: string })?.message || ''
  ).toLowerCase();
  const code = String((err as { code?: unknown })?.code || '').toLowerCase();
  // Resend asked for too soon: Supabase says "For security purposes, you
  // can only request this after X seconds" — neither a rate-limit nor a
  // wrong-code message, so it needs its own wording.
  if (
    msg.includes('only request') ||
    msg.includes('request this after') ||
    msg.includes('can only request') ||
    code === 'over_request_rate_limit'
  ) {
    return applyRef(
      'Please wait a little before asking for another code.'
    );
  }
  if (msg.includes('rate limit') || msg.includes('too many')) {
    return applyRef('Too many attempts. Please wait a little and try again.');
  }
  // Supabase's wrong-code error is the combined "Token has expired or is
  // invalid" — it must NOT be reported as purely expired, or a mistyped
  // code looks like an old one. A purely expired code ("otp expired" /
  // "token expired" without "invalid") still gets the expired wording.
  if (
    msg.includes('expired or is invalid') ||
    msg.includes('is invalid') ||
    code === 'otp_expired' ||
    code === 'otp_invalid' ||
    code === 'invalid_otp'
  ) {
    return applyRef(
      'That code is wrong or has expired. Try again or ask for a new code.'
    );
  }
  if (msg.includes('expired')) {
    return applyRef('That code has expired. Ask for a new code and try again.');
  }
  if (msg.includes('invalid') && msg.includes('token')) {
    return applyRef('That code is wrong. Check the email and try again.');
  }
  if (msg.includes('otp')) {
    return applyRef(
      'That code is wrong or has expired. Try again or ask for a new code.'
    );
  }
  return applyRef(fallback);
}

/** Neutral message for an already-registered email (Confirm email ON). */
export const ALREADY_REGISTERED_MESSAGE =
  'If this email is new, we sent a code. If you already have an account, log in.';

/**
 * Map a Supabase signUp error to a specific friendly message + ref code.
 * Never returns raw Supabase text. `stage` is the ref for the stage where
 * the error surfaced (SU-1002 for signUp, SU-1004 for resend/verify).
 */
export function mapSignUpAuthError(
  err: unknown,
  stage: Extract<SignUpRefCode, 'SU-1002' | 'SU-1004'> = 'SU-1002'
): {
  message: string;
  ref: SignUpRefCode;
  emailAlreadyRegistered?: boolean;
} {
  const raw = String((err as { message?: string })?.message || '');
  const msg = raw.toLowerCase();
  const status = (err as { status?: unknown })?.status;
  const code = String((err as { code?: unknown })?.code || '').toLowerCase();

  if (isNetworkError(err)) {
    return {
      message: withRef(
        'Network error. Check your connection and try again.',
        stage
      ),
      ref: stage,
    };
  }
  if (
    msg.includes('already registered') ||
    msg.includes('already exists') ||
    msg.includes('user already registered')
  ) {
    return {
      message: withRef(ALREADY_REGISTERED_MESSAGE, stage),
      ref: stage,
      emailAlreadyRegistered: true,
    };
  }
  if (
    msg.includes('signups not allowed') ||
    msg.includes('sign-ups not allowed') ||
    msg.includes('sign up is disabled') ||
    msg.includes('signup is disabled') ||
    msg.includes('signups disabled') ||
    msg.includes('sign-ups disabled') ||
    msg.includes('signups are disabled') ||
    (msg.includes('signup') && msg.includes('disabled'))
  ) {
    return {
      message: withRef(
        'New sign-ups are turned off for this site right now. Please try again later.',
        stage
      ),
      ref: stage,
    };
  }
  if (
    msg.includes('email provider') ||
    msg.includes('provider is disabled') ||
    msg.includes('email signups') ||
    msg.includes('email sign-ups')
  ) {
    return {
      message: withRef(
        'Email sign-up is not enabled for this site right now. Please try again later.',
        stage
      ),
      ref: stage,
    };
  }
  if (
    msg.includes('password') &&
    (msg.includes('weak') ||
      msg.includes('too short') ||
      msg.includes('should be') ||
      msg.includes('at least') ||
      msg.includes('requirements') ||
      msg.includes('does not meet') ||
      msg.includes('breached') ||
      msg.includes('leaked') ||
      msg.includes('common'))
  ) {
    return {
      message: withRef(
        'That password does not meet the requirements — use at least 8 characters with a mix of letters and numbers.',
        stage
      ),
      ref: stage,
    };
  }
  // Email could not be sent (SMTP misconfigured / provider error) or the
  // email rate limit was hit: the code never arrives, so say so plainly.
  if (
    msg.includes('error sending') ||
    msg.includes('failed to send') ||
    msg.includes('failure sending') ||
    msg.includes('unable to send') ||
    msg.includes('could not send') ||
    msg.includes('smtp') ||
    msg.includes('email send') ||
    msg.includes('sending email') ||
    (msg.includes('email') && msg.includes('rate limit')) ||
    (msg.includes('rate limit') && msg.includes('email')) ||
    code === 'email_rate_limit_exceeded' ||
    code === 'over_email_send_rate_limit'
  ) {
    return {
      message: withRef(
        "We couldn't send the code right now. Please try again in a few minutes.",
        stage
      ),
      ref: stage,
    };
  }
  if (
    msg.includes('rate limit') ||
    msg.includes('too many requests') ||
    msg.includes('too many attempts') ||
    status === 429
  ) {
    return {
      message: withRef(
        'Too many attempts. Please wait a little and try again.',
        stage
      ),
      ref: stage,
    };
  }
  if (msg.includes('invalid email') || msg.includes('not a valid email')) {
    return {
      message: withRef('Enter a valid email address.', stage),
      ref: stage,
    };
  }
  if (
    msg.includes('database error') ||
    msg.includes('error saving new user') ||
    status === 500
  ) {
    // Most often the handle_new_user() trigger raising (see
    // supabase/fix-signup.sql). The DEV console log carries the full
    // Supabase message; the user just sees the generic message + ref.
    return {
      message: withRef('Something went wrong. Please try again.', stage),
      ref: stage,
    };
  }
  return {
    message: withRef('Something went wrong. Please try again.', stage),
    ref: stage,
  };
}

const PROFILE_COLUMNS =
  'id, name, role, created_at, bio, location, avatar_url, is_public, links';
// Pre-004 fallback: if the role column does not exist yet, profile reads
// retry without it instead of breaking login entirely.
const PROFILE_COLUMNS_NO_ROLE =
  'id, name, created_at, bio, location, avatar_url, is_public, links';

function isMissingRoleColumn(error: unknown): boolean {
  const e = error as { code?: unknown; message?: unknown } | null;
  const msg = String(e?.message ?? '').toLowerCase();
  return (
    String(e?.code ?? '') === '42703' ||
    (msg.includes('role') && (msg.includes('column') || msg.includes('does not exist')))
  );
}

function mapProfileRow(row: {
  id: string;
  name: string;
  created_at: string;
  bio?: string | null;
  location?: string | null;
  avatar_url?: string | null;
  is_public?: boolean | null;
  links?: ProfileLinks | null;
  role?: string | null;
}): UserProfile {
  return {
    id: row.id,
    name: row.name,
    role: row.role === 'admin' ? 'admin' : 'user',
    createdAt: row.created_at,
    bio: row.bio ?? '',
    location: row.location ?? '',
    avatarUrl: row.avatar_url ?? null,
    isPublic: row.is_public ?? true,
    links: (row.links ?? {}) as ProfileLinks,
  };
}

/* ------------------------------------------------------------------ */
/* Display-name availability (safe: returns only true/false)           */
/* ------------------------------------------------------------------ */

export async function checkDisplayNameAvailable(
  rawName: string
): Promise<boolean | null> {
  const trimmed = rawName.trim();
  if (validateDisplayName(trimmed)) return null;
  try {
    const { data, error } = await supabase.rpc('is_display_name_available', {
      p_name: trimmed,
    });
    if (!error && typeof data === 'boolean') return data;
    // RPC failed (e.g. migration 002/003 not run yet): fall through to null.
    // Returning null is deliberate — a failed check must NEVER be reported
    // as "taken". The database unique constraint is the final authority
    // at sign-up / save time (see signUpWithEmail / createProfileForUser).
    devLogAuthError('name-check', error);
    return null;
  } catch (err) {
    // Same fail-open rule: an unreachable check is "unknown", not "taken".
    devLogAuthError('name-check', err);
    return null;
  }
  // NOTE: there is deliberately no direct `profiles` fallback here.
  // Logged-out users cannot read profiles (001 RLS: SELECT is for
  // authenticated users only), so that query is unreliable for sign-up
  // and used to turn every failed check into "That name is taken".
}

/* ------------------------------------------------------------------ */
/* Email auth                                                          */
/* ------------------------------------------------------------------ */

export type SignUpResult =
  | { profile: UserProfile; needsVerification: false }
  | { needsVerification: true; email: string }
  | {
      error: string;
      ref?: SignUpRefCode;
      emailAlreadyRegistered?: boolean;
    };

export async function signUpWithEmail(
  rawName: string,
  rawEmail: string,
  password: string
): Promise<SignUpResult> {
  const nameError = validateDisplayName(rawName);
  if (nameError) return { error: nameError };
  const emailError = validateEmail(rawEmail);
  if (emailError) return { error: emailError };
  if (password.length < 8) {
    return { error: 'Password must be at least 8 characters' };
  }

  // .env missing/wrong: fail fast with a clear message in development
  // instead of a generic sign-up error. In production the generic
  // message is kept (the app cannot work without config either way).
  if (!isSupabaseConfigured) {
    if (import.meta.env.DEV) {
      console.error(`[vault][auth][signup] ${SUPABASE_CONFIG_ERROR}`);
    }
    return {
      error: import.meta.env.DEV
        ? withRef(SUPABASE_CONFIG_ERROR, 'SU-1002')
        : withRef('Something went wrong. Please try again.', 'SU-1002'),
      ref: 'SU-1002',
    };
  }

  const name = rawName.trim();
  const email = normalizeEmail(rawEmail);

  try {
    // Only a definite "taken" (available === false) blocks sign-up here.
    // available === null means the live check failed — proceed and let the
    // database trigger / unique constraint be the authority instead.
    const available = await checkDisplayNameAvailable(name);
    if (available === false) {
      return { error: withRef('That name is taken', 'SU-1001'), ref: 'SU-1001' };
    }

    const { data, error: authErr } = await supabase.auth.signUp({
      // CODE-ONLY sign-up: no emailRedirectTo. Supabase must send a
      // 6-digit OTP code ({{ .Token }} in the dashboard template), never a
      // confirmation link. The code screen verifies it with verifyOtp
      // type 'signup'. Adding emailRedirectTo here would turn the email
      // back into a link.
      email,
      password,
      options: { data: { display_name: name } },
    });

    if (authErr) {
      devLogAuthError('signup', authErr);
      const mapped = mapSignUpAuthError(authErr, 'SU-1002');
      return {
        error: mapped.message,
        ref: mapped.ref,
        emailAlreadyRegistered: mapped.emailAlreadyRegistered,
      };
    }

    // DUAL MODE: Confirm email OFF -> Supabase returns a session, log in directly.
    // Confirm email ON -> no session, the 6-digit code screen follows.
    if (data.session?.user) {
      const profile = await fetchCurrentProfile(data.session.user.id);
      if (profile) {
        localStorage.setItem(HAS_ACCOUNT_FLAG, 'true');
        return { profile, needsVerification: false };
      }
      // Trigger should have created the profile; if it has not landed yet,
      // the app shows the one-step "Choose your display name" screen.
      // (With the never-blocking trigger in supabase/fix-signup.sql the
      // profile is created by ChooseDisplayNameScreen via
      // createProfileForUser — stage SU-1003.)
      if (import.meta.env.DEV) {
        console.warn(
          '[vault][auth][profile-creation] no profile row after sign-up; showing choose-name screen'
        );
      }
      return {
        profile: {
          id: data.session.user.id,
          name: '',
          createdAt: new Date().toISOString(),
        },
        needsVerification: false,
      };
    }

    if (data.user) {
      // Confirm email ON + already-registered email: Supabase returns a
      // fake success — a user with identities=[] and no session — instead
      // of an error. Treat it exactly like the error path: neutral message
      // + "Log in instead" button (AuthScreen keys off
      // emailAlreadyRegistered).
      const identities = (
        data.user as unknown as { identities?: unknown[] }
      ).identities;
      if (Array.isArray(identities) && identities.length === 0) {
        if (import.meta.env.DEV) {
          console.warn(
            '[vault][auth][signup] signUp returned user with identities=[] (already-registered fake success)'
          );
        }
        return {
          error: withRef(ALREADY_REGISTERED_MESSAGE, 'SU-1002'),
          ref: 'SU-1002',
          emailAlreadyRegistered: true,
        };
      }
      return { needsVerification: true, email };
    }

    // No session, no user, no error — unexpected; the ref tells us it
    // happened at the signUp stage.
    devLogAuthError('signup', new Error('signUp returned no user, no session and no error'));
    return {
      error: withRef('Something went wrong. Please try again.', 'SU-1099'),
      ref: 'SU-1099',
    };
  } catch (err) {
    devLogAuthError('signup', err);
    const mapped = mapSignUpAuthError(err, 'SU-1002');
    return { error: mapped.message, ref: mapped.ref };
  }
}

export type SignInResult =
  | { profile: UserProfile; needsEmailMigration?: boolean }
  | {
      error: string;
      ref?: SignUpRefCode;
      needsVerification?: boolean;
      email?: string;
      needsProfile?: boolean;
    };

export async function signInWithEmail(
  rawEmail: string,
  password: string
): Promise<SignInResult> {
  const emailError = validateEmail(rawEmail);
  if (emailError) return { error: emailError };
  if (!password) return { error: 'Enter your password' };
  const email = normalizeEmail(rawEmail);

  try {
    const { data, error: authErr } = await supabase.auth.signInWithPassword({
      email,
      password,
    });

    if (authErr || !data.user) {
      const msg = (authErr?.message || '').toLowerCase();
      if (msg.includes('email not confirmed')) {
        return {
          error: 'Email not confirmed',
          needsVerification: true,
          email,
        };
      }
      if (isNetworkError(authErr)) {
        return { error: 'Network error. Check your connection and try again.' };
      }
      // Identical message for a wrong password and an unregistered email.
      return { error: 'Wrong email or password.' };
    }

    const profile = await fetchCurrentProfile(data.user.id);
    localStorage.setItem(HAS_ACCOUNT_FLAG, 'true');
    if (!profile || !profile.name) {
      return { error: '', needsProfile: true };
    }
    return {
      profile: {
        ...profile,
        email: data.user.email ?? null,
        emailVerified: !!data.user.email_confirmed_at,
      },
      needsEmailMigration: isLegacyEmail(data.user.email),
    };
  } catch (err) {
    return { error: friendlyError(err, 'Wrong email or password.') };
  }
}

/** Name login — the only login. Name maps to a hidden internal address
    (name@users.cybervault.app); the user never sees or types an email. */
export async function signInWithNameLegacy(
  rawName: string,
  password: string
): Promise<SignInResult> {
  // validateDisplayName (Unicode letters incl. Urdu), NOT the old ASCII-only
  // validateUserName — accounts created with non-ASCII names must log in too.
  const nameError = validateDisplayName(rawName);
  if (nameError) return { error: nameError };
  if (!password) return { error: 'Enter your password' };
  const email = nameToEmail(rawName);
  try {
    const { data, error: authErr } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    if (authErr || !data.user) {
      if (isNetworkError(authErr)) {
        return { error: 'Network error. Check your connection and try again.' };
      }
      // Identical message for a wrong password and an unregistered name.
      return { error: 'Wrong name or password.' };
    }
    const profile = await fetchCurrentProfile(data.user.id);
    localStorage.setItem(HAS_ACCOUNT_FLAG, 'true');
    if (!profile || !profile.name) {
      return { error: '', needsProfile: true };
    }
    return {
      profile: {
        ...profile,
        email: data.user.email ?? null,
        emailVerified: false,
      },
    };
  } catch (err) {
    return { error: friendlyError(err, 'Wrong name or password.') };
  }
}

export type SignUpNameResult =
  | { profile: UserProfile }
  | { error: string; ref?: SignUpRefCode };

/**
 * Name + password sign-up — the only sign-up. No email, no code, no link.
 *
 * FAIL-OPEN name check (the old bug): only a definite "taken"
 * (available === false) blocks sign-up. available === null means the live
 * check failed — proceed and let the database unique constraint be the
 * authority: a 23505 / unique-violation at sign-up time is the one real
 * "That name is taken".
 *
 * Requires "Confirm email" OFF in the Supabase dashboard: with it off,
 * signUp returns a session and the user is logged straight in. With it on
 * there is no session and no code screen exists any more, so that is a
 * plain error telling Smith to turn confirmation off.
 */
export async function signUpWithName(
  rawName: string,
  password: string
): Promise<SignUpNameResult> {
  const nameError = validateDisplayName(rawName);
  if (nameError) return { error: nameError };
  if (password.length < 8) {
    return { error: 'Password must be at least 8 characters' };
  }

  if (!isSupabaseConfigured) {
    if (import.meta.env.DEV) {
      console.error(`[vault][auth][signup] ${SUPABASE_CONFIG_ERROR}`);
    }
    return {
      error: import.meta.env.DEV
        ? withRef(SUPABASE_CONFIG_ERROR, 'SU-1002')
        : withRef('Something went wrong. Please try again.', 'SU-1002'),
      ref: 'SU-1002',
    };
  }

  const name = rawName.trim();

  try {
    const available = await checkDisplayNameAvailable(name);
    if (available === false) {
      return { error: withRef('That name is taken', 'SU-1001'), ref: 'SU-1001' };
    }

    const { data, error: authErr } = await supabase.auth.signUp({
      // Name accounts use a hidden internal address; the user never sees
      // it. No emailRedirectTo — nothing is ever emailed.
      email: nameToEmail(name),
      password,
      options: { data: { display_name: name } },
    });

    if (authErr) {
      devLogAuthError('signup', authErr);
      if (isUniqueViolation(authErr)) {
        return { error: withRef('That name is taken', 'SU-1002'), ref: 'SU-1002' };
      }
      if (isNetworkError(authErr)) {
        return {
          error: withRef(
            'Network error. Check your connection and try again.',
            'SU-1002'
          ),
          ref: 'SU-1002',
        };
      }
      const mapped = mapSignUpAuthError(authErr, 'SU-1002');
      return { error: mapped.message, ref: mapped.ref };
    }

    if (data.session?.user) {
      const profile = await fetchCurrentProfile(data.session.user.id);
      localStorage.setItem(HAS_ACCOUNT_FLAG, 'true');
      if (profile) return { profile };
      // Trigger should have created the profile; if it has not landed yet,
      // the app shows the one-step "Choose your display name" screen.
      if (import.meta.env.DEV) {
        console.warn(
          '[vault][auth][profile-creation] no profile row after sign-up; showing choose-name screen'
        );
      }
      return {
        profile: {
          id: data.session.user.id,
          name: '',
          createdAt: new Date().toISOString(),
        },
      };
    }

    // No session: with "Confirm email" OFF this should not happen.
    devLogAuthError(
      'signup',
      new Error('signUp returned no session (Confirm email is probably ON)')
    );
    return {
      error: withRef(
        'Could not create your account. Email confirmation is still turned on for this site — turn it off in Supabase Auth settings and try again.',
        'SU-1002'
      ),
      ref: 'SU-1002',
    };
  } catch (err) {
    devLogAuthError('signup', err);
    if (isUniqueViolation(err)) {
      return { error: withRef('That name is taken', 'SU-1002'), ref: 'SU-1002' };
    }
    const mapped = mapSignUpAuthError(err, 'SU-1002');
    return { error: mapped.message, ref: mapped.ref };
  }
}

/** True when the error is a Postgres unique-violation (code 23505) or a
    duplicate-name message — the authoritative "that name is taken". */
function isUniqueViolation(err: unknown): boolean {
  const code = String((err as { code?: unknown })?.code || '');
  if (code === '23505') return true;
  const msg = String((err as { message?: string })?.message || '').toLowerCase();
  return (
    msg.includes('23505') ||
    msg.includes('duplicate key') ||
    msg.includes('unique constraint') ||
    msg.includes('already exists')
  );
}

export async function verifySignupCode(
  email: string,
  token: string
): Promise<SignInResult> {
  try {
    const { data, error } = await supabase.auth.verifyOtp({
      email: normalizeEmail(email),
      token: token.trim(),
      type: 'signup',
    });
    if (error || !data.user) {
      devLogAuthError('verify-code', error ?? new Error('verifyOtp returned no user'));
      return {
        error: friendlyError(
          error,
          'That code is wrong. Check the email and try again.',
          'SU-1004'
        ),
        ref: 'SU-1004',
      };
    }
    const profile = await fetchCurrentProfile(data.user.id);
    localStorage.setItem(HAS_ACCOUNT_FLAG, 'true');
    if (!profile || !profile.name) {
      return { error: '', needsProfile: true };
    }
    return {
      profile: {
        ...profile,
        email: data.user.email ?? null,
        emailVerified: true,
      },
    };
  } catch (err) {
    devLogAuthError('verify-code', err);
    return {
      error: friendlyError(
        err,
        'That code is wrong. Check the email and try again.',
        'SU-1004'
      ),
      ref: 'SU-1004',
    };
  }
}

export async function resendSignupCode(
  email: string
): Promise<{ ok: true } | { error: string; ref?: SignUpRefCode }> {
  try {
    const { error } = await supabase.auth.resend({
      // CODE-ONLY resend: no redirect. Sends a fresh 6-digit code.
      type: 'signup',
      email: normalizeEmail(email),
    });
    if (error) {
      devLogAuthError('code-sending', error);
      const msg = String(error.message || '').toLowerCase();
      if (
        msg.includes('only request') ||
        msg.includes('request this after') ||
        msg.includes('can only request')
      ) {
        return {
          error: withRef(
            'Please wait a little before asking for another code.',
            'SU-1004'
          ),
          ref: 'SU-1004',
        };
      }
      if (
        msg.includes('rate limit') ||
        msg.includes('too many') ||
        msg.includes('error sending') ||
        msg.includes('failed to send') ||
        msg.includes('smtp') ||
        msg.includes('email')
      ) {
        return {
          error: withRef(
            "We couldn't send the code right now. Please try again in a few minutes.",
            'SU-1004'
          ),
          ref: 'SU-1004',
        };
      }
      return {
        error: friendlyError(error, 'Could not resend the code. Try again.', 'SU-1004'),
        ref: 'SU-1004',
      };
    }
    return { ok: true };
  } catch (err) {
    devLogAuthError('code-sending', err);
    return {
      error: friendlyError(err, 'Could not resend the code. Try again.', 'SU-1004'),
      ref: 'SU-1004',
    };
  }
}

export async function requestPasswordReset(
  rawEmail: string
): Promise<{ ok: true } | { error: string }> {
  const emailError = validateEmail(rawEmail);
  if (emailError) return { error: emailError };
  try {
    const { error } = await supabase.auth.resetPasswordForEmail(
      // CODE-ONLY reset: no redirectTo. Supabase sends a 6-digit code
      // ({{ .Token }} in the dashboard Reset password template); the code
      // screen verifies it with verifyOtp type 'recovery', then
      // updateUser({ password }). Passing redirectTo would turn the email
      // back into a link.
      normalizeEmail(rawEmail)
    );
    if (error) {
      // Neutral on purpose: the caller shows the same message either way.
      // DEV-only log so a broken SMTP / disabled Email provider is visible.
      devLogAuthError('forgot-password', error);
      return { ok: true };
    }
    return { ok: true };
  } catch (err) {
    devLogAuthError('forgot-password', err);
    return { ok: true };
  }
}

export async function verifyRecoveryCode(
  email: string,
  token: string
): Promise<{ ok: true } | { error: string }> {
  try {
    const { data, error } = await supabase.auth.verifyOtp({
      email: normalizeEmail(email),
      token: token.trim(),
      type: 'recovery',
    });
    if (error || !data.user) {
      devLogAuthError('verify-code', error ?? new Error('verifyOtp (recovery) returned no user'));
      return { error: friendlyError(error, 'That code is wrong. Check the email and try again.', 'SU-1004') };
    }
    return { ok: true };
  } catch (err) {
    devLogAuthError('verify-code', err);
    return { error: friendlyError(err, 'That code is wrong. Check the email and try again.', 'SU-1004') };
  }
}

export async function completePasswordReset(
  newPassword: string
): Promise<{ ok: true } | { error: string }> {
  if (newPassword.length < 8) {
    return { error: 'Password must be at least 8 characters' };
  }
  try {
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { error: friendlyError(error, 'Could not update your password. Try again.') };
    localStorage.setItem(HAS_ACCOUNT_FLAG, 'true');
    return { ok: true };
  } catch (err) {
    return { error: friendlyError(err, 'Could not update your password. Try again.') };
  }
}

export async function requestEmailChange(
  rawEmail: string
): Promise<{ ok: true; needsVerification: boolean } | { error: string }> {
  const emailError = validateEmail(rawEmail);
  if (emailError) return { error: emailError };
  try {
    const { data, error } = await supabase.auth.updateUser({
      // CODE-ONLY email change: no redirect. Supabase sends a 6-digit code
      // to the NEW address ({{ .Token }} in the dashboard Change Email
      // Address template); the code screen verifies it with verifyOtp
      // type 'email_change'.
      email: normalizeEmail(rawEmail),
    });
    if (error) return { error: friendlyError(error, 'Could not change your email. Try again.') };
    const pending = Boolean(
      (data.user as unknown as { new_email?: string } | null)?.new_email
    );
    return { ok: true, needsVerification: pending };
  } catch (err) {
    return { error: friendlyError(err, 'Could not change your email. Try again.') };
  }
}

export async function verifyEmailChangeCode(
  email: string,
  token: string
): Promise<{ ok: true } | { error: string }> {
  try {
    const { data, error } = await supabase.auth.verifyOtp({
      email: normalizeEmail(email),
      token: token.trim(),
      type: 'email_change',
    });
    if (error || !data.user) {
      return { error: friendlyError(error, 'That code is wrong. Check the email and try again.', 'SU-1004') };
    }
    return { ok: true };
  } catch (err) {
    return { error: friendlyError(err, 'That code is wrong. Check the email and try again.', 'SU-1004') };
  }
}

export async function changePassword(
  currentPassword: string,
  newPassword: string
): Promise<{ ok: true } | { error: string }> {
  if (newPassword.length < 8) {
    return { error: 'Password must be at least 8 characters' };
  }
  try {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user?.email) return { error: 'You are not logged in.' };
    // Name accounts sign in with a hidden internal address
    // (name@users.cybervault.app); signInWithPassword with it works fine
    // for verifying the current password, so no email is needed here.
    const { error: signInErr } = await supabase.auth.signInWithPassword({
      email: user.email,
      password: currentPassword,
    });
    if (signInErr) {
      return { error: 'Your current password is wrong.' };
    }
    const { error } = await supabase.auth.updateUser({ password: newPassword });
    if (error) return { error: friendlyError(error, 'Could not update your password. Try again.') };
    return { ok: true };
  } catch (err) {
    return { error: friendlyError(err, 'Could not update your password. Try again.') };
  }
}

export async function signOutAllDevices(): Promise<void> {
  await supabase.auth.signOut({ scope: 'global' });
}

/** Backwards-compatible alias for the name login. */
export const signInWithName = signInWithNameLegacy;

/* ------------------------------------------------------------------ */
/* Profiles                                                            */
/* ------------------------------------------------------------------ */

export async function fetchCurrentProfile(
  userId: string
): Promise<UserProfile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .eq('id', userId)
    .maybeSingle();
  if (!error && data) return mapProfileRow(data);
  if (error && isMissingRoleColumn(error)) {
    const retry = await supabase
      .from('profiles')
      .select(PROFILE_COLUMNS_NO_ROLE)
      .eq('id', userId)
      .maybeSingle();
    if (!retry.error && retry.data) return mapProfileRow(retry.data);
  }
  return null;
}

/** Owner view: profile plus the signed-in user's email + verification state. */
export async function fetchOwnProfile(
  userId: string
): Promise<UserProfile | null> {
  const profile = await fetchCurrentProfile(userId);
  if (!profile) return null;
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (user && user.id === userId) {
    profile.email = user.email ?? null;
    profile.emailVerified = !!user.email_confirmed_at;
  }
  return profile;
}

export async function createProfileForUser(
  userId: string,
  name: string
): Promise<UserProfile | { error: string; ref?: SignUpRefCode }> {
  const nameError = validateDisplayName(name);
  if (nameError) return { error: nameError };
  const trimmed = name.trim();
  const available = await checkDisplayNameAvailable(trimmed);
  if (available === false) {
    return { error: withRef('That name is taken', 'SU-1003'), ref: 'SU-1003' };
  }
  // available === null: check failed, proceed — the insert below will fail
  // with 23505 if the name really is taken, and that is handled below.
  const { data, error } = await supabase
    .from('profiles')
    .insert({ id: userId, name: trimmed })
    .select(PROFILE_COLUMNS)
    .single();
  if (error && isMissingRoleColumn(error)) {
    // Insert landed; only the role column in the returning select failed.
    const created = await fetchCurrentProfile(userId);
    if (created) return created;
  }
  if (error) {
    devLogAuthError('profile-creation', error);
    if (error.code === '23505') {
      return { error: withRef('That name is taken', 'SU-1003'), ref: 'SU-1003' };
    }
    return {
      error: friendlyError(
        error,
        'Could not save your display name. Try again.',
        'SU-1003'
      ),
      ref: 'SU-1003',
    };
  }
  return mapProfileRow(data);
}

export async function updateProfile(
  userId: string,
  patch: {
    name?: string;
    bio?: string;
    location?: string;
    avatarUrl?: string | null;
    isPublic?: boolean;
    links?: ProfileLinks;
  }
): Promise<UserProfile | { error: string }> {
  if (patch.name !== undefined) {
    const nameError = validateDisplayName(patch.name);
    if (nameError) return { error: nameError };
  }
  if (patch.bio !== undefined && patch.bio.length > 160) {
    return { error: 'Bio must be 160 characters or fewer' };
  }
  if (patch.links) {
    for (const value of Object.values(patch.links)) {
      if (value) {
        const urlError = validateHttpsUrl(value);
        if (urlError) return { error: urlError };
      }
    }
  }
  const row: Record<string, unknown> = {};
  if (patch.name !== undefined) row.name = patch.name.trim();
  if (patch.bio !== undefined) row.bio = patch.bio;
  if (patch.location !== undefined) row.location = patch.location;
  if (patch.avatarUrl !== undefined) row.avatar_url = patch.avatarUrl;
  if (patch.isPublic !== undefined) row.is_public = patch.isPublic;
  if (patch.links !== undefined) row.links = patch.links;
  const { data, error } = await supabase
    .from('profiles')
    .update(row)
    .eq('id', userId)
    .select(PROFILE_COLUMNS)
    .single();
  if (error && isMissingRoleColumn(error)) {
    const saved = await fetchCurrentProfile(userId);
    if (saved) return saved;
  }
  if (error) {
    if (error.code === '23505') return { error: 'That name is taken' };
    return { error: friendlyError(error, 'Could not save your profile. Try again.') };
  }
  return mapProfileRow(data);
}

export async function uploadAvatar(
  userId: string,
  blob: Blob
): Promise<{ url: string } | { error: string }> {
  try {
    const { error } = await supabase.storage
      .from('avatars')
      .upload(`${userId}/avatar.jpg`, blob, {
        upsert: true,
        contentType: 'image/jpeg',
      });
    if (error) return { error: friendlyError(error, 'Could not upload your photo. Try again.') };
    const { data } = supabase.storage
      .from('avatars')
      .getPublicUrl(`${userId}/avatar.jpg`);
    return { url: `${data.publicUrl}?v=${Date.now()}` };
  } catch (err) {
    return { error: friendlyError(err, 'Could not upload your photo. Try again.') };
  }
}

export async function removeAvatar(
  userId: string
): Promise<{ ok: true } | { error: string }> {
  try {
    const { error } = await supabase.storage
      .from('avatars')
      .remove([`${userId}/avatar.jpg`]);
    if (error) return { error: friendlyError(error, 'Could not remove your photo. Try again.') };
    return { ok: true };
  } catch (err) {
    return { error: friendlyError(err, 'Could not remove your photo. Try again.') };
  }
}

export async function signOut(): Promise<void> {
  await supabase.auth.signOut();
}

/* ------------------------------------------------------------------ */
/* Vault data (unchanged behaviour, profile-aware selects)              */
/* ------------------------------------------------------------------ */

export async function fetchUserVault(userId: string): Promise<{
  books: BookEntry[];
  commands: CommandEntry[];
}> {
  const [booksRes, notesRes, commandsRes] = await Promise.all([
    supabase
      .from('books')
      .select('id, section, title, status, created_at, updated_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    supabase
      .from('notes')
      .select('id, book_id, title, content, code, created_at, updated_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
    supabase
      .from('commands')
      .select('id, os, command, notes, created_at, updated_at')
      .eq('user_id', userId)
      .order('created_at', { ascending: false }),
  ]);

  if (booksRes.error) throw booksRes.error;
  if (notesRes.error) throw notesRes.error;
  if (commandsRes.error) throw commandsRes.error;

  const notesByBook = new Map<string, BookNote[]>();
  for (const n of notesRes.data ?? []) {
    const list = notesByBook.get(n.book_id) ?? [];
    list.push({
      id: n.id,
      title: n.title,
      content: n.content,
      code: n.code ?? undefined,
      createdAt: n.created_at,
      updatedAt: n.updated_at,
    });
    notesByBook.set(n.book_id, list);
  }

  const books: BookEntry[] = (booksRes.data ?? []).map((b) => ({
    id: b.id,
    section: b.section as ResearchSection,
    title: b.title,
    status: b.status as BookStatus,
    notes: notesByBook.get(b.id) ?? [],
    createdAt: b.created_at,
    updatedAt: b.updated_at,
  }));

  const commands: CommandEntry[] = (commandsRes.data ?? []).map((c) => ({
    id: c.id,
    os: c.os as 'windows' | 'linux',
    title: '',
    category: '',
    command: c.command,
    notes: c.notes,
    updatedAt: c.updated_at,
  }));

  return { books, commands };
}

export async function createBookInDb(
  userId: string,
  book: { id: string; section: ResearchSection; title: string; status: BookStatus }
) {
  const { error } = await supabase.from('books').insert({
    id: book.id,
    user_id: userId,
    section: book.section,
    title: book.title,
    status: book.status,
  });
  if (error) throw error;
}

export async function updateBookStatusInDb(
  bookId: string,
  status: BookStatus
) {
  const { error } = await supabase
    .from('books')
    .update({ status })
    .eq('id', bookId);
  if (error) throw error;
}

export async function deleteBookInDb(bookId: string) {
  const { error } = await supabase.from('books').delete().eq('id', bookId);
  if (error) throw error;
}

export async function createNoteInDb(
  userId: string,
  bookId: string,
  note: { id: string; title: string; content: string; code?: string }
) {
  const { error } = await supabase.from('notes').insert({
    id: note.id,
    book_id: bookId,
    user_id: userId,
    title: note.title,
    content: note.content,
    code: note.code ?? null,
  });
  if (error) throw error;
}

export async function deleteNoteInDb(noteId: string) {
  const { error } = await supabase.from('notes').delete().eq('id', noteId);
  if (error) throw error;
}

export async function updateNoteInDb(
  noteId: string,
  patch: { title: string; content: string; code?: string }
) {
  const { error } = await supabase
    .from('notes')
    .update({
      title: patch.title,
      content: patch.content,
      code: patch.code ?? null,
    })
    .eq('id', noteId);
  if (error) throw error;
}

export async function updateCommandInDb(
  commandId: string,
  patch: { command: string; notes: string }
) {
  const { error } = await supabase
    .from('commands')
    .update({ command: patch.command, notes: patch.notes })
    .eq('id', commandId);
  if (error) throw error;
}

export async function createCommandInDb(
  userId: string,
  cmd: { id: string; os: 'windows' | 'linux'; command: string; notes: string }
) {
  const { error } = await supabase.from('commands').insert({
    id: cmd.id,
    user_id: userId,
    os: cmd.os,
    command: cmd.command,
    notes: cmd.notes,
  });
  if (error) throw error;
}

export async function deleteCommandInDb(commandId: string) {
  const { error } = await supabase
    .from('commands')
    .delete()
    .eq('id', commandId);
  if (error) throw error;
}

export async function fetchAllUsersSummaries(): Promise<UserSummary[]> {
  let [profilesRes, booksRes, notesRes, commandsRes] = await Promise.all([
    supabase
      .from('profiles')
      .select(PROFILE_COLUMNS)
      .order('created_at', { ascending: false }),
    supabase.from('books').select('user_id, section'),
    supabase.from('notes').select('user_id'),
    supabase.from('commands').select('user_id'),
  ]);

  if (profilesRes.error && isMissingRoleColumn(profilesRes.error)) {
    profilesRes = (await supabase
      .from('profiles')
      .select(PROFILE_COLUMNS_NO_ROLE)
      .order('created_at', {
        ascending: false,
      })) as unknown as typeof profilesRes;
  }
  if (profilesRes.error) throw profilesRes.error;
  if (booksRes.error) throw booksRes.error;
  if (notesRes.error) throw notesRes.error;
  if (commandsRes.error) throw commandsRes.error;

  const bookCounts = new Map<string, number>();
  for (const b of booksRes.data ?? []) {
    if (b.section === 'courses') continue;
    bookCounts.set(b.user_id, (bookCounts.get(b.user_id) ?? 0) + 1);
  }

  const noteCounts = new Map<string, number>();
  for (const n of notesRes.data ?? []) {
    noteCounts.set(n.user_id, (noteCounts.get(n.user_id) ?? 0) + 1);
  }

  const cmdCounts = new Map<string, number>();
  for (const c of commandsRes.data ?? []) {
    cmdCounts.set(c.user_id, (cmdCounts.get(c.user_id) ?? 0) + 1);
  }

  return (profilesRes.data ?? []).map((p) => ({
    ...mapProfileRow(p),
    bookCount: bookCounts.get(p.id) ?? 0,
    noteCount: noteCounts.get(p.id) ?? 0,
    commandCount: cmdCounts.get(p.id) ?? 0,
  }));
}

export async function fetchUserProfileByName(
  name: string
): Promise<UserProfile | null> {
  const { data, error } = await supabase
    .from('profiles')
    .select(PROFILE_COLUMNS)
    .ilike('name', name)
    .maybeSingle();

  if (!error && data) return mapProfileRow(data);
  if (error && isMissingRoleColumn(error)) {
    const retry = await supabase
      .from('profiles')
      .select(PROFILE_COLUMNS_NO_ROLE)
      .ilike('name', name)
      .maybeSingle();
    if (!retry.error && retry.data) return mapProfileRow(retry.data);
  }
  return null;
}

export async function fetchUserProfileById(
  userId: string
): Promise<UserProfile | null> {
  return fetchCurrentProfile(userId);
}

export async function exportMyData(userId: string): Promise<{
  profile: UserProfile | null;
  books: BookEntry[];
  commands: CommandEntry[];
  exportedAt: string;
}> {
  const [profile, vault] = await Promise.all([
    fetchOwnProfile(userId),
    fetchUserVault(userId),
  ]);
  // The owner's email is theirs alone; it is included only in their own export file.
  return {
    profile,
    books: vault.books,
    commands: vault.commands,
    exportedAt: new Date().toISOString(),
  };
}

export async function deleteMyAccount(): Promise<{ ok: true } | { error: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('delete-account', {
      body: {},
    });
    if (error) return { error: friendlyError(error, 'Could not delete your account. Try again.') };
    if (data && (data as { error?: string }).error) {
      return { error: 'Could not delete your account. Try again.' };
    }
    return { ok: true };
  } catch (err) {
    return { error: friendlyError(err, 'Could not delete your account. Try again.') };
  }
}

/** Admin only: delete another user's account via the admin-delete-user
 *  Edge Function. The function re-verifies the caller's role server-side;
 *  hiding the button in the UI is not the security boundary. */
export async function adminDeleteUser(
  userId: string
): Promise<{ ok: true } | { error: string }> {
  try {
    const { data, error } = await supabase.functions.invoke(
      'admin-delete-user',
      { body: { userId } }
    );
    if (error) {
      // FunctionsHttpError carries the function's JSON error body.
      let message = 'Could not delete that user. Try again.';
      try {
        const ctx = (error as { context?: Response }).context;
        if (ctx && typeof ctx.json === 'function') {
          const body = (await ctx.json()) as { error?: string };
          if (body?.error) message = body.error;
        }
      } catch {
        // keep the friendly fallback
      }
      return { error: message };
    }
    if (data && (data as { error?: string }).error) {
      return { error: (data as { error: string }).error };
    }
    return { ok: true };
  } catch (err) {
    return {
      error: friendlyError(err, 'Could not delete that user. Try again.'),
    };
  }
}

/** Admin-only: make another user an admin, or remove admin from them. */
export async function adminSetUserRole(
  userId: string,
  role: UserRole
): Promise<{ ok: true; role: UserRole } | { error: string }> {
  try {
    const { data, error } = await supabase.functions.invoke('admin-set-role', {
      body: { userId, role },
    });
    if (error) {
      let message = 'Could not change that user’s role. Try again.';
      try {
        const ctx = (error as { context?: Response }).context;
        if (ctx && typeof ctx.json === 'function') {
          const body = (await ctx.json()) as { error?: string };
          if (body?.error) message = body.error;
        }
      } catch {
        // keep the friendly fallback
      }
      return { error: message };
    }
    if (data && (data as { error?: string }).error) {
      return { error: (data as { error: string }).error };
    }
    return { ok: true, role };
  } catch (err) {
    return {
      error: friendlyError(err, 'Could not change that user’s role. Try again.'),
    };
  }
}

export async function importLocalVaultToSupabase(userId: string): Promise<{
  booksImported: number;
  notesImported: number;
  commandsImported: number;
}> {
  const localBooks = loadAndMigrateResearchBooks();
  let localCommands: CommandEntry[] = [];
  try {
    const raw = localStorage.getItem(COMMANDS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) localCommands = parsed;
    }
  } catch {
    localCommands = [];
  }

  let booksImported = 0;
  let notesImported = 0;
  let commandsImported = 0;

  for (const book of localBooks) {
    const newBookId = crypto.randomUUID();
    const { error: bookErr } = await supabase.from('books').insert({
      id: newBookId,
      user_id: userId,
      section: book.section,
      title: book.title,
      status: book.status,
      created_at: book.createdAt || new Date().toISOString(),
    });
    if (bookErr) throw bookErr;
    booksImported++;

    if (book.notes.length > 0) {
      const noteRows = book.notes.map((n) => ({
        id: crypto.randomUUID(),
        book_id: newBookId,
        user_id: userId,
        title: n.title,
        content: n.content,
        code: n.code ?? null,
        created_at: n.createdAt || new Date().toISOString(),
      }));
      const { error: notesErr } = await supabase.from('notes').insert(noteRows);
      if (notesErr) throw notesErr;
      notesImported += noteRows.length;
    }
  }

  if (localCommands.length > 0) {
    const cmdRows = localCommands.map((c) => ({
      id: crypto.randomUUID(),
      user_id: userId,
      os: c.os,
      command: c.command,
      notes: c.notes || '',
    }));
    const { error: cmdErr } = await supabase.from('commands').insert(cmdRows);
    if (cmdErr) throw cmdErr;
    commandsImported += cmdRows.length;
  }

  return { booksImported, notesImported, commandsImported };
}
