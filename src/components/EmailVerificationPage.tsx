import React, { useCallback, useEffect, useRef, useState } from 'react';
import { applyActionCode, signOut, User } from 'firebase/auth';
import {
  AlertCircle,
  ArrowRight,
  LogOut,
  Mail,
  RefreshCw,
} from 'lucide-react';
import { auth } from '../lib/firebase';
import {
  clearVerificationUrl,
  mapVerificationError,
  sendCustomEmailVerification,
} from '../lib/emailVerification';

export type VerificationStage =
  | 'verifying'
  | 'pending'
  | 'success'
  | 'already_verified'
  | 'error';

interface EmailVerificationPageProps {
  /** Firebase out-of-band code from ?oobCode=... when clicked from mail app */
  oobCode?: string | null;
  /** True when returning via ?verified=1 from Firebase's hosted handler */
  verifiedRedirect?: boolean;
  /** Currently signed-in Firebase user (may be null when opened in a different browser) */
  user: User | null;
  /** Called after verification succeeds so parent state updates emailVerified immediately */
  onVerified: () => void;
  /** Called when user clicks Continue / auto-redirect finishes */
  onContinue: () => void;
  /** Called when user wants to sign in or return to auth */
  onGoToSignIn: () => void;
  /** Optional sign-out handler when on the post-signup pending screen */
  onSignOut?: () => void;
  /** Optional status of the initial signup email send */
  initialSendStatus?: 'sending' | 'sent' | 'error';
  /** Optional message describing the initial send result or error */
  initialSendMessage?: string;
}

const CONFETTI_PIECES = [
  { tx: '-68px', ty: '-54px', rot: '-140deg', color: '#145c38', size: 'w-2 h-2 rounded-full' },
  { tx: '72px', ty: '-50px', rot: '160deg', color: '#b91c1c', size: 'w-2.5 h-1.5 rounded-sm' },
  { tx: '-46px', ty: '-76px', rot: '-210deg', color: '#2ea96b', size: 'w-1.5 h-3 rounded-sm' },
  { tx: '48px', ty: '-78px', rot: '190deg', color: '#f59e0b', size: 'w-2 h-2 rounded-full' },
  { tx: '-86px', ty: '-10px', rot: '-90deg', color: '#ef4444', size: 'w-2.5 h-1.5 rounded-sm' },
  { tx: '88px', ty: '-12px', rot: '120deg', color: '#145c38', size: 'w-2 h-2 rounded-full' },
  { tx: '-58px', ty: '42px', rot: '-155deg', color: '#f59e0b', size: 'w-2 h-2 rounded-sm' },
  { tx: '60px', ty: '46px', rot: '145deg', color: '#2ea96b', size: 'w-2 h-2 rounded-full' },
  { tx: '0px', ty: '-88px', rot: '220deg', color: '#b91c1c', size: 'w-1.5 h-2.5 rounded-sm' },
  { tx: '0px', ty: '64px', rot: '-180deg', color: '#145c38', size: 'w-2.5 h-1.5 rounded-sm' },
];

const REDIRECT_SECONDS = 5;
const RESEND_COOLDOWN_SECONDS = 60;

/** Decorative inline SVG cricket ball used in the verifying animation */
const CricketBallSpinner: React.FC = () => (
  <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
    <div
      className="absolute inset-0 rounded-full border-2 border-[var(--accent)]/30 animate-verify-ring"
      aria-hidden="true"
    />
    <div
      className="absolute inset-1 rounded-full border-2 border-[var(--accent)]/20 animate-verify-ring-delayed"
      aria-hidden="true"
    />
    <div className="relative w-16 h-16 rounded-full bg-[var(--wicket)] shadow-lg flex items-center justify-center animate-verify-seam">
      <svg
        viewBox="0 0 64 64"
        className="w-16 h-16"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="cricket-ball-grad" cx="35%" cy="30%" r="70%">
            <stop offset="0%" stopColor="#ef4444" />
            <stop offset="60%" stopColor="#b91c1c" />
            <stop offset="100%" stopColor="#7f1d1d" />
          </radialGradient>
        </defs>
        <circle cx="32" cy="32" r="31" fill="url(#cricket-ball-grad)" />
        <path
          d="M12 18 Q32 32 52 46"
          fill="none"
          stroke="rgba(255,255,255,0.9)"
          strokeWidth="2.4"
          strokeDasharray="4 4"
          strokeLinecap="round"
        />
        <path
          d="M16 12 Q36 26 56 40"
          fill="none"
          stroke="rgba(255,255,255,0.65)"
          strokeWidth="1.6"
          strokeDasharray="3 4"
          strokeLinecap="round"
        />
        <path
          d="M8 24 Q28 38 48 52"
          fill="none"
          stroke="rgba(255,255,255,0.65)"
          strokeWidth="1.6"
          strokeDasharray="3 4"
          strokeLinecap="round"
        />
      </svg>
    </div>
  </div>
);

