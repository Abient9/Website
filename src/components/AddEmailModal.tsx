import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { motion, useReducedMotion } from 'motion/react';
import { ArrowLeft, Loader2, Mail, ShieldCheck, X } from 'lucide-react';
import {
  normalizeEmail,
  requestEmailChange,
  validateEmail,
  verifyEmailChangeCode,
} from '../lib/vaultApi';

/* ------------------------------------------------------------------ */
/* Six single-digit code boxes                                         */
/* ------------------------------------------------------------------ */

function OtpCodeInput({
  value,
  onChange,
  disabled,
  autoFocus,
}: {
  value: string[];
  onChange: (next: string[]) => void;
  disabled?: boolean;
  autoFocus?: boolean;
}) {
  const inputRefs = useRef<Array<HTMLInputElement | null>>([]);

  const focusBox = (index: number) => {
    const clamped = Math.max(0, Math.min(5, index));
    inputRefs.current[clamped]?.focus();
    inputRefs.current[clamped]?.select();
  };

  const handleChange = (index: number, raw: string) => {
    const digit = raw.replace(/\D/g, '').slice(-1);
    const next = [...value];
    next[index] = digit;
    onChange(next);
    if (digit && index < 5) focusBox(index + 1);
  };

  const handleKeyDown = (index: number, e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace') {
      e.preventDefault();
      const next = [...value];
      if (next[index]) {
        next[index] = '';
        onChange(next);
      } else if (index > 0) {
        next[index - 1] = '';
        onChange(next);
        focusBox(index - 1);
      }
    } else if (e.key === 'ArrowLeft' && index > 0) {
      e.preventDefault();
      focusBox(index - 1);
    } else if (e.key === 'ArrowRight' && index < 5) {
      e.preventDefault();
      focusBox(index + 1);
    }
  };

  const handlePaste = (e: React.ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const digits = e.clipboardData.getData('text').replace(/\D/g, '').slice(0, 6);
    if (!digits) return;
    const next = [...value];
    for (let i = 0; i < digits.length; i++) next[i] = digits[i];
    onChange(next);
    focusBox(Math.min(digits.length, 5));
  };

  return (
    <div className="flex justify-between gap-2" role="group" aria-label="Verification code">
      {value.map((digit, i) => (
        <input
          key={i}
          ref={(el) => {
            inputRefs.current[i] = el;
          }}
          type="text"
          inputMode="numeric"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          autoFocus={autoFocus && i === 0}
          maxLength={1}
          value={digit}
          disabled={disabled}
          aria-label={`Digit ${i + 1} of 6`}
          onChange={(e) => handleChange(i, e.target.value)}
          onKeyDown={(e) => handleKeyDown(i, e)}
          onPaste={handlePaste}
          onFocus={(e) => e.target.select()}
          className="h-12 w-full rounded-xl border border-[#50E8F4]/10 bg-[#001619] text-center font-mono-tech text-lg font-semibold text-[#C7F8FE] transition-colors focus:border-[#50E8F4]/60 focus:outline-none disabled:opacity-50"
        />
      ))}
    </div>
  );
}

/* ------------------------------------------------------------------ */
/* Modal                                                               */
/* ------------------------------------------------------------------ */

interface AddEmailModalProps {
  open: boolean;
  onClose: () => void;
  onDone: () => void;
}

