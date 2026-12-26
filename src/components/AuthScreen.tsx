import React, { useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Mail,
} from 'lucide-react';
import {
  createUserWithEmailAndPassword,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  updateProfile,
} from 'firebase/auth';
import { auth, googleProvider } from '../lib/firebase';
import { CricketBallIcon } from './BrandLogo';
import {
  mapVerificationError,
  sendCustomEmailVerification,
} from '../lib/emailVerification';

interface AuthScreenProps {
  onBack: () => void;
  onTryGuest: () => void;
  onOpenPrivacy: () => void;
  onSuccess?: () => void;
  onVerificationPending?: (pending: boolean) => void;
  onVerificationSendStatus?: (status: 'sending' | 'sent' | 'error', message?: string) => void;
  initialMode?: 'login' | 'signup';
}

function mapAuthError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/user-disabled':
      return 'This account has been disabled.';
    case 'auth/user-not-found':
    case 'auth/wrong-password':
    case 'auth/invalid-credential':
      return 'Incorrect email or password. Please try again.';
    case 'auth/email-already-in-use':
      return 'An account already exists with this email. Try signing in instead.';
    case 'auth/weak-password':
      return 'Password must be at least 6 characters long.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a moment and try again.';
    case 'auth/popup-closed-by-user':
      return 'Google sign-in was cancelled before finishing.';
    case 'auth/popup-blocked':
      return 'Your browser blocked the sign-in popup. Please allow popups for this site.';
    case 'auth/network-request-failed':
      return 'Network error. Check your connection and try again.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is not yet enabled in Firebase Console. Use Google sign-in for now, or enable Email/Password under Authentication → Sign-in method.';
    default:
      return err instanceof Error ? err.message : 'Unable to sign in right now.';
  }
}