/** Animated checkmark medallion with concentric pulses and confetti sparks */
const VerifiedCheckGraphic: React.FC = () => (
  <div className="relative w-28 h-28 mx-auto flex items-center justify-center">
    {/* Expanding pulse rings */}
    <span
      className="absolute w-24 h-24 rounded-full border-2 border-[var(--accent)]/40 animate-verify-ring"
      aria-hidden="true"
    />
    <span
      className="absolute w-24 h-24 rounded-full border-2 border-[var(--accent)]/25 animate-verify-ring-delayed"
      aria-hidden="true"
    />

    {/* Subtle CSS confetti burst */}
    {CONFETTI_PIECES.map((piece, idx) => (
      <span
        key={idx}
        aria-hidden="true"
        className={`absolute ${piece.size} animate-verify-confetti opacity-0 pointer-events-none`}
        style={
          {
            backgroundColor: piece.color,
            '--tx': piece.tx,
            '--ty': piece.ty,
            '--rot': piece.rot,
          } as React.CSSProperties
        }
      />
    ))}

    {/* Animated SVG circle + checkmark */}
    <div className="relative w-24 h-24 rounded-full bg-[var(--accent-soft)] flex items-center justify-center animate-verify-pop">
      <svg
        viewBox="0 0 80 80"
        className="w-24 h-24"
        fill="none"
        aria-hidden="true"
      >
        <circle
          cx="40"
          cy="40"
          r="36"
          stroke="var(--accent)"
          strokeWidth="4.5"
          strokeLinecap="round"
          className="animate-verify-circle"
        />
        <path
          d="M25 41.5L35.5 52L56 30"
          stroke="var(--accent)"
          strokeWidth="5.5"
          strokeLinecap="round"
          strokeLinejoin="round"
          className="animate-verify-check"
        />
      </svg>
    </div>
  </div>
);

/** Floating envelope graphic for the post-signup waiting screen */
const EnvelopeWaitingGraphic: React.FC = () => (
  <div className="relative w-24 h-24 mx-auto flex items-center justify-center">
    <span
      className="absolute inset-1 rounded-full bg-[var(--accent-soft)] animate-verify-ring"
      aria-hidden="true"
    />
    <div className="relative w-20 h-20 rounded-2xl bg-[var(--accent-soft)] border border-[var(--accent)]/25 flex items-center justify-center animate-verify-float shadow-sm">
      <Mail className="w-9 h-9 text-[var(--accent)]" strokeWidth={1.9} />
      <span
        className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[var(--wicket)] border-2 border-[var(--surface)] shadow-sm flex items-center justify-center"
        aria-hidden="true"
      >
        <span className="w-2 h-0.5 rounded-full bg-white/90 -rotate-45" />
      </span>
    </div>
  </div>
);