export function AddEmailModal({ open, onClose, onDone }: AddEmailModalProps) {
  const prefersReduced = useReducedMotion();
  const emailInputRef = useRef<HTMLInputElement>(null);

  const [step, setStep] = useState<'email' | 'code'>('email');
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | null>(null);
  const [code, setCode] = useState<string[]>(['', '', '', '', '', '']);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [resendIn, setResendIn] = useState(0);

  /* Reset whenever the modal is opened. */
  useEffect(() => {
    if (!open) return;
    setStep('email');
    setEmail('');
    setEmailError(null);
    setCode(['', '', '', '', '', '']);
    setError(null);
    setInfo(null);
    setBusy(false);
    setResendBusy(false);
    setResendIn(0);
    window.setTimeout(() => emailInputRef.current?.focus(), 60);
  }, [open]);

  /* Escape to close + lock body scroll while open. */
  useEffect(() => {
    if (!open) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  /* 60s resend countdown. */
  useEffect(() => {
    if (resendIn <= 0) return;
    const timer = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [resendIn]);

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const validationError = validateEmail(email);
    if (validationError) {
      setEmailError(validationError);
      return;
    }
    setEmailError(null);
    setError(null);
    setBusy(true);
    const res = await requestEmailChange(normalizeEmail(email));
    setBusy(false);
    if ('error' in res) {
      setError(res.error);
      return;
    }
    if (!res.needsVerification) {
      onDone();
      return;
    }
    setStep('code');
    setResendIn(60);
    setInfo(`We sent a 6-digit code to ${normalizeEmail(email)}.`);
  };

  const handleCodeSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const token = code.join('');
    if (token.length !== 6) return;
    setError(null);
    setBusy(true);
    const res = await verifyEmailChangeCode(normalizeEmail(email), token);
    setBusy(false);
    if ('error' in res) {
      setError(res.error);
      return;
    }
    onDone();
  };

  const handleResend = async () => {
    if (resendIn > 0 || resendBusy) return;
    setError(null);
    setInfo(null);
    setResendBusy(true);
    const res = await requestEmailChange(normalizeEmail(email));
    setResendBusy(false);
    if ('error' in res) {
      setError(res.error);
      return;
    }
    setResendIn(60);
    setInfo(`We sent a new code to ${normalizeEmail(email)}.`);
  };

  const handleUseDifferentEmail = () => {
    setStep('email');
    setCode(['', '', '', '', '', '']);
    setError(null);
    setInfo(null);
    setResendIn(0);
    window.setTimeout(() => emailInputRef.current?.focus(), 60);
  };

  if (!open || typeof document === 'undefined') return null;

  const codeComplete = code.join('').length === 6;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-email-modal-title"
    >
      <motion.div
        initial={{ opacity: 0 }}
        animate={{ opacity: 1 }}
        transition={{ duration: 0.16 }}
        onClick={onClose}
        className="fixed inset-0 bg-black/80"
      />

      <motion.div
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, scale: 0.95, y: 8 }}
        animate={prefersReduced ? { opacity: 1 } : { opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
        className="relative z-10 w-full max-w-md rounded-3xl border border-[#50E8F4]/15 bg-[#001619] p-6 shadow-2xl sm:p-7"
      >
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <span className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#50E8F4]/40 bg-[#50E8F4]/15 text-[#50E8F4]">
              <Mail className="h-4 w-4" aria-hidden="true" />
            </span>
            <div>
              <span className="block font-mono-tech text-[10px] tracking-[0.08em] text-[#50E8F4]">
                Account security
              </span>
              <h3 id="add-email-modal-title" className="font-display text-lg font-semibold text-[#C7F8FE]">
                {step === 'email' ? 'Add an email address' : 'Check your inbox'}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="btn-tactile rounded-full p-1.5 text-[#8FB8C4] hover:bg-[#C7F8FE]/5 hover:text-[#C7F8FE]"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {step === 'email' ? (
          <form onSubmit={(e) => void handleEmailSubmit(e)} className="mt-5">
            <p className="text-sm leading-relaxed text-[#8FB8C4]">
              Add a real email address to your account so you can recover it and keep it secure.
              If email confirmation is on, we’ll send you a code to confirm it.
            </p>
            <label
              htmlFor="add-email-input"
              className="mb-1.5 mt-4 block font-mono-tech text-[11px] uppercase tracking-[0.08em] text-[#8FB8C4]"
            >
              Email address
            </label>
            <input
              id="add-email-input"
              ref={emailInputRef}
              type="email"
              value={email}
              onChange={(e) => {
                setEmail(e.target.value);
                setEmailError(null);
              }}
              placeholder="you@example.com"
              autoComplete="email"
              disabled={busy}
              className="w-full rounded-xl border border-[#50E8F4]/10 bg-[#001619] px-3.5 py-2.5 text-sm text-[#C7F8FE] placeholder-[#4E7684] transition-colors focus:border-[#50E8F4]/60 focus:outline-none disabled:opacity-50"
            />
            {emailError && (
              <p role="alert" className="mt-1.5 text-xs text-[#50E8F4]">
                {emailError}
              </p>
            )}
            {error && (
              <p role="alert" className="mt-3 rounded-lg border border-[#50E8F4]/30 bg-[#50E8F4]/10 px-3 py-2 text-xs text-[#50E8F4]">
                {error}
              </p>
            )}
            <button
              type="submit"
              disabled={busy || !email.trim()}
              className="btn-tactile mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#50E8F4] px-4 py-2.5 text-sm font-semibold text-[#001619] hover:bg-[#50E8F4] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {busy ? 'Sending…' : 'Send confirmation code'}
            </button>
          </form>
        ) : (
          <form onSubmit={(e) => void handleCodeSubmit(e)} className="mt-5">
            <p className="flex items-start gap-2 text-sm leading-relaxed text-[#8FB8C4]">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-[#50E8F4]" aria-hidden="true" />
              <span>
                Enter the 6-digit code we sent to{' '}
                <span className="break-all font-medium text-[#C7F8FE]">{normalizeEmail(email)}</span>.
              </span>
            </p>

            <div className="mt-4">
              <OtpCodeInput value={code} onChange={setCode} disabled={busy} autoFocus />
            </div>

            {info && (
              <p role="status" className="mt-3 rounded-lg border border-[#50E8F4]/10 bg-white/[0.03] px-3 py-2 text-xs text-[#8FB8C4]">
                {info}
              </p>
            )}
            {error && (
              <p role="alert" className="mt-3 rounded-lg border border-[#50E8F4]/30 bg-[#50E8F4]/10 px-3 py-2 text-xs text-[#50E8F4]">
                {error}
              </p>
            )}

            <button
              type="submit"
              disabled={busy || !codeComplete}
              className="btn-tactile mt-5 flex w-full items-center justify-center gap-2 rounded-xl bg-[#50E8F4] px-4 py-2.5 text-sm font-semibold text-[#001619] hover:bg-[#50E8F4] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {busy && <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />}
              {busy ? 'Verifying…' : 'Verify email'}
            </button>

            <div className="mt-4 flex items-center justify-between gap-2 text-xs">
              <button
                type="button"
                onClick={handleUseDifferentEmail}
                disabled={busy}
                className="btn-tactile inline-flex items-center gap-1.5 text-[#8FB8C4] hover:text-[#C7F8FE] disabled:opacity-50"
              >
                <ArrowLeft className="h-3.5 w-3.5" aria-hidden="true" />
                Use a different email
              </button>
              <button
                type="button"
                onClick={() => void handleResend()}
                disabled={busy || resendBusy || resendIn > 0}
                className="btn-tactile text-[#8FB8C4] hover:text-[#C7F8FE] disabled:cursor-not-allowed disabled:opacity-50"
              >
                {resendBusy
                  ? 'Sending…'
                  : resendIn > 0
                    ? `Send the code again (${resendIn}s)`
                    : 'Send the code again'}
              </button>
            </div>
          </form>
        )}
      </motion.div>
    </div>,
    document.body,
  );
}
