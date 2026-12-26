import React, { useEffect, useRef, useState } from 'react';
import { User, deleteUser, signOut } from 'firebase/auth';
import {
  AlertCircle,
  CheckCircle2,
  Cloud,
  CloudOff,
  Loader2,
  LogOut,
  MailWarning,
  Shield,
  Trash2,
} from 'lucide-react';
import {
  mapVerificationError,
  sendCustomEmailVerification,
} from '../lib/emailVerification';
import { auth } from '../lib/firebase';
import {
  deleteAllUserCloudData,
  getPendingWriteCount,
  SyncState,
} from '../lib/firestoreSync';
import { ConfirmModal } from './ConfirmModal';

interface ProfileMenuProps {
  user: User;
  emailVerified?: boolean;
  syncState: SyncState;
  onOpenPrivacy: () => void;
  onOpenVerificationPage?: () => void;
  onEmailVerified?: () => void;
  onBeforeLogout: (uid: string) => void;
  onAccountDeleted: (uid: string) => void;
}

export const ProfileMenu: React.FC<ProfileMenuProps> = ({
  user,
  emailVerified,
  syncState,
  onOpenPrivacy,
  onOpenVerificationPage,
  onEmailVerified,
  onBeforeLogout,
  onAccountDeleted,
}) => {
  const [open, setOpen] = useState(false);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [logoutWarningOpen, setLogoutWarningOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState('');
  const [feedbackKind, setFeedbackKind] = useState<'success' | 'error'>('success');
  const [verifySent, setVerifySent] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    if (open) document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [open]);

  const initials = (user.displayName || user.email || 'U')
    .split(/\s+/)
    .map((p) => p[0])
    .join('')
    .slice(0, 2)
    .toUpperCase();

  const isEmailVerified = Boolean(emailVerified ?? user.emailVerified);
  const showPendingVerification = Boolean(user.email && !isEmailVerified);

  const handleResendVerification = async () => {
    setFeedback('');
    try {
      const result = await sendCustomEmailVerification(user);
      setVerifySent(true);
      setFeedbackKind('success');
      setFeedback(
        result.usedFallback
          ? 'Verification email sent. Check inbox & spam.'
          : 'Verification email sent.'
      );
    } catch (err) {
      console.error('ProfileMenu resend verification failed:', err);
      setFeedbackKind('error');
      setFeedback(mapVerificationError(err));
    }
  };

  const handleCheckVerification = async () => {
    setFeedback('');
    try {
      await user.reload();
      if (user.emailVerified) {
        onEmailVerified?.();
        setFeedbackKind('success');
        setFeedback('Email verified!');
      } else {
        setFeedbackKind('error');
        setFeedback('Still pending — tap the link in your email.');
      }
    } catch {
      setFeedbackKind('error');
      setFeedback('Could not check status right now.');
    }
  };

  const executeLogout = async () => {
    const prevUid = user.uid;
    setLogoutWarningOpen(false);
    setOpen(false);
    onBeforeLogout(prevUid);
    await signOut(auth);
  };

  const handleLogoutClick = () => {
    const hasUnsyncedWrites =
      getPendingWriteCount() > 0 || syncState === 'syncing' || syncState === 'offline';
    if (hasUnsyncedWrites) {
      setOpen(false);
      setLogoutWarningOpen(true);
      return;
    }
    executeLogout();
  };

  const handleConfirmDeleteAccount = async () => {
    setBusy(true);
    setFeedback('');
    const prevUid = user.uid;
    try {
      await deleteAllUserCloudData(prevUid);
      await deleteUser(user);
      setDeleteConfirmOpen(false);
      setOpen(false);
      onAccountDeleted(prevUid);
    } catch (err) {
      const code = (err as { code?: string })?.code ?? '';
      if (code === 'auth/requires-recent-login') {
        setFeedbackKind('error');
        setFeedback('Please sign out and sign back in, then delete your account again.');
      } else {
        setFeedbackKind('error');
        setFeedback('Could not delete account right now. Please try again.');
      }
      setDeleteConfirmOpen(false);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div ref={menuRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={
          showPendingVerification
            ? 'Account menu (email verification pending)'
            : 'Account menu'
        }
        className="relative min-w-[36px] h-9 px-1.5 rounded-full inline-flex items-center gap-2 hover:bg-[var(--surface-muted)] transition-colors"
      >
        {user.photoURL ? (
          <img
            src={user.photoURL}
            alt={user.displayName || 'Profile'}
            referrerPolicy="no-referrer"
            className="w-7 h-7 rounded-full object-cover border border-[var(--border-subtle)]"
          />
        ) : (
          <span className="w-7 h-7 rounded-full bg-[var(--accent)] text-white text-xs font-bold flex items-center justify-center">
            {initials}
          </span>
        )}
        {showPendingVerification && (
          <span
            title="Email verification pending"
            aria-hidden="true"
            className="absolute top-0.5 right-0.5 w-2.5 h-2.5 rounded-full bg-[var(--amber)] border-2 border-[var(--surface)]"
          />
        )}
      </button>

      {open && (
        <div className="absolute right-0 mt-2 w-72 rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] shadow-xl z-50 overflow-hidden">
          <div className="p-4 border-b border-[var(--border-subtle)]">
            <div className="flex items-center gap-3">
              {user.photoURL ? (
                <img
                  src={user.photoURL}
                  alt={user.displayName || 'Profile'}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-full object-cover border border-[var(--border-subtle)]"
                />
              ) : (
                <span className="w-10 h-10 rounded-full bg-[var(--accent)] text-white text-sm font-bold flex items-center justify-center shrink-0">
                  {initials}
                </span>
              )}
              <div className="min-w-0">
                <p className="text-sm font-bold text-[var(--ink)] truncate">
                  {user.displayName || 'Scorer'}
                </p>
                <p className="text-xs text-[var(--ink-muted)] truncate">{user.email}</p>
              </div>
            </div>

            <div className="mt-3 flex items-center gap-1.5 text-xs font-semibold">
              {syncState === 'saved' && (
                <>
                  <Cloud className="w-3.5 h-3.5 text-[var(--accent)]" />
                  <span className="text-[var(--accent)]">Saved to cloud</span>
                </>
              )}
              {syncState === 'syncing' && (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--amber)]" />
                  <span className="text-[var(--amber)]">Syncing…</span>
                </>
              )}
              {syncState === 'offline' && (
                <>
                  <CloudOff className="w-3.5 h-3.5 text-[var(--ink-muted)]" />
                  <span className="text-[var(--ink-muted)]">Offline · Saved on device</span>
                </>
              )}
            </div>

            {showPendingVerification ? (
              <div className="mt-3 rounded-xl bg-[var(--amber-soft)] p-2.5 text-xs text-[var(--amber)]">
                <div className="flex items-start gap-2">
                  <MailWarning className="w-4 h-4 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <p className="font-bold">Email verification pending</p>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                      <button
                        type="button"
                        onClick={handleResendVerification}
                        className="underline font-semibold"
                      >
                        {verifySent ? 'Resend again' : 'Resend link'}
                      </button>
                      <button
                        type="button"
                        onClick={handleCheckVerification}
                        className="underline font-semibold"
                      >
                        Check status
                      </button>
                      {onOpenVerificationPage && (
                        <button
                          type="button"
                          onClick={() => {
                            setOpen(false);
                            onOpenVerificationPage();
                          }}
                          className="underline font-semibold"
                        >
                          Verify page
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              user.email && (
                <p className="mt-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--accent)]">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Email verified</span>
                </p>
              )
            )}

            {feedback && (
              <p
                className={`mt-2.5 text-xs font-semibold flex items-start gap-1.5 ${
                  feedbackKind === 'error' ? 'text-[var(--wicket)]' : 'text-[var(--ink-muted)]'
                }`}
              >
                {feedbackKind === 'error' ? (
                  <AlertCircle className="w-3.5 h-3.5 text-[var(--wicket)] shrink-0 mt-0.5" />
                ) : (
                  <CheckCircle2 className="w-3.5 h-3.5 text-[var(--accent)] shrink-0 mt-0.5" />
                )}
                <span>{feedback}</span>
              </p>
            )}
          </div>

          <div className="p-2 space-y-0.5">
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenPrivacy();
              }}
              className="w-full min-h-[40px] px-3 rounded-xl flex items-center gap-2.5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
            >
              <Shield className="w-4 h-4 text-[var(--ink-muted)]" />
              Privacy Policy
            </button>
            <button
              type="button"
              onClick={handleLogoutClick}
              className="w-full min-h-[40px] px-3 rounded-xl flex items-center gap-2.5 text-sm font-semibold text-[var(--ink)] hover:bg-[var(--surface-muted)]"
            >
              <LogOut className="w-4 h-4 text-[var(--ink-muted)]" />
              Log out
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setDeleteConfirmOpen(true)}
              className="w-full min-h-[40px] px-3 rounded-xl flex items-center gap-2.5 text-sm font-semibold text-[var(--wicket)] hover:bg-[var(--wicket-soft)] disabled:opacity-50"
            >
              <Trash2 className="w-4 h-4" />
              Delete account
            </button>
          </div>
        </div>
      )}

      <ConfirmModal
        open={logoutWarningOpen}
        title="Unsynced changes pending"
        description={
          syncState === 'offline'
            ? 'You are offline. Logging out clears cached device data for this account and could lose changes not yet saved to the cloud. Reconnect and wait for "Saved" before logging out.'
            : 'Some recent changes are still syncing to the cloud. Logging out now could interrupt them.'
        }
        confirmLabel="Log out anyway"
        cancelLabel="Stay signed in"
        danger
        onCancel={() => setLogoutWarningOpen(false)}
        onConfirm={executeLogout}
      />

      <ConfirmModal
        open={deleteConfirmOpen}
        title="Delete your account?"
        description="This permanently deletes your profile, saved matches, teams, venues, tournaments, and share links from the cloud. This action cannot be undone."
        confirmLabel={busy ? 'Deleting…' : 'Delete permanently'}
        danger
        onCancel={() => setDeleteConfirmOpen(false)}
        onConfirm={handleConfirmDeleteAccount}
      />
    </div>
  );
};