export const EmailVerificationPage: React.FC<EmailVerificationPageProps> = ({
  oobCode,
  verifiedRedirect = false,
  user,
  onVerified,
  onContinue,
  onGoToSignIn,
  onSignOut,
  initialSendStatus,
  initialSendMessage,
}) => {
  const initialStage: VerificationStage = oobCode
    ? 'verifying'
    : verifiedRedirect
    ? 'success'
    : user?.emailVerified
    ? 'already_verified'
    : 'pending';

  const [stage, setStage] = useState<VerificationStage>(initialStage);
  const [errorMessage, setErrorMessage] = useState('');
  const [resendCooldown, setResendCooldown] = useState(0);
  const [resendStatus, setResendStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>(
    initialSendStatus ?? 'idle'
  );
  const [resendMessage, setResendMessage] = useState(initialSendMessage ?? '');
  const [redirectCountdown, setRedirectCountdown] = useState(REDIRECT_SECONDS);

  // Prevents React 19 StrictMode double-execution from consuming the one-time oobCode twice
  const processedCodeRef = useRef<string | null>(null);
  const onVerifiedRef = useRef(onVerified);
  const onContinueRef = useRef(onContinue);
  const onGoToSignInRef = useRef(onGoToSignIn);
  onVerifiedRef.current = onVerified;
  onContinueRef.current = onContinue;
  onGoToSignInRef.current = onGoToSignIn;

  // Keep send status in sync when the initial signup request completes after mount
  useEffect(() => {
    if (!initialSendStatus) return;
    setResendStatus(initialSendStatus);
    if (initialSendMessage !== undefined) {
      setResendMessage(initialSendMessage);
    }
  }, [initialSendStatus, initialSendMessage]);

  // 1) Automatic link verification via applyActionCode — NO button click needed
  useEffect(() => {
    if (!oobCode) return;
    if (processedCodeRef.current === oobCode) return;
    processedCodeRef.current = oobCode;

    let cancelled = false;
    const minAnimationMs = 950;
    const startedAt = Date.now();

    const runVerification = async () => {
      try {
        await applyActionCode(auth, oobCode);
        if (auth.currentUser) {
          await auth.currentUser.reload().catch(() => {});
        }
        const elapsed = Date.now() - startedAt;
        if (elapsed < minAnimationMs) {
          await new Promise((r) => window.setTimeout(r, minAnimationMs - elapsed));
        }
        if (cancelled) return;
        clearVerificationUrl();
        onVerifiedRef.current();
        setStage('success');
      } catch (err) {
        const elapsed = Date.now() - startedAt;
        if (elapsed < minAnimationMs) {
          await new Promise((r) => window.setTimeout(r, minAnimationMs - elapsed));
        }
        if (cancelled) return;

        // If user clicked the link twice or refreshed after already verifying, show success
        if (auth.currentUser) {
          await auth.currentUser.reload().catch(() => {});
          if (auth.currentUser.emailVerified) {
            clearVerificationUrl();
            onVerifiedRef.current();
            setStage('already_verified');
            return;
          }
        }

        const code = (err as { code?: string })?.code ?? '';
        clearVerificationUrl();
        if (code === 'auth/expired-action-code') {
          setErrorMessage(
            'This verification link has expired. Request a fresh link to verify your email address.'
          );
        } else if (code === 'auth/invalid-action-code') {
          setErrorMessage(
            'This verification link has already been used or is no longer valid.'
          );
        } else if (code === 'auth/user-disabled') {
          setErrorMessage('This account has been disabled.');
        } else {
          setErrorMessage(
            'We could not verify your email from this link. Please request a new verification email and try again.'
          );
        }
        setStage('error');
      }
    };

    runVerification();
    return () => {
      cancelled = true;
    };
  }, [oobCode]);

  // 2) Handle ?verified=1 redirect back from Firebase's hosted verification handler
  useEffect(() => {
    if (!verifiedRedirect || oobCode) return;
    clearVerificationUrl();
    if (auth.currentUser) {
      auth.currentUser
        .reload()
        .then(() => onVerifiedRef.current())
        .catch(() => onVerifiedRef.current());
    } else {
      onVerifiedRef.current();
    }
  }, [verifiedRedirect, oobCode]);

  // 3) Auto-detect verification on the waiting ("pending") page when user clicks link in mail app
  useEffect(() => {
    if (stage !== 'pending' || !user) return;
    let active = true;

    const checkVerified = async () => {
      try {
        const current = auth.currentUser;
        if (!current) return;
        await current.reload();
        if (active && current.emailVerified) {
          onVerifiedRef.current();
          setStage('success');
        }
      } catch {
        // Ignore transient network errors while waiting
      }
    };

    const intervalId = window.setInterval(checkVerified, 4000);
    const onFocus = () => checkVerified();
    const onVisibility = () => {
      if (document.visibilityState === 'visible') checkVerified();
    };
    window.addEventListener('focus', onFocus);
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      active = false;
      window.clearInterval(intervalId);
      window.removeEventListener('focus', onFocus);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [stage, user]);

  // 4) Auto-redirect countdown after success celebration
  useEffect(() => {
    if (stage !== 'success' && stage !== 'already_verified') return;
    setRedirectCountdown(REDIRECT_SECONDS);

    const tick = window.setInterval(() => {
      setRedirectCountdown((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);

    const redirectTimer = window.setTimeout(() => {
      if (auth.currentUser) onContinueRef.current();
      else onGoToSignInRef.current();
    }, REDIRECT_SECONDS * 1000);

    return () => {
      window.clearInterval(tick);
      window.clearTimeout(redirectTimer);
    };
  }, [stage]);

  // 5) Resend button cooldown timer
  useEffect(() => {
    if (resendCooldown <= 0) return;
    const t = window.setTimeout(() => setResendCooldown((c) => c - 1), 1000);
    return () => window.clearTimeout(t);
  }, [resendCooldown]);

  const handleResend = useCallback(async () => {
    const current = auth.currentUser || user;
    if (!current || resendCooldown > 0 || resendStatus === 'sending') return;

    setResendStatus('sending');
    setResendMessage('');
    try {
      const result = await sendCustomEmailVerification(current);
      setResendStatus('sent');
      setResendCooldown(RESEND_COOLDOWN_SECONDS);
      setResendMessage(
        result.usedFallback
          ? 'Verification email sent. Check your inbox (and spam folder).'
          : 'A fresh verification link is on its way to your inbox.'
      );
    } catch (err) {
      console.error('Resend verification email failed:', err);
      setResendStatus('error');
      setResendMessage(mapVerificationError(err));
    }
  }, [user, resendCooldown, resendStatus]);

  const handleSignOutClick = async () => {
    if (onSignOut) {
      onSignOut();
      return;
    }
    await signOut(auth).catch(() => {});
    onGoToSignIn();
  };

  const displayEmail = user?.email || auth.currentUser?.email || '';
  const isSignedIn = Boolean(user || auth.currentUser);

  return (
    <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)] flex flex-col">
      <header className="h-14 px-4 sm:px-6 flex items-center justify-between max-w-5xl w-full mx-auto">
        <span className="font-display text-lg font-extrabold tracking-tight text-[var(--accent)]">
          Crease
        </span>
        {stage === 'pending' && isSignedIn && (
          <button
            type="button"
            onClick={handleSignOutClick}
            className="inline-flex items-center gap-1.5 min-h-[40px] px-2.5 rounded-lg text-xs font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)] hover:bg-[var(--surface-muted)] transition-colors"
          >
            <LogOut className="w-3.5 h-3.5" />
            Sign out
          </button>
        )}
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <section
          aria-live="polite"
          className="w-full max-w-md rounded-3xl bg-[var(--surface)] border border-[var(--border-subtle)] p-7 sm:p-9 shadow-sm text-center"
        >
          {/* STATE 1: Automatically verifying link */}
          {stage === 'verifying' && (
            <div className="py-2">
              <CricketBallSpinner />
              <h1 className="mt-6 font-display text-2xl font-extrabold text-[var(--ink)]">
                Verifying your email…
              </h1>
              <p className="mt-2 text-sm text-[var(--ink-muted)] leading-relaxed">
                Hold tight for a moment while we confirm your verification link automatically.
              </p>
              <div className="mt-6 h-1.5 w-44 mx-auto rounded-full bg-[var(--surface-muted)] overflow-hidden">
                <div className="h-full w-2/3 rounded-full bg-[var(--accent)] animate-pulse" />
              </div>
            </div>
          )}

          {/* STATE 2: Post-signup waiting page */}
          {stage === 'pending' && (
            <div className="py-1">
              <EnvelopeWaitingGraphic />
              <h1 className="mt-6 font-display text-2xl font-extrabold text-[var(--ink)]">
                Check your inbox
              </h1>
              <p className="mt-2 text-sm text-[var(--ink-muted)] leading-relaxed">
                {resendStatus === 'sending' && !resendMessage ? (
                  <>
                    Sending a verification link to{' '}
                    {displayEmail ? (
                      <strong className="text-[var(--ink)] font-semibold break-all">
                        {displayEmail}
                      </strong>
                    ) : (
                      'your email address'
                    )}
                    …
                  </>
                ) : resendStatus === 'error' ? (
                  <>
                    We could not confirm sending the email to{' '}
                    {displayEmail ? (
                      <strong className="text-[var(--ink)] font-semibold break-all">
                        {displayEmail}
                      </strong>
                    ) : (
                      'your email address'
                    )}
                    . See details below and try resending.
                  </>
                ) : (
                  <>
                    We sent a verification link to{' '}
                    {displayEmail ? (
                      <strong className="text-[var(--ink)] font-semibold break-all">
                        {displayEmail}
                      </strong>
                    ) : (
                      'your email address'
                    )}
                    . Open your mail app and tap the link — this page updates automatically.
                  </>
                )}
              </p>

              <p className="mt-4 text-xs text-[var(--ink-muted)]">
                Waiting for confirmation · Check spam if you don’t see it
              </p>

              {resendMessage && (
                <div
                  role={resendStatus === 'error' ? 'alert' : 'status'}
                  className={`mt-4 rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
                    resendStatus === 'error'
                      ? 'bg-[var(--wicket-soft)] text-[var(--wicket)]'
                      : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  }`}
                >
                  {resendMessage}
                </div>
              )}

              <div className="mt-6 space-y-2.5">
                <button
                  type="button"
                  onClick={handleResend}
                  disabled={resendCooldown > 0 || resendStatus === 'sending'}
                  className="w-full min-h-[48px] px-4 rounded-xl border border-[var(--border-subtle)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-sm font-bold text-[var(--ink)] inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                >
                  <RefreshCw
                    className={`w-4 h-4 ${resendStatus === 'sending' ? 'animate-spin' : ''}`}
                  />
                  {resendCooldown > 0
                    ? `Resend email (${resendCooldown}s)`
                    : resendStatus === 'sending'
                    ? 'Sending…'
                    : 'Resend verification email'}
                </button>

                <button
                  type="button"
                  onClick={onContinue}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  Continue to dashboard
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}

          {/* STATE 3 & 4: Verified celebration */}
          {(stage === 'success' || stage === 'already_verified') && (
            <div className="py-2">
              <VerifiedCheckGraphic />
              <h1 className="mt-6 font-display text-2xl font-extrabold text-[var(--ink)]">
                {stage === 'already_verified' ? 'Already verified!' : 'Email verified!'}
              </h1>
              <p className="mt-2 text-sm text-[var(--ink-muted)] leading-relaxed">
                {stage === 'already_verified'
                  ? 'Your email address is confirmed and your account is ready to score.'
                  : 'Your email address has been confirmed automatically. You’re ready to step up to the crease.'}
              </p>

              <div className="mt-6">
                <button
                  type="button"
                  onClick={isSignedIn ? onContinue : onGoToSignIn}
                  className="w-full min-h-[48px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors"
                >
                  {isSignedIn ? 'Go to dashboard' : 'Sign in to Crease'}
                  <ArrowRight className="w-4 h-4" />
                </button>

                <div className="mt-4">
                  <div className="h-1 w-full rounded-full bg-[var(--surface-muted)] overflow-hidden">
                    <div className="h-full w-full rounded-full bg-[var(--accent)] animate-verify-progress" />
                  </div>
                  <p className="mt-2 text-xs text-[var(--ink-muted)] tabular-nums">
                    Redirecting automatically in {redirectCountdown}s
                  </p>
                </div>
              </div>
            </div>
          )}

          {/* STATE 5: Expired / invalid verification link */}
          {stage === 'error' && (
            <div className="py-2">
              <div className="w-20 h-20 mx-auto rounded-full bg-[var(--wicket-soft)] flex items-center justify-center animate-verify-pop">
                <AlertCircle className="w-10 h-10 text-[var(--wicket)]" strokeWidth={2} />
              </div>
              <h1 className="mt-6 font-display text-2xl font-extrabold text-[var(--ink)]">
                Verification link issue
              </h1>
              <p className="mt-2 text-sm text-[var(--ink-muted)] leading-relaxed">
                {errorMessage || 'This verification link could not be completed.'}
              </p>

              {resendMessage && (
                <div
                  role="status"
                  className={`mt-4 rounded-xl px-3.5 py-2.5 text-xs font-semibold ${
                    resendStatus === 'error'
                      ? 'bg-[var(--wicket-soft)] text-[var(--wicket)]'
                      : 'bg-[var(--accent-soft)] text-[var(--accent)]'
                  }`}
                >
                  {resendMessage}
                </div>
              )}

              <div className="mt-6 space-y-2.5">
                {isSignedIn && (
                  <button
                    type="button"
                    onClick={handleResend}
                    disabled={resendCooldown > 0 || resendStatus === 'sending'}
                    className="w-full min-h-[48px] px-4 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`w-4 h-4 ${resendStatus === 'sending' ? 'animate-spin' : ''}`}
                    />
                    {resendCooldown > 0
                      ? `Resend email (${resendCooldown}s)`
                      : resendStatus === 'sending'
                      ? 'Sending…'
                      : 'Send a new verification link'}
                  </button>
                )}

                <button
                  type="button"
                  onClick={isSignedIn ? onContinue : onGoToSignIn}
                  className={`w-full min-h-[48px] px-4 rounded-xl text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors ${
                    isSignedIn
                      ? 'border border-[var(--border-subtle)] bg-[var(--surface)] hover:bg-[var(--surface-muted)] text-[var(--ink)]'
                      : 'bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white'
                  }`}
                >
                  {isSignedIn ? 'Go to dashboard' : 'Back to sign in'}
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
};
