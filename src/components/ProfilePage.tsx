import { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import {
  AlertTriangle,
  BadgeCheck,
  BookOpen,
  Camera,
  Check,
  Download,
  FileText,
  Globe,
  KeyRound,
  Link2,
  Loader2,
  LogOut,
  Mail,
  MapPin,
  ShieldAlert,
  Terminal,
  Trash2,
  X,
} from 'lucide-react';
import {
  changePassword,
  checkDisplayNameAvailable,
  deleteMyAccount,
  exportMyData,
  isLegacyEmail,
  passwordStrength,
  removeAvatar,
  signOutAllDevices,
  updateProfile,
  uploadAvatar,
  validateDisplayName,
  validateHttpsUrl,
  type ProfileLinks,
  type UserProfile,
} from '../lib/vaultApi';
import { AddEmailModal } from './AddEmailModal';
import { AvatarEditor } from './AvatarEditor';

/* ------------------------------------------------------------------ */
/* Avatar                                                              */
/* ------------------------------------------------------------------ */

const AVATAR_PALETTE = [
  { bg: 'rgba(80,232,244,0.20)', text: '#50E8F4', border: 'rgba(80,232,244,0.40)' },
  { bg: 'rgba(80,232,244,0.14)', text: '#C7F8FE', border: 'rgba(80,232,244,0.32)' },
  { bg: 'rgba(80,232,244,0.24)', text: '#C7F8FE', border: 'rgba(80,232,244,0.42)' },
  { bg: 'rgba(80,232,244,0.28)', text: '#C7F8FE', border: 'rgba(80,232,244,0.42)' },
  { bg: 'rgba(80,232,244,0.18)', text: '#50E8F4', border: 'rgba(80,232,244,0.36)' },
  { bg: 'rgba(255,255,255,0.07)', text: '#C7F8FE', border: 'rgba(255,255,255,0.14)' },
] as const;

function avatarTone(name: string) {
  let hash = 0;
  for (let i = 0; i < name.length; i++) {
    hash = (hash * 31 + name.charCodeAt(i)) >>> 0;
  }
  return AVATAR_PALETTE[hash % AVATAR_PALETTE.length];
}

export function UserAvatar({
  profile,
  size = 40,
  className = '',
}: {
  profile: { name: string; avatarUrl?: string | null };
  size?: number;
  className?: string;
}) {
  const tone = avatarTone(profile.name || '?');
  const initial = (profile.name || '?').charAt(0).toUpperCase();
  return (
    <span
      aria-hidden="true"
      className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-full ${className}`}
      style={{
        width: size,
        height: size,
        backgroundColor: tone.bg,
        border: `1px solid ${tone.border}`,
        color: tone.text,
        fontSize: Math.max(12, Math.round(size * 0.42)),
      }}
    >
      {profile.avatarUrl ? (
        <img
          src={profile.avatarUrl}
          alt=""
          className="h-full w-full object-cover"
          loading="lazy"
        />
      ) : (
        <span className="font-display font-bold leading-none">{initial}</span>
      )}
    </span>
  );
}

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const ACCEPTED_AVATAR_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_AVATAR_BYTES = 2 * 1024 * 1024;

const LINK_FIELDS = [
  { key: 'github', label: 'GitHub', placeholder: 'https://github.com/yourname', icon: Link2 },
  { key: 'tryhackme', label: 'TryHackMe', placeholder: 'https://tryhackme.com/p/yourname', icon: Link2 },
  { key: 'hackthebox', label: 'Hack The Box', placeholder: 'https://app.hackthebox.com/profile/...', icon: Link2 },
  { key: 'website', label: 'Website', placeholder: 'https://your-site.com', icon: Globe },
] as const;

type LinkKey = (typeof LINK_FIELDS)[number]['key'];

const inputClass =
  'w-full rounded-xl border border-[#50E8F4]/10 bg-[#001619] px-3.5 py-2.5 text-sm text-[#C7F8FE] placeholder-[#4E7684] transition-colors focus:border-[#50E8F4]/60 focus:outline-none disabled:opacity-50';
const labelClass =
  'mb-1.5 block font-mono-tech text-[11px] uppercase tracking-[0.08em] text-[#8FB8C4]';
const errorClass = 'mt-1.5 text-xs text-[#50E8F4]';

function formatJoinedDate(createdAt: string): string {
  const d = new Date(createdAt);
  if (Number.isNaN(d.getTime())) return '';
  return d.toLocaleDateString('en-US', {
    month: 'long',
    day: 'numeric',
    year: 'numeric',
  });
}

function profileSnapshot(p: UserProfile) {
  return JSON.stringify({
    name: p.name,
    bio: p.bio ?? '',
    location: p.location ?? '',
    avatarUrl: p.avatarUrl ?? null,
    isPublic: p.isPublic ?? true,
    links: p.links ?? {},
  });
}

/* ------------------------------------------------------------------ */
/* Profile page                                                        */
/* ------------------------------------------------------------------ */

interface ProfilePageProps {
  profile: UserProfile;
  counts: { books: number; notes: number; commands: number };
  onProfileUpdated: (p: UserProfile) => void;
  onLogout: () => void;
}

export function ProfilePage({ profile, counts, onProfileUpdated, onLogout }: ProfilePageProps) {
  const prefersReduced = useReducedMotion();

  /* ---- Edit-profile draft ---- */
  const [name, setName] = useState(profile.name);
  const [bio, setBio] = useState(profile.bio ?? '');
  const [location, setLocation] = useState(profile.location ?? '');
  const [links, setLinks] = useState<ProfileLinks>({
    github: profile.links?.github ?? '',
    tryhackme: profile.links?.tryhackme ?? '',
    hackthebox: profile.links?.hackthebox ?? '',
    website: profile.links?.website ?? '',
  });
  const [nameError, setNameError] = useState<string | null>(null);
  const [nameStatus, setNameStatus] = useState<'idle' | 'checking' | 'available' | 'taken' | 'unknown'>('idle');
  const [linkErrors, setLinkErrors] = useState<Partial<Record<LinkKey, string>>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  /* ---- Avatar ---- */
  const [avatarError, setAvatarError] = useState<string | null>(null);
  const [avatarBusy, setAvatarBusy] = useState(false);
  const [editorFile, setEditorFile] = useState<File | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  /* ---- Privacy ---- */
  const [isPublic, setIsPublic] = useState(profile.isPublic ?? true);
  const [privacyBusy, setPrivacyBusy] = useState(false);
  const [privacyError, setPrivacyError] = useState<string | null>(null);

  /* ---- Account ---- */
  // Only used by the change-email section, which is hidden for name
  // accounts (no real email); kept for accounts with a real email.
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [signOutArmed, setSignOutArmed] = useState(false);
  const [signOutError, setSignOutError] = useState<string | null>(null);
  const [signOutBusy, setSignOutBusy] = useState(false);

  /* ---- Data ---- */
  const [exportBusy, setExportBusy] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  /* ---- Toast ---- */
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const signOutTimerRef = useRef<number | null>(null);

  const showToast = (message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3500);
  };

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
      if (signOutTimerRef.current) window.clearTimeout(signOutTimerRef.current);
    };
  }, []);

  /* Keep the draft in sync when the profile prop itself changes
     (e.g. after a save elsewhere), without wiping in-progress edits
     when the parent re-renders with the same values. */
  const lastSyncedRef = useRef(profileSnapshot(profile));
  useEffect(() => {
    const snapshot = profileSnapshot(profile);
    if (snapshot === lastSyncedRef.current) return;
    lastSyncedRef.current = snapshot;
    setName(profile.name);
    setBio(profile.bio ?? '');
    setLocation(profile.location ?? '');
    setLinks({
      github: profile.links?.github ?? '',
      tryhackme: profile.links?.tryhackme ?? '',
      hackthebox: profile.links?.hackthebox ?? '',
      website: profile.links?.website ?? '',
    });
    setIsPublic(profile.isPublic ?? true);
    setNameStatus('idle');
    setNameError(null);
    setLinkErrors({});
  }, [profile]);

  /* ---- Live, debounced display-name availability ---- */
  useEffect(() => {
    const trimmed = name.trim();
    const validationError = validateDisplayName(name);
    setNameError(validationError);
    if (validationError || trimmed === profile.name) {
      setNameStatus('idle');
      return;
    }
    setNameStatus('checking');
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      const available = await checkDisplayNameAvailable(trimmed);
      // null = check failed: "unknown", never "taken".
      if (!cancelled)
        setNameStatus(available === null ? 'unknown' : available ? 'available' : 'taken');
    }, 400);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [name, profile.name]);

  const trimmedLinks = useMemo<ProfileLinks>(
    () => ({
      github: (links.github ?? '').trim(),
      tryhackme: (links.tryhackme ?? '').trim(),
      hackthebox: (links.hackthebox ?? '').trim(),
      website: (links.website ?? '').trim(),
    }),
    [links],
  );

  const dirty = useMemo(() => {
    if (name.trim() !== profile.name) return true;
    if (bio !== (profile.bio ?? '')) return true;
    if (location !== (profile.location ?? '')) return true;
    const current = profile.links ?? {};
    return (Object.keys(trimmedLinks) as LinkKey[]).some(
      (key) => trimmedLinks[key] !== (current[key] ?? ''),
    );
  }, [name, bio, location, trimmedLinks, profile]);

  const hasLinkErrors = Object.values(linkErrors).some(Boolean);
  // 'unknown' does not block saving: the database unique check is the
  // authority and updateProfile surfaces a real clash as "That name is taken".
  const canSave =
    dirty && !saving && !nameError && nameStatus !== 'taken' && nameStatus !== 'checking' && !hasLinkErrors;

  const handleLinkChange = (key: LinkKey, value: string) => {
    setLinks((prev) => ({ ...prev, [key]: value }));
    setLinkErrors((prev) => ({ ...prev, [key]: validateHttpsUrl(value) ?? undefined }));
  };

  const handleDiscard = () => {
    setName(profile.name);
    setBio(profile.bio ?? '');
    setLocation(profile.location ?? '');
    setLinks({
      github: profile.links?.github ?? '',
      tryhackme: profile.links?.tryhackme ?? '',
      hackthebox: profile.links?.hackthebox ?? '',
      website: profile.links?.website ?? '',
    });
    setNameError(null);
    setNameStatus('idle');
    setLinkErrors({});
    setSaveError(null);
  };

  const handleSave = async () => {
    const validationError = validateDisplayName(name);
    if (validationError) {
      setNameError(validationError);
      return;
    }
    if (nameStatus === 'taken') return;
    const errors: Partial<Record<LinkKey, string>> = {};
    (Object.keys(trimmedLinks) as LinkKey[]).forEach((key) => {
      const err = validateHttpsUrl(trimmedLinks[key] ?? '');
      if (err) errors[key] = err;
    });
    if (Object.keys(errors).length > 0) {
      setLinkErrors(errors);
      return;
    }
    setSaveError(null);
    setSaving(true);
    const res = await updateProfile(profile.id, {
      name: name.trim(),
      bio,
      location,
      links: trimmedLinks,
    });
    setSaving(false);
    if ('error' in res) {
      setSaveError(res.error);
      return;
    }
    lastSyncedRef.current = profileSnapshot({ ...profile, ...res });
    onProfileUpdated({ ...profile, ...res });
    showToast('Profile saved');
  };

  /* ---- Avatar: pick a file, edit it, then upload on confirm ---- */
  const handleAvatarFile = (file: File | undefined) => {
    if (!file) return;
    setAvatarError(null);
    if (!ACCEPTED_AVATAR_TYPES.includes(file.type)) {
      setAvatarError('Use a JPG, PNG or WebP image.');
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError('That image is too big — keep it under 2 MB.');
      return;
    }
    // Nothing uploads yet: the editor opens first (crop/zoom/rotate/filters).
    setEditorFile(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleAvatarApply = async (blob: Blob) => {
    setAvatarError(null);
    setAvatarBusy(true);
    try {
      const uploaded = await uploadAvatar(profile.id, blob);
      if ('error' in uploaded) {
        setAvatarError(uploaded.error);
        return;
      }
      const updated = await updateProfile(profile.id, { avatarUrl: uploaded.url });
      if ('error' in updated) {
        setAvatarError(updated.error);
        return;
      }
      lastSyncedRef.current = profileSnapshot({ ...profile, ...updated });
      onProfileUpdated({ ...profile, ...updated });
      setEditorFile(null);
      showToast('Profile photo updated');
    } catch {
      setAvatarError('Could not process that image. Try a different file.');
    } finally {
      setAvatarBusy(false);
    }
  };

  const handleRemoveAvatar = async () => {
    setAvatarError(null);
    setAvatarBusy(true);
    const removed = await removeAvatar(profile.id);
    if ('error' in removed) {
      setAvatarError(removed.error);
      setAvatarBusy(false);
      return;
    }
    const updated = await updateProfile(profile.id, { avatarUrl: null });
    setAvatarBusy(false);
    if ('error' in updated) {
      setAvatarError(updated.error);
      return;
    }
    lastSyncedRef.current = profileSnapshot({ ...profile, ...updated });
    onProfileUpdated({ ...profile, ...updated });
    showToast('Profile photo removed');
  };

  /* ---- Privacy toggle (saves immediately) ---- */
  const handlePrivacyToggle = async () => {
    if (privacyBusy) return;
    const next = !isPublic;
    const previous = isPublic;
    setIsPublic(next);
    setPrivacyError(null);
    setPrivacyBusy(true);
    const res = await updateProfile(profile.id, { isPublic: next });
    setPrivacyBusy(false);
    if ('error' in res) {
      setIsPublic(previous);
      setPrivacyError(res.error);
      return;
    }
    lastSyncedRef.current = profileSnapshot({ ...profile, ...res });
    onProfileUpdated({ ...profile, ...res });
    showToast(next ? 'Your research is now public' : 'Your research is now private');
  };

  /* ---- Change password ---- */
  const strength = passwordStrength(newPassword);
  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPasswordError(null);
    if (!currentPassword) {
      setPasswordError('Enter your current password.');
      return;
    }
    if (newPassword.length < 8) {
      setPasswordError('New password must be at least 8 characters.');
      return;
    }
    if (newPassword !== confirmPassword) {
      setPasswordError('New passwords do not match.');
      return;
    }
    setPasswordBusy(true);
    const res = await changePassword(currentPassword, newPassword);
    setPasswordBusy(false);
    if ('error' in res) {
      setPasswordError(res.error);
      return;
    }
    setCurrentPassword('');
    setNewPassword('');
    setConfirmPassword('');
    showToast('Password changed');
  };

  /* ---- Log out of all devices (two-click confirm) ---- */
  const handleSignOutAll = async () => {
    if (signOutBusy) return;
    if (!signOutArmed) {
      setSignOutArmed(true);
      setSignOutError(null);
      if (signOutTimerRef.current) window.clearTimeout(signOutTimerRef.current);
      signOutTimerRef.current = window.setTimeout(() => setSignOutArmed(false), 5000);
      return;
    }
    if (signOutTimerRef.current) window.clearTimeout(signOutTimerRef.current);
    setSignOutArmed(false);
    setSignOutBusy(true);
    try {
      await signOutAllDevices();
      onLogout();
    } catch {
      setSignOutError('Could not log out of all devices. Try again.');
      setSignOutBusy(false);
    }
  };

  /* ---- Export / delete ---- */
  const handleExport = async () => {
    setExportError(null);
    setExportBusy(true);
    try {
      const data = await exportMyData(profile.id);
      const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement('a');
      anchor.href = url;
      anchor.download = 'cyber-vault-data.json';
      document.body.appendChild(anchor);
      anchor.click();
      anchor.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      showToast('Your data has been downloaded');
    } catch {
      setExportError('Could not export your data. Try again.');
    } finally {
      setExportBusy(false);
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirm !== 'DELETE') return;
    setDeleteError(null);
    setDeleteBusy(true);
    const res = await deleteMyAccount();
    setDeleteBusy(false);
    if ('error' in res) {
      setDeleteError(res.error);
      return;
    }
    onLogout();
  };

  const joinedDate = formatJoinedDate(profile.createdAt);
  const isLegacy = isLegacyEmail(profile.email);
  // Name accounts have a hidden internal address (name@users.cybervault.app)
  // — never show it as the user's email. Only a real email is displayed.
  const displayEmail = isLegacy ? null : profile.email ?? null;

  return (
    <motion.div
      initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
      className="mx-auto w-full max-w-2xl px-4 pb-24 pt-28"
    >
      {/* ---------- Header ---------- */}
      <motion.section
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0, ease: [0.16, 1, 0.3, 1] }}
        className="rounded-2xl border border-[#50E8F4]/10 bg-[#001619] p-6 sm:p-7">
        <div className="flex flex-col items-start gap-5 sm:flex-row sm:items-center">
          <motion.div
            whileHover={prefersReduced ? undefined : { scale: 1.03 }}
            transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
            className="shrink-0 rounded-full"
          >
            <UserAvatar profile={profile} size={80} />
          </motion.div>
          <div className="min-w-0">
            <h1 className="truncate font-display text-2xl font-semibold tracking-[-0.02em] text-[#C7F8FE]">
              {profile.name}
            </h1>
            {displayEmail ? (
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[#8FB8C4]">
                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span className="break-all">{displayEmail}</span>
                {profile.emailVerified ? (
                  <span className="inline-flex items-center gap-1 rounded-full border border-emerald-400/30 bg-emerald-400/10 px-2 py-0.5 font-mono-tech text-[10px] text-emerald-300">
                    <BadgeCheck className="h-3 w-3" aria-hidden="true" />
                    Verified
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 rounded-full border border-[#50E8F4]/10 bg-[#C7F8FE]/5 px-2 py-0.5 font-mono-tech text-[10px] text-[#8FB8C4]">
                    Unverified
                  </span>
                )}
              </p>
            ) : (
              <p className="mt-1 flex flex-wrap items-center gap-2 text-sm text-[#8FB8C4]">
                <Mail className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>No email on this account</span>
              </p>
            )}
            {joinedDate && (
              <p className="mt-1 font-mono-tech text-[11px] text-[#8FB8C4]">Joined {joinedDate}</p>
            )}
            {profile.bio && <p className="mt-2 text-sm leading-relaxed text-[#8FB8C4]">{profile.bio}</p>}
            {profile.location && (
              <p className="mt-1 flex items-center gap-1.5 text-sm text-[#8FB8C4]">
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                {profile.location}
              </p>
            )}
          </div>
        </div>

        <div className="mt-6 grid grid-cols-3 gap-2 border-t border-white/[0.06] pt-4">
          <div className="flex items-center gap-2 font-mono-tech text-xs text-[#8FB8C4]">
            <BookOpen className="h-4 w-4 text-[#50E8F4]" aria-hidden="true" />
            <span>
              <span className="font-semibold text-[#C7F8FE]">{counts.books}</span> books
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono-tech text-xs text-[#8FB8C4]">
            <FileText className="h-4 w-4 text-[#50E8F4]" aria-hidden="true" />
            <span>
              <span className="font-semibold text-[#C7F8FE]">{counts.notes}</span> notes
            </span>
          </div>
          <div className="flex items-center gap-2 font-mono-tech text-xs text-[#8FB8C4]">
            <Terminal className="h-4 w-4 text-[#50E8F4]" aria-hidden="true" />
            <span>
              <span className="font-semibold text-[#C7F8FE]">{counts.commands}</span> commands
            </span>
          </div>
        </div>
      </motion.section>

      {/* ---------- Edit profile ---------- */}
      <motion.section
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.04, ease: [0.16, 1, 0.3, 1] }}
        className="mt-5 rounded-2xl border border-[#50E8F4]/10 bg-[#001619] p-6 sm:p-7">
        <h2 className="font-display text-lg font-semibold text-[#C7F8FE]">Edit profile</h2>
        <p className="mt-1 text-sm text-[#8FB8C4]">How you appear to other researchers.</p>

        <div className="mt-5 flex items-center gap-4">
          <UserAvatar profile={profile} size={64} />
          <div>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              aria-label="Choose a profile photo"
              onChange={(e) => handleAvatarFile(e.target.files?.[0])}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={avatarBusy}
              className="btn-tactile inline-flex items-center gap-2 rounded-full border border-[#50E8F4]/15 bg-[#00202A] px-4 py-2 font-mono-tech text-xs text-[#C7F8FE] hover:border-[#50E8F4]/50 disabled:opacity-50"
            >
              {avatarBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
              ) : (
                <Camera className="h-3.5 w-3.5" aria-hidden="true" />
              )}
              {avatarBusy ? 'Uploading…' : 'Change photo'}
            </button>
            {profile.avatarUrl && (
              <button
                type="button"
                onClick={() => void handleRemoveAvatar()}
                disabled={avatarBusy}
                className="btn-tactile ml-2 inline-flex items-center gap-1.5 rounded-full px-3 py-2 font-mono-tech text-xs text-[#8FB8C4] hover:text-[#50E8F4] disabled:opacity-50"
              >
                Remove photo
              </button>
            )}
            <p className="mt-1.5 text-[11px] text-[#8FB8C4]">JPG, PNG or WebP, up to 2 MB. You'll crop and adjust it before it uploads.</p>
          </div>
        </div>
        {avatarError && (
          <p role="alert" className={errorClass}>
            {avatarError}
          </p>
        )}

        <div className="mt-5 space-y-4">
          <div>
            <label htmlFor="profile-name" className={labelClass}>
              Display name
            </label>
            <input
              id="profile-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              maxLength={24}
              autoComplete="nickname"
              disabled={saving}
              className={inputClass}
            />
            {nameError ? (
              <p role="alert" className={errorClass}>
                {nameError}
              </p>
            ) : nameStatus === 'checking' ? (
              <p className="mt-1.5 flex items-center gap-1.5 text-xs text-[#8FB8C4]">
                <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" />
                Checking availability…
              </p>
            ) : nameStatus === 'taken' ? (
              <p role="alert" className={errorClass}>
                That name is taken
              </p>
            ) : nameStatus === 'unknown' ? (
              <p className="mt-1.5 text-xs text-[#8FB8C4]">
                Couldn&apos;t check this name right now — you can still try saving it.
              </p>
            ) : nameStatus === 'available' ? (
              <p className="mt-1.5 flex items-center gap-1 text-xs text-emerald-300">
                <Check className="h-3 w-3" aria-hidden="true" />
                That name is available
              </p>
            ) : null}
          </div>

          <div>
            <label htmlFor="profile-bio" className={labelClass}>
              Bio
            </label>
            <textarea
              id="profile-bio"
              value={bio}
              onChange={(e) => setBio(e.target.value.slice(0, 160))}
              maxLength={160}
              rows={3}
              disabled={saving}
              placeholder="A line about what you research…"
              className={`${inputClass} resize-none`}
            />
            <p className="mt-1.5 text-right font-mono-tech text-[11px] text-[#8FB8C4]">
              {bio.length}/160
            </p>
          </div>

          <div>
            <label htmlFor="profile-location" className={labelClass}>
              Location <span className="normal-case text-[#4E7684]">(optional)</span>
            </label>
            <input
              id="profile-location"
              type="text"
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              maxLength={80}
              autoComplete="address-level2"
              disabled={saving}
              placeholder="e.g. Lahore, Pakistan"
              className={inputClass}
            />
          </div>

          <fieldset>
            <legend className={labelClass}>Links <span className="normal-case text-[#4E7684]">(optional, https only)</span></legend>
            <div className="space-y-3">
              {LINK_FIELDS.map(({ key, label, placeholder, icon: Icon }) => (
                <div key={key}>
                  <div className="relative">
                    <Icon
                      className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#8FB8C4]"
                      aria-hidden="true"
                    />
                    <input
                      type="url"
                      value={links[key] ?? ''}
                      onChange={(e) => handleLinkChange(key, e.target.value)}
                      placeholder={placeholder}
                      aria-label={label}
                      disabled={saving}
                      className={`${inputClass} pl-10`}
                    />
                  </div>
                  {linkErrors[key] && (
                    <p role="alert" className={errorClass}>
                      {linkErrors[key]}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </fieldset>
        </div>

        {saveError && (
          <p role="alert" className="mt-4 rounded-lg border border-[#50E8F4]/30 bg-[#50E8F4]/10 px-3 py-2 text-xs text-[#50E8F4]">
            {saveError}
          </p>
        )}

        <div className="mt-5 flex items-center justify-end gap-2">
          <button
            type="button"
            onClick={handleDiscard}
            disabled={!dirty || saving}
            className="btn-tactile rounded-full border border-[#50E8F4]/15 bg-transparent px-4 py-2 text-sm font-medium text-[#8FB8C4] hover:text-[#C7F8FE] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Discard
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={!canSave}
            className="btn-tactile rounded-full bg-[#50E8F4] px-5 py-2 text-sm font-semibold text-[#001619] hover:bg-[#50E8F4] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {saving ? 'Saving…' : 'Save changes'}
          </button>
        </div>
      </motion.section>

      {/* ---------- Privacy ---------- */}
      <motion.section
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.08, ease: [0.16, 1, 0.3, 1] }}
        className="mt-5 rounded-2xl border border-[#50E8F4]/10 bg-[#001619] p-6 sm:p-7">
        <h2 className="font-display text-lg font-semibold text-[#C7F8FE]">Privacy</h2>
        <div className="mt-4 flex items-start justify-between gap-4">
          <div>
            <p className="text-sm font-medium text-[#C7F8FE]">Show my research to other users</p>
            <p className="mt-1 text-sm leading-relaxed text-[#8FB8C4]">
              When off, other users see your card marked “Private” and can’t open your research;
              your own view is unaffected.
            </p>
            {privacyError && (
              <p role="alert" className={errorClass}>
                {privacyError}
              </p>
            )}
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={isPublic}
            aria-label="Show my research to other users"
            onClick={() => void handlePrivacyToggle()}
            disabled={privacyBusy}
            className={`btn-tactile relative h-7 w-12 shrink-0 rounded-full transition-colors disabled:opacity-50 ${
              isPublic ? 'bg-[#50E8F4]' : 'bg-white/15'
            }`}
          >
            <span
              className={`absolute top-1 h-5 w-5 rounded-full bg-white transition-all ${
                isPublic ? 'left-6' : 'left-1'
              }`}
            />
          </button>
        </div>
      </motion.section>

      {/* ---------- Account ---------- */}
      <motion.section
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.12, ease: [0.16, 1, 0.3, 1] }}
        className="mt-5 rounded-2xl border border-[#50E8F4]/10 bg-[#001619] p-6 sm:p-7">
        <h2 className="font-display text-lg font-semibold text-[#C7F8FE]">Account</h2>

        {/* Change-email is only for accounts with a real email; name
            accounts have no email to change. */}
        {!isLegacy && (
        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-5">
          <div>
            <p className="text-sm font-medium text-[#C7F8FE]">Email address</p>
            <p className="mt-0.5 text-sm text-[#8FB8C4]">
              Change the email address linked to this account.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setEmailModalOpen(true)}
            className="btn-tactile inline-flex items-center gap-2 rounded-full border border-[#50E8F4]/15 bg-[#00202A] px-4 py-2 font-mono-tech text-xs text-[#C7F8FE] hover:border-[#50E8F4]/50"
          >
            <Mail className="h-3.5 w-3.5" aria-hidden="true" />
            Change email
          </button>
        </div>
        )}

        <form onSubmit={(e) => void handleChangePassword(e)} className="mt-5 border-b border-white/[0.06] pb-5">
          <div className="flex items-center gap-2">
            <KeyRound className="h-4 w-4 text-[#50E8F4]" aria-hidden="true" />
            <p className="text-sm font-medium text-[#C7F8FE]">Change password</p>
          </div>
          <div className="mt-3 space-y-3">
            <div>
              <label htmlFor="current-password" className={labelClass}>
                Current password
              </label>
              <input
                id="current-password"
                type="password"
                value={currentPassword}
                onChange={(e) => setCurrentPassword(e.target.value)}
                autoComplete="current-password"
                disabled={passwordBusy}
                className={inputClass}
              />
            </div>
            <div>
              <label htmlFor="new-password" className={labelClass}>
                New password
              </label>
              <input
                id="new-password"
                type="password"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                autoComplete="new-password"
                disabled={passwordBusy}
                className={inputClass}
              />
              {newPassword && (
                <div className="mt-2">
                  <div className="flex gap-1" aria-hidden="true">
                    {[0, 1, 2, 3, 4].map((i) => (
                      <span
                        key={i}
                        className={`h-1.5 flex-1 rounded-full ${
                          i < strength.score
                            ? strength.score <= 1
                              ? 'bg-[#50E8F4]'
                              : strength.score <= 3
                                ? 'bg-amber-400'
                                : 'bg-emerald-400'
                            : 'bg-[#C7F8FE]/10'
                        }`}
                      />
                    ))}
                  </div>
                  <p className="mt-1 text-xs text-[#8FB8C4]">
                    Strength: <span className="text-[#C7F8FE]">{strength.label}</span>
                    <span className="text-[#4E7684]"> — at least 8 characters</span>
                  </p>
                </div>
              )}
            </div>
            <div>
              <label htmlFor="confirm-password" className={labelClass}>
                Confirm new password
              </label>
              <input
                id="confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                autoComplete="new-password"
                disabled={passwordBusy}
                className={inputClass}
              />
            </div>
          </div>
          {passwordError && (
            <p role="alert" className="mt-3 rounded-lg border border-[#50E8F4]/30 bg-[#50E8F4]/10 px-3 py-2 text-xs text-[#50E8F4]">
              {passwordError}
            </p>
          )}
          <button
            type="submit"
            disabled={passwordBusy || !currentPassword || !newPassword || !confirmPassword}
            className="btn-tactile mt-4 rounded-full bg-[#50E8F4] px-5 py-2 text-sm font-semibold text-[#001619] hover:bg-[#50E8F4] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {passwordBusy ? 'Updating…' : 'Update password'}
          </button>
        </form>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-[#C7F8FE]">Log out of all devices</p>
            <p className="mt-0.5 text-sm text-[#8FB8C4]">
              Ends your session everywhere, including this device.
            </p>
            {signOutError && (
              <p role="alert" className={errorClass}>
                {signOutError}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleSignOutAll()}
            disabled={signOutBusy}
            className={`btn-tactile inline-flex items-center gap-2 rounded-full px-4 py-2 font-mono-tech text-xs disabled:opacity-50 ${
              signOutArmed
                ? 'bg-[#50E8F4] text-[#001619] hover:bg-[#50E8F4]'
                : 'border border-[#50E8F4]/15 bg-[#00202A] text-[#C7F8FE] hover:border-[#50E8F4]/50'
            }`}
          >
            <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
            {signOutBusy ? 'Logging out…' : signOutArmed ? 'Click again to confirm' : 'Log out everywhere'}
          </button>
        </div>
      </motion.section>

      {/* ---------- Data ---------- */}
      <motion.section
        initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.35, delay: 0.16, ease: [0.16, 1, 0.3, 1] }}
        className="mt-5 rounded-2xl border border-[#50E8F4]/10 bg-[#001619] p-6 sm:p-7">
        <h2 className="font-display text-lg font-semibold text-[#C7F8FE]">Your data</h2>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-b border-white/[0.06] pb-5">
          <div>
            <p className="text-sm font-medium text-[#C7F8FE]">Download my data</p>
            <p className="mt-0.5 text-sm text-[#8FB8C4]">
              Your profile, books, notes and commands as a JSON file.
            </p>
            {exportError && (
              <p role="alert" className={errorClass}>
                {exportError}
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={() => void handleExport()}
            disabled={exportBusy}
            className="btn-tactile inline-flex items-center gap-2 rounded-full border border-[#50E8F4]/15 bg-[#00202A] px-4 py-2 font-mono-tech text-xs text-[#C7F8FE] hover:border-[#50E8F4]/50 disabled:opacity-50"
          >
            {exportBusy ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            ) : (
              <Download className="h-3.5 w-3.5" aria-hidden="true" />
            )}
            {exportBusy ? 'Preparing…' : 'Download JSON'}
          </button>
        </div>

        <div className="mt-5">
          <div className="flex items-start gap-3 rounded-xl border border-[#50E8F4]/30 bg-[#50E8F4]/[0.06] p-4">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#50E8F4]" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium text-[#C7F8FE]">Delete account</p>
              <p className="mt-1 text-sm leading-relaxed text-[#8FB8C4]">
                This permanently deletes your account, profile, books, notes and commands.
                There is no way to undo this.
              </p>
              <label htmlFor="delete-confirm" className="mt-3 block font-mono-tech text-[11px] uppercase tracking-[0.08em] text-[#8FB8C4]">
                Type DELETE to confirm
              </label>
              <input
                id="delete-confirm"
                type="text"
                value={deleteConfirm}
                onChange={(e) => setDeleteConfirm(e.target.value)}
                placeholder="DELETE"
                autoComplete="off"
                disabled={deleteBusy}
                className={`${inputClass} mt-1.5 max-w-xs font-mono-tech`}
              />
              {deleteError && (
                <p role="alert" className={errorClass}>
                  {deleteError}
                </p>
              )}
              <button
                type="button"
                onClick={() => void handleDeleteAccount()}
                disabled={deleteConfirm !== 'DELETE' || deleteBusy}
                className="btn-tactile mt-3 inline-flex items-center gap-2 rounded-full bg-[#50E8F4] px-4 py-2 text-sm font-semibold text-[#001619] hover:bg-[#50E8F4] disabled:cursor-not-allowed disabled:opacity-40"
              >
                <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                {deleteBusy ? 'Deleting…' : 'Delete my account'}
              </button>
            </div>
          </div>
        </div>
      </motion.section>

      <p className="mt-6 flex items-center gap-1.5 font-mono-tech text-[11px] text-[#4E7684]">
        <ShieldAlert className="h-3.5 w-3.5" aria-hidden="true" />
        Signed in as {profile.name} · Cyber Vault
      </p>

      {/* Floating save bar — slides in when the profile has unsaved changes. */}
      <AnimatePresence>
        {dirty && (
          <motion.div
            role="status"
            initial={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={prefersReduced ? { opacity: 0 } : { opacity: 0, y: 16 }}
            transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
            className="fixed bottom-5 left-1/2 z-[70] flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#50E8F4]/15 bg-[#001619]/95 px-3 py-2 shadow-2xl shadow-black/60"
          >
            <span className="pl-2 font-mono-tech text-[11px] text-[#8FB8C4]">
              Unsaved changes
            </span>
            <button
              type="button"
              onClick={handleDiscard}
              disabled={saving}
              className="btn-tactile rounded-full border border-[#50E8F4]/15 px-4 py-1.5 text-xs font-medium text-[#8FB8C4] hover:text-[#C7F8FE] disabled:opacity-40"
            >
              Discard
            </button>
            <button
              type="button"
              onClick={() => void handleSave()}
              disabled={!canSave}
              className="btn-tactile rounded-full bg-[#50E8F4] px-4 py-1.5 text-xs font-semibold text-[#001619] hover:bg-[#50E8F4] disabled:opacity-40"
            >
              {saving ? 'Saving…' : 'Save changes'}
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* ---------- Toast ---------- */}
      {toast && (
        <div
          role="status"
          className="fixed bottom-6 left-1/2 z-[80] flex -translate-x-1/2 items-center gap-2 rounded-full border border-[#50E8F4]/10 bg-[#00202A] px-4 py-2.5 text-sm text-[#C7F8FE] shadow-2xl shadow-black/60"
        >
          <Check className="h-4 w-4 text-[#50E8F4]" aria-hidden="true" />
          {toast}
          <button
            type="button"
            onClick={() => setToast(null)}
            aria-label="Dismiss"
            className="ml-1 text-[#8FB8C4] hover:text-[#C7F8FE]"
          >
            <X className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      <AvatarEditor
        file={editorFile}
        busy={avatarBusy}
        onCancel={() => setEditorFile(null)}
        onApply={(blob) => void handleAvatarApply(blob)}
      />

      <AddEmailModal
        open={emailModalOpen}
        onClose={() => setEmailModalOpen(false)}
        onDone={() => {
          setEmailModalOpen(false);
          showToast('Email updated');
        }}
      />
    </motion.div>
  );
}
