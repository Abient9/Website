import React, {
  useCallback,
  useEffect,
  useRef,
  useState,
} from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  Lock,
  User,
  ArrowRight,
  Eye,
  EyeOff,
  Check,
  Loader2,
} from 'lucide-react';
import { cn } from '../lib/utils';
import { LogoMark } from './Logo';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  HAS_ACCOUNT_FLAG,
  checkDisplayNameAvailable,
  createProfileForUser,
  passwordStrength,
  signInWithNameLegacy,
  signUpWithName,
  validateDisplayName,
  type UserProfile,
} from '../lib/vaultApi';

/* ------------------------------------------------------------------ */
/* Shared bits                                                         */
/* ------------------------------------------------------------------ */

const inputClass =
  'w-full pl-10 pr-3.5 py-2.5 rounded-xl bg-void-deep border border-accent/10 text-sm text-ink placeholder-faint-2 focus:outline-none focus:border-accent/70 focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_15%,transparent)] transition-colors transition-shadow';
const labelClass =
  'block text-xs font-mono uppercase tracking-wider text-muted-2 mb-1.5';
const errorClass = 'text-xs text-accent mt-1.5';
const primaryBtnClass =
  'w-full py-2.5 px-4 rounded-xl bg-accent hover:bg-accent disabled:opacity-50 disabled:cursor-not-allowed text-void text-sm font-semibold flex items-center justify-center gap-2 transition-colors shadow-lg shadow-accent/20';
const linkBtnClass =
  'text-accent hover:text-ink text-xs font-semibold transition-colors underline underline-offset-2';

function AuthShell({
  subtitle,
  children,
  leaving = false,
}: {
  subtitle: string;
  children: React.ReactNode;
  leaving?: boolean;
}) {
  const prefersReduced = useReducedMotion();

  // JITTER FIX (Job 2): the old shell used `items-center justify-center`,
  // so every height change re-centred the whole card (it visibly jumped up
  // and down on tab switch). The card is now anchored from the top, so
  // height changes grow downward only and the top edge never moves.
  return (
    <div className="min-h-screen text-ink flex items-start justify-center p-4 pt-[max(3.5vh,20px)] sm:pt-[max(5vh,28px)] relative overflow-hidden">
      {/* Ambient backdrop: grid + red/gold glows + faint logo watermark */}
      <div aria-hidden="true" className="pointer-events-none absolute inset-0">
        <div
          className="absolute inset-0 opacity-[0.07]"
          style={{
            backgroundImage:
              'linear-gradient(to right, rgba(255,255,255,0.6) 1px, transparent 1px), linear-gradient(to bottom, rgba(255,255,255,0.6) 1px, transparent 1px)',
            backgroundSize: '48px 48px',
            maskImage: 'radial-gradient(ellipse 75% 65% at 50% 38%, black 30%, transparent 78%)',
            WebkitMaskImage:
              'radial-gradient(ellipse 75% 65% at 50% 38%, black 30%, transparent 78%)',
          }}
        />
        <div
          className="absolute -top-48 left-1/2 h-[620px] w-[620px] -translate-x-1/2 rounded-full"
          style={{
            background:
              'radial-gradient(circle, color-mix(in srgb, var(--color-accent) 16%, transparent) 0%, color-mix(in srgb, var(--color-accent) 5%, transparent) 42%, transparent 68%)',
          }}
        />
        <div
          className="absolute -bottom-56 -left-32 h-[520px] w-[520px] rounded-full"
          style={{
            background:
              'radial-gradient(circle, color-mix(in srgb, var(--color-accent) 12%, transparent) 0%, transparent 65%)',
          }}
        />
        <div
          className="absolute -bottom-40 -right-24 h-[460px] w-[460px] rounded-full"
          style={{
            background:
              'radial-gradient(circle, color-mix(in srgb, var(--color-accent) 10%, transparent) 0%, transparent 65%)',
          }}
        />
        <LogoMark className="absolute left-1/2 top-[46%] h-[560px] w-[560px] -translate-x-1/2 -translate-y-1/2 text-white/[0.04]" />
      </div>
      <motion.div
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
        animate={
          leaving
            ? { opacity: 0, y: -16 }
            : prefersReduced
              ? { opacity: 1 }
              : { opacity: 1, y: 0 }
        }
        transition={{ duration: prefersReduced ? 0.2 : 0.4, ease: [0.16, 1, 0.3, 1] }}
        className="corner-ticks relative z-10 w-full max-w-md rounded-2xl border border-accent/10 bg-surface/90 p-5 shadow-[0_24px_80px_rgba(0,0,0,0.6)] backdrop-blur sm:p-6"
      >
        <motion.div
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.05, ease: [0.16, 1, 0.3, 1] }}
          className="flex flex-col items-center text-center mb-4"
        >
          <div className="w-11 h-11 rounded-xl bg-accent/10 border border-accent/30 flex items-center justify-center mb-3">
            <LogoMark className="w-6 h-6 text-accent" />
          </div>
          <h1 className="font-heading text-2xl font-bold tracking-tight text-ink">
            CYBER <span className="text-accent">VAULT</span>
          </h1>
          <p className="text-xs font-mono uppercase tracking-[0.2em] text-muted-2 mt-1.5">
            {subtitle}
          </p>
          <div aria-hidden="true" className="hairline-rule mt-4 w-full" />
          <p aria-hidden="true" className="mt-2.5 font-mono-tech text-[9px] uppercase tracking-[0.3em] text-faint">
            Node 001 // Operator access // Encrypted
          </p>
        </motion.div>
        <motion.div
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.35, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
        >
          {children}
        </motion.div>
      </motion.div>
    </div>
  );
}