export const AuthScreen: React.FC<AuthScreenProps> = ({
  onBack,
  onTryGuest,
  onOpenPrivacy,
  onSuccess,
  onVerificationPending,
  onVerificationSendStatus,
  initialMode = 'login',
}) => {
  const [mode, setMode] = useState<'login' | 'signup' | 'reset'>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const handleGoogleSignIn = async () => {
    setError('');
    setNotice('');
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
      onSuccess?.();
    } catch (err) {
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setNotice('');

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      setError('Please enter your email address.');
      return;
    }

    setLoading(true);
    try {
      if (mode === 'reset') {
        await sendPasswordResetEmail(auth, trimmedEmail);
        setNotice('Password reset link sent. Check your inbox (and spam folder).');
        return;
      }

      if (mode === 'signup') {
        if (!password || password.length < 6) {
          setError('Password must be at least 6 characters long.');
          return;
        }
        // Show our custom animated verification waiting page right after account creation
        onVerificationPending?.(true);
        onVerificationSendStatus?.('sending');
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        if (name.trim()) {
          await updateProfile(cred.user, { displayName: name.trim().slice(0, 120) }).catch((err) => {
            console.warn('Could not save display name:', err);
          });
        }
        try {
          const result = await sendCustomEmailVerification(cred.user);
          onVerificationSendStatus?.(
            'sent',
            result.usedFallback
              ? 'Verification email sent. Check your inbox (and spam folder).'
              : 'Verification link sent to your inbox.'
          );
        } catch (verifyErr) {
          const vCode = (verifyErr as { code?: string })?.code ?? '';
          if (vCode === 'auth/too-many-requests') {
            console.warn('Initial verification email rate-limited by Firebase:', vCode);
          } else {
            console.error('Failed to send verification email:', verifyErr);
          }
          onVerificationSendStatus?.('error', mapVerificationError(verifyErr));
        }
        onSuccess?.();
        return;
      }

      await signInWithEmailAndPassword(auth, trimmedEmail, password);
      onSuccess?.();
    } catch (err) {
      if (mode === 'signup') {
        onVerificationPending?.(false);
        onVerificationSendStatus?.('sent');
      }
      setError(mapAuthError(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-dvh bg-[#f4f6f4] text-[#0f1713] flex flex-col">
      <header className="h-14 px-4 sm:px-6 flex items-center justify-between max-w-5xl w-full mx-auto">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-semibold text-[#4a5750] hover:text-[#145c38]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <span className="inline-flex items-center gap-2 font-display text-lg font-extrabold tracking-tight text-[#145c38]">
          <CricketBallIcon className="w-5 h-5 shrink-0" />
          <span>Crease</span>
        </span>
      </header>

      <main className="flex-1 flex items-center justify-center px-4 py-8">
        <div className="w-full max-w-md rounded-3xl bg-white border border-[#d5ddd7] p-6 sm:p-8 shadow-sm">
          <h1 className="font-display text-2xl font-extrabold text-[#0f1713]">
            {mode === 'login'
              ? 'Sign in to Crease'
              : mode === 'signup'
              ? 'Create your account'
              : 'Reset password'}
          </h1>
          <p className="mt-1.5 text-sm text-[#4a5750]">
            {mode === 'login'
              ? 'Sync your matches, teams, and tournaments across devices.'
              : mode === 'signup'
              ? 'Save matches offline and back them up to the cloud.'
              : 'Enter your email and we will send a password reset link.'}
          </p>

          {mode !== 'reset' && (
            <>
              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleSignIn}
                className="mt-6 w-full min-h-[48px] px-4 rounded-xl border border-[#d5ddd7] bg-white hover:bg-[#f4f6f4] text-sm font-bold text-[#0f1713] inline-flex items-center justify-center gap-2.5 transition-colors disabled:opacity-60"
              >
                <svg className="w-4 h-4 shrink-0" viewBox="0 0 24 24" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                Sign in with Google
              </button>

              <div className="my-5 flex items-center gap-3">
                <div className="flex-1 h-px bg-[#d5ddd7]" />
                <span className="text-xs font-semibold text-[#4a5750]">or email</span>
                <div className="flex-1 h-px bg-[#d5ddd7]" />
              </div>

              <div className="grid grid-cols-2 gap-1 p-1 rounded-xl bg-[#ebf0ec]">
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                    setNotice('');
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
                    mode === 'login' ? 'bg-white text-[#0f1713] shadow-sm' : 'text-[#4a5750]'
                  }`}
                >
                  Sign in
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setError('');
                    setNotice('');
                  }}
                  className={`min-h-[38px] rounded-lg text-xs font-bold transition-colors ${
                    mode === 'signup' ? 'bg-white text-[#0f1713] shadow-sm' : 'text-[#4a5750]'
                  }`}
                >
                  Sign up
                </button>
              </div>
            </>
          )}

          <form onSubmit={handleEmailSubmit} className="mt-5 space-y-4">
            {mode === 'signup' && (
              <div>
                <label className="block text-xs font-bold text-[#0f1713] mb-1.5">
                  Name
                </label>
                <input
                  type="text"
                  autoComplete="name"
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Your name"
                  className="w-full min-h-[46px] px-3.5 rounded-xl border border-[#d5ddd7] bg-white text-sm text-[#0f1713] focus:outline-none focus:border-[#145c38]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-bold text-[#0f1713] mb-1.5">
                Email
              </label>
              <div className="relative">
                <Mail className="w-4 h-4 text-[#4a5750] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@club.com"
                  className="w-full min-h-[46px] pl-10 pr-3.5 rounded-xl border border-[#d5ddd7] bg-white text-sm text-[#0f1713] focus:outline-none focus:border-[#145c38]"
                />
              </div>
            </div>

            {mode !== 'reset' && (
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold text-[#0f1713]">Password</label>
                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('reset');
                        setError('');
                        setNotice('');
                      }}
                      className="text-xs font-semibold text-[#145c38] hover:underline"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
                    required
                    minLength={mode === 'signup' ? 6 : undefined}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === 'signup' ? 'At least 6 characters' : 'Enter password'}
                    className="w-full min-h-[46px] pl-3.5 pr-11 rounded-xl border border-[#d5ddd7] bg-white text-sm text-[#0f1713] focus:outline-none focus:border-[#145c38]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((v) => !v)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    className="w-10 h-10 absolute right-1 top-1/2 -translate-y-1/2 flex items-center justify-center text-[#4a5750] hover:text-[#0f1713]"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {error && (
              <div
                role="alert"
                className="rounded-xl bg-[#fee2e2] border border-[#b91c1c]/30 px-3.5 py-2.5 text-xs font-semibold text-[#991b1b]"
              >
                {error}
              </div>
            )}

            {notice && (
              <div
                role="status"
                className="rounded-xl bg-[#e3f0e8] border border-[#145c38]/30 px-3.5 py-2.5 text-xs font-semibold text-[#145c38] flex items-start gap-2"
              >
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{notice}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              className="w-full min-h-[48px] rounded-xl bg-[#145c38] hover:bg-[#0e462a] text-white text-sm font-bold inline-flex items-center justify-center gap-2 transition-colors disabled:opacity-60"
            >
              {loading && <Loader2 className="w-4 h-4 animate-spin" />}
              {mode === 'login'
                ? 'Sign in'
                : mode === 'signup'
                ? 'Create account'
                : 'Send reset link'}
            </button>

            {mode === 'reset' && (
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                  setNotice('');
                }}
                className="w-full min-h-[40px] text-xs font-bold text-[#4a5750] hover:text-[#0f1713]"
              >
                Back to sign in
              </button>
            )}
          </form>

          <div className="mt-6 pt-5 border-t border-[#ebf0ec] flex items-center justify-between text-xs text-[#4a5750]">
            <button
              type="button"
              onClick={onTryGuest}
              className="font-semibold text-[#145c38] hover:underline"
            >
              Try as guest instead
            </button>
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="hover:text-[#0f1713] underline"
            >
              Privacy Policy
            </button>
          </div>
        </div>
      </main>
    </div>
  );
};