/**
 * Measured-height expand/collapse: surrounding elements glide instead of
 * jumping when a field or notice appears/disappears. Height is animated
 * with motion (height:'auto') — the one place the brief explicitly asks
 * for it, overriding taste's no-height rule. Reduced motion: instant.
 */
function Expand({
  show,
  children,
  className,
}: {
  show: boolean;
  children: React.ReactNode;
  className?: string;
}) {
  const prefersReduced = useReducedMotion();
  if (prefersReduced) {
    return show ? <div className={className}>{children}</div> : null;
  }
  return (
    <AnimatePresence initial={false}>
      {show && (
        <motion.div
          key="expand"
          initial={{ height: 0, opacity: 0 }}
          animate={{ height: 'auto', opacity: 1 }}
          exit={{ height: 0, opacity: 0 }}
          transition={{ duration: 0.24, ease: [0.16, 1, 0.3, 1] }}
          className={cn('overflow-hidden', className)}
        >
          {children}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function FormError({ message }: { message: string | null }) {
  const prefersReduced = useReducedMotion();
  return (
    <AnimatePresence initial={false}>
      {message && (
        <motion.div
          key="form-error"
          role="alert"
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
          animate={{ opacity: 1, y: 0 }}
          exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: -6 }}
          transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
          className="text-xs text-accent bg-accent/10 border border-accent/30 rounded-lg px-3 py-2"
        >
          {message}
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function PasswordField({
  value,
  onChange,
  label = 'Password',
  autoComplete,
  placeholder = 'Minimum 8 characters',
  disabled,
  error,
  inputRef,
  className,
}: {
  value: string;
  onChange: (v: string) => void;
  label?: string;
  autoComplete: string;
  placeholder?: string;
  disabled?: boolean;
  error?: string | null;
  inputRef?: React.RefObject<HTMLInputElement | null>;
  className?: string;
}) {
  const [show, setShow] = useState(false);
  const prefersReduced = useReducedMotion();
  return (
    <div className={className}>
      <label className={labelClass}>{label}</label>
      <div className="relative group">
        <Lock className="w-4 h-4 text-muted-2 group-focus-within:text-accent transition-colors absolute left-3.5 top-1/2 -translate-y-1/2" />
        <input
          ref={inputRef}
          type={show ? 'text' : 'password'}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          autoComplete={autoComplete}
          disabled={disabled}
          className="w-full pl-10 pr-10 py-2.5 rounded-xl bg-void-deep border border-accent/10 text-sm text-ink placeholder-faint-2 focus:outline-none focus:border-accent/70 focus:shadow-[0_0_0_3px_color-mix(in_srgb,var(--color-accent)_15%,transparent)] transition-colors transition-shadow"
        />
        <button
          type="button"
          onClick={() => setShow((v) => !v)}
          aria-label={show ? 'Hide password' : 'Show password'}
          disabled={disabled}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-muted-2 hover:text-ink transition-colors"
        >
          <AnimatePresence mode="wait" initial={false}>
            <motion.span
              key={show ? 'hide' : 'show'}
              initial={prefersReduced ? { opacity: 0 } : { opacity: 0, rotate: -30, scale: 0.8 }}
              animate={{ opacity: 1, rotate: 0, scale: 1 }}
              exit={prefersReduced ? { opacity: 0 } : { opacity: 0, rotate: 30, scale: 0.8 }}
              transition={{ duration: 0.15, ease: [0.16, 1, 0.3, 1] }}
              className="flex"
            >
              {show ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
            </motion.span>
          </AnimatePresence>
        </button>
      </div>
      {error && <p className={errorClass}>{error}</p>}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* ChooseDisplayNameScreen — logged-in user with no profile/name       */
/* ------------------------------------------------------------------ */

export function ChooseDisplayNameScreen({
  userId,
  onDone,
  onLogout,
}: {
  userId: string;
  onDone: (profile: UserProfile) => void;
  onLogout?: () => void;
}) {
  const [name, setName] = useState('');
  const [availability, setAvailability] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'unknown'
  >('idle');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const trimmed = name.trim();
    if (validateDisplayName(trimmed)) {
      setAvailability('idle');
      return;
    }
    setAvailability('checking');
    const timer = setTimeout(async () => {
      const free = await checkDisplayNameAvailable(trimmed);
      // null = check failed: show "unknown", never "taken".
      setAvailability(free === null ? 'unknown' : free ? 'available' : 'taken');
    }, 400);
    return () => clearTimeout(timer);
  }, [name]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    const nameError = validateDisplayName(name);
    if (nameError) {
      setError(nameError);
      return;
    }
    if (availability === 'taken') {
      setError('That name is taken');
      return;
    }
    setError(null);
    setBusy(true);
    const res = await createProfileForUser(userId, name.trim());
    setBusy(false);
    if ('error' in res) {
      setError(res.error);
      return;
    }
    onDone(res);
  };

  return (
    <AuthShell subtitle="Choose your display name">
      <form onSubmit={handleSave} className="space-y-4">
        <p className="text-sm text-muted-2 text-center">
          You&apos;re logged in — pick the name other researchers will see.
        </p>
        <div>
          <label className={labelClass}>Display name</label>
          <div className="relative">
            <User className="w-4 h-4 text-muted-2 absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. ZeroCool"
              autoComplete="username"
              autoFocus
              disabled={busy}
              maxLength={24}
              className={inputClass}
            />
          </div>
          {availability === 'taken' && (
            <p className={errorClass}>That name is taken</p>
          )}
          {availability === 'available' && (
            <p className="text-xs text-emerald-400 mt-1.5 flex items-center gap-1">
              <Check className="w-3.5 h-3.5" /> Name is available
            </p>
          )}
          {availability === 'unknown' && (
            <p className="text-xs text-muted-2 mt-1.5">
              Couldn&apos;t check this name right now — you can still try saving it.
            </p>
          )}
          {availability === 'checking' && (
            <p className="text-xs text-muted-2 mt-1.5">Checking…</p>
          )}
        </div>

        <FormError message={error} />

        <button type="submit" disabled={busy || !name.trim()} className={primaryBtnClass}>
          {busy ? 'Saving…' : 'Save display name'}
          {!busy && <ArrowRight className="w-4 h-4" />}
        </button>

        {onLogout && (
          <button
            type="button"
            onClick={onLogout}
            disabled={busy}
            className="w-full text-center text-sm text-muted-2 underline-offset-4 transition-colors hover:text-ink hover:underline disabled:opacity-50"
          >
            Log out — back to login
          </button>
        )}
      </form>
    </AuthShell>
  );
}

/* ------------------------------------------------------------------ */
/* AuthScreen — name + password only. No email, no code, no link.      */
/* ------------------------------------------------------------------ */

interface AuthScreenProps {
  onAuthenticated: (profile: UserProfile) => void;
}

export function AuthScreen({ onAuthenticated }: AuthScreenProps) {
  const prefersReduced = useReducedMotion();
  const [mode, setMode] = useState<'login' | 'signup'>(() =>
    typeof window !== 'undefined' && localStorage.getItem(HAS_ACCOUNT_FLAG)
      ? 'login'
      : 'signup'
  );
  // Direction of the last tab switch (login=0, signup=1) for the slide.
  const [direction, setDirection] = useState(1);
  // Submit lifecycle: busy = working, success = check drawn, then leave.
  const [success, setSuccess] = useState(false);
  const [leaving, setLeaving] = useState(false);
  // Single-shake error feedback: which field, and a nonce to retrigger.
  const [shakeField, setShakeField] = useState<string | null>(null);
  const [shakeNonce, setShakeNonce] = useState(0);

  const [name, setName] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState<{
    name?: string;
    password?: string;
  }>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Display-name availability (signup tab).
  const [availability, setAvailability] = useState<
    'idle' | 'checking' | 'available' | 'taken' | 'unknown'
  >('idle');

  // Logged in but no profile yet.
  const [pendingUserId, setPendingUserId] = useState<string | null>(null);

  const nameRef = useRef<HTMLInputElement | null>(null);
  const passwordRef = useRef<HTMLInputElement | null>(null);
  // Guards the debounced check so a slow reply for an older name cannot
  // overwrite the result for the name currently typed.
  const nameCheckId = useRef(0);

  /* Live debounced availability check for the signup display name. */
  useEffect(() => {
    if (mode !== 'signup') return;
    const trimmed = name.trim();
    if (validateDisplayName(trimmed)) {
      setAvailability('idle');
      return;
    }
    setAvailability('checking');
    const checkId = ++nameCheckId.current;
    const timer = setTimeout(async () => {
      const free = await checkDisplayNameAvailable(trimmed);
      if (nameCheckId.current !== checkId) return;
      // null = check failed: show "unknown", never "taken".
      setAvailability(free === null ? 'unknown' : free ? 'available' : 'taken');
    }, 400);
    return () => clearTimeout(timer);
  }, [name, mode]);

  const focusFirstEmpty = useCallback((nextMode: 'login' | 'signup') => {
    // Wait for the tab switch (exit ~280ms) to render before focusing.
    setTimeout(() => {
      if (!nameRef.current?.value) nameRef.current?.focus();
      else passwordRef.current?.focus();
    }, 300);
    void nextMode;
  }, []);

  const switchMode = (next: 'login' | 'signup') => {
    if (next === mode) return;
    setDirection(next === 'signup' ? 1 : -1);
    setMode(next);
    // The typed name carries over between tabs; only errors reset.
    setFieldErrors({});
    setFormError(null);
    focusFirstEmpty(next);
  };

  /** Success exit: draw the check, then fade the card up and out while
      the site fades in (App mounts the site as AuthScreen unmounts). */
  const finishAuth = useCallback(
    (profile: UserProfile) => {
      setSuccess(true);
      setLeaving(true);
      window.setTimeout(() => onAuthenticated(profile), 380);
    },
    [onAuthenticated]
  );

  /** Shake one field once (8px, 300ms) and focus it. */
  const shakeAndFocus = useCallback((field: 'name' | 'password') => {
    setShakeField(field);
    setShakeNonce((n) => n + 1);
    window.setTimeout(() => {
      if (field === 'name') nameRef.current?.focus();
      else passwordRef.current?.focus();
    }, 60);
  }, []);

  const shakeClass = (field: string) =>
    shakeField === field ? 'animate-shake' : undefined;
  const shakeKey = (field: string) =>
    shakeField === field ? `${field}-${shakeNonce}` : field;

  /** Resolve the signed-in user id, then show the choose-name screen. */
  const handleNeedsProfile = async () => {
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      setPendingUserId(user.id);
    } else {
      setFormError('Something went wrong. Please log in again.');
    }
  };

  /* ------------------------------ Log in ------------------------------ */

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: typeof fieldErrors = {};
    const nameError = validateDisplayName(name);
    if (nameError) errors.name = nameError;
    if (!password) errors.password = 'Enter your password';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      shakeAndFocus((Object.keys(errors)[0] ?? 'name') as 'name' | 'password');
      return;
    }

    setFormError(null);
    setBusy(true);
    const res = await signInWithNameLegacy(name, password);
    setBusy(false);

    if ('error' in res) {
      if (res.needsProfile) {
        await handleNeedsProfile();
        return;
      }
      // Identical message for a wrong password and an unregistered name.
      setFormError(res.error || 'Wrong name or password.');
      return;
    }

    if (!res.profile.name) {
      await handleNeedsProfile();
      return;
    }
    finishAuth(res.profile);
  };

  /* --------------------------- Create account -------------------------- */

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    const errors: typeof fieldErrors = {};
    const nameError = validateDisplayName(name);
    if (nameError) errors.name = nameError;
    else if (availability === 'taken') errors.name = 'That name is taken';
    if (password.length < 8) errors.password = 'Password must be at least 8 characters';
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      shakeAndFocus((Object.keys(errors)[0] ?? 'name') as 'name' | 'password');
      return;
    }

    setFormError(null);
    setBusy(true);
    const res = await signUpWithName(name.trim(), password);
    setBusy(false);

    if ('error' in res) {
      setFormError(res.error);
      return;
    }
    if (!res.profile.name) {
      // The profile row has not landed yet.
      setPendingUserId(res.profile.id);
      return;
    }
    finishAuth(res.profile);
  };

  /* ------------------------- No profile yet ---------------------------- */

  if (pendingUserId) {
    return (
      <ChooseDisplayNameScreen
        userId={pendingUserId}
        onDone={(profile) => onAuthenticated(profile)}
      />
    );
  }

  const strength = passwordStrength(password);
  const strengthPct = Math.round((strength.score / 5) * 100);
  const strengthColor =
    strength.score <= 1
      ? 'var(--color-accent)'
      : strength.score <= 3
        ? 'var(--color-accent)'
        : '#22C55E';

  /* ------------------------------ Main auth ---------------------------- */

  return (
    <AuthShell
      leaving={leaving}
      subtitle={
        mode === 'login' ? 'Operator Authentication' : 'Create Operator Account'
      }
    >
      {/* Mode Switch */}
      {import.meta.env.DEV && !isSupabaseConfigured && (
        <div
          role="alert"
          className="text-xs text-amber-300 bg-amber-500/10 border border-amber-500/30 rounded-lg px-3 py-2 mb-5"
        >
          Supabase isn&apos;t configured in this build — check
          VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY in .env. Sign-up
          can&apos;t work until they are set.
        </div>
      )}
      {/* Gliding active pill (shared layoutId + spring); the label never moves. */}
      <div
        role="tablist"
        aria-label="Account mode"
        className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-void-deep border border-accent/5 mb-4"
      >
        {(
          [
            { id: 'login', label: 'Log in' },
            { id: 'signup', label: 'Create account' },
          ] as const
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={mode === tab.id}
            disabled={busy || success}
            onClick={() => switchMode(tab.id)}
            className={`relative py-2 text-xs font-semibold rounded-lg transition-colors ${
              mode === tab.id ? 'text-void' : 'text-muted-2 hover:text-ink'
            }`}
          >
            {mode === tab.id && (
              <motion.span
                layoutId="auth-mode-pill"
                transition={
                  prefersReduced
                    ? { duration: 0.1 }
                    : { type: 'spring', stiffness: 460, damping: 32, mass: 0.65 }
                }
                className="absolute inset-0 rounded-lg bg-accent shadow-sm"
              />
            )}
            <span className="relative z-10">{tab.label}</span>
          </button>
        ))}
      </div>

      <AnimatePresence mode="wait" initial={false}>
      <motion.form
        key={mode}
        onSubmit={mode === 'login' ? handleLogin : handleSignup}
        className="space-y-3"
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, x: 18 * direction }}
        animate={{ opacity: 1, x: 0 }}
        exit={prefersReduced ? { opacity: 0 } : { opacity: 0, x: -18 * direction }}
        transition={{ duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
      >
        <motion.div
          key={shakeKey('name')}
          className={shakeClass('name')}
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
        >
          <label className={labelClass}>Display name</label>
          <div className="relative group">
            <User className="w-4 h-4 text-muted-2 group-focus-within:text-accent transition-colors absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              ref={nameRef}
              type="text"
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                setFieldErrors((prev) => ({ ...prev, name: undefined }));
              }}
              placeholder="e.g. ZeroCool"
              autoComplete="username"
              onKeyDown={(e) => {
                if (e.key === 'Enter') {
                  e.preventDefault();
                  passwordRef.current?.focus();
                }
              }}
              disabled={busy}
              maxLength={24}
              className={inputClass}
            />
          </div>
          {/* One reserved line: the message swaps in place, the card never jumps. */}
          <div aria-live="polite" className="min-h-[18px]">
            <AnimatePresence mode="wait" initial={false}>
              <motion.p
                key={
                  fieldErrors.name
                    ? 'error'
                    : mode === 'signup'
                      ? availability === 'idle'
                        ? 'idle'
                        : availability
                      : 'login-idle'
                }
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.15 }}
                className={
                  fieldErrors.name || availability === 'taken'
                    ? errorClass
                    : availability === 'available'
                      ? 'text-xs text-emerald-400 mt-1.5 flex items-center gap-1'
                      : 'text-xs text-muted-2 mt-1.5'
                }
              >
                {fieldErrors.name ? (
                  fieldErrors.name
                ) : mode === 'signup' && availability === 'taken' ? (
                  'That name is taken'
                ) : mode === 'signup' && availability === 'available' ? (
                  <>
                    <Check className="w-3.5 h-3.5" /> Name is available
                  </>
                ) : mode === 'signup' && availability === 'unknown' ? (
                  'Couldn’t check this name right now — you can still try creating the account.'
                ) : mode === 'signup' && availability === 'checking' ? (
                  'Checking…'
                ) : (
                  '\u00a0'
                )}
              </motion.p>
            </AnimatePresence>
          </div>
        </motion.div>

        <motion.div
          key={shakeKey('password')}
          className={shakeClass('password')}
          initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.25, delay: 0.1, ease: [0.16, 1, 0.3, 1] }}
        >
          <PasswordField
            value={password}
            onChange={(v) => {
              setPassword(v);
              setFieldErrors((prev) => ({ ...prev, password: undefined }));
            }}
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            placeholder={
              mode === 'signup' ? 'Minimum 8 characters' : 'Your password'
            }
            disabled={busy}
            error={fieldErrors.password}
            inputRef={passwordRef}
          />
        </motion.div>

        <Expand show={mode === 'signup' && password.length > 0}>
          <div>
            <div className="h-1.5 rounded-full bg-ink/10 overflow-hidden">
              <motion.div
                className="h-full rounded-full"
                animate={{ width: `${strengthPct}%`, backgroundColor: strengthColor }}
                transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
              />
            </div>
            <p className="text-xs text-muted-2 mt-1.5">
              Password strength:{' '}
              <span className="text-ink">{strength.label}</span>
            </p>
          </div>
        </Expand>

        <Expand show={mode === 'signup'}>
          <p className="text-[11px] leading-relaxed text-muted-2 bg-white/[0.03] border border-accent/5 rounded-lg px-3 py-1.5">
            Research is visible to others unless you turn it off in Profile.
          </p>
        </Expand>

        <FormError message={formError} />

        <motion.button
          type="submit"
          disabled={busy || success}
          whileTap={prefersReduced ? undefined : { scale: 0.97 }}
          className={primaryBtnClass}
        >
          {success ? (
            <>
              <motion.svg
                viewBox="0 0 24 24"
                className="w-4 h-4"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.5"
                strokeLinecap="round"
                strokeLinejoin="round"
                aria-hidden="true"
              >
                <motion.path
                  d="M5 12.5l4.5 4.5L19 7"
                  initial={{ pathLength: 0 }}
                  animate={{ pathLength: 1 }}
                  transition={{ duration: 0.3, ease: 'easeOut' }}
                />
              </motion.svg>
              <span>Done</span>
            </>
          ) : busy ? (
            <>
              <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
              <span>{mode === 'signup' ? 'Creating account…' : 'Logging in…'}</span>
            </>
          ) : (
            <>
              <span>{mode === 'signup' ? 'Create account' : 'Log in'}</span>
              <ArrowRight className="w-4 h-4" />
            </>
          )}
        </motion.button>
      </motion.form>
      </AnimatePresence>

      {/* Bottom links */}
      <div className="mt-4 text-center space-y-2">
        {mode === 'login' ? (
          <p className="text-xs text-muted-2">
            Haven&apos;t registered yet?{' '}
            <button
              type="button"
              disabled={busy}
              onClick={() => switchMode('signup')}
              className={linkBtnClass}
            >
              Create an account
            </button>
          </p>
        ) : (
          <p className="text-xs text-muted-2">
            Already registered?{' '}
            <button
              type="button"
              disabled={busy}
              onClick={() => switchMode('login')}
              className={linkBtnClass}
            >
              Log in
            </button>
          </p>
        )}
      </div>
    </AuthShell>
  );
}

export default AuthScreen;
