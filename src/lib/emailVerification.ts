import { sendEmailVerification, User, type ActionCodeSettings } from 'firebase/auth';

export interface EmailVerificationUrlParams {
  mode: string | null;
  oobCode: string | null;
  isVerifyRoute: boolean;
  isVerifiedRedirect: boolean;
}

/**
 * Reads Firebase email verification parameters from the current URL.
 * Supports:
 *  - Custom Action URL:  /verify-email?mode=verifyEmail&oobCode=XXXX
 *  - Root query link:    /?mode=verifyEmail&oobCode=XXXX
 *  - Continue redirect:  /verify-email?verified=1  or  /?verified=1
 */
export function getEmailVerificationUrlParams(): EmailVerificationUrlParams {
  try {
    const { pathname, search } = window.location;
    const params = new URLSearchParams(search);
    const mode = params.get('mode');
    const oobCode = params.get('oobCode');
    const verified = params.get('verified');
    const normalizedPath = pathname.replace(/\/+$/, '');
    const isVerifyRoute =
      normalizedPath === '/verify-email' ||
      normalizedPath === '/verify' ||
      (mode === 'verifyEmail' && Boolean(oobCode));

    return {
      mode,
      oobCode,
      isVerifyRoute,
      isVerifiedRedirect: verified === '1' || verified === 'true',
    };
  } catch {
    return {
      mode: null,
      oobCode: null,
      isVerifyRoute: false,
      isVerifiedRedirect: false,
    };
  }
}

/**
 * Removes verification query parameters and resets /verify-email to /
 * without triggering a full page reload.
 */
export function clearVerificationUrl(): void {
  try {
    const url = new URL(window.location.href);
    url.searchParams.delete('mode');
    url.searchParams.delete('oobCode');
    url.searchParams.delete('apiKey');
    url.searchParams.delete('lang');
    url.searchParams.delete('continueUrl');
    url.searchParams.delete('verified');
    if (url.pathname.replace(/\/+$/, '') === '/verify-email' || url.pathname.replace(/\/+$/, '') === '/verify') {
      url.pathname = '/';
    }
    window.history.replaceState({}, '', url.toString());
  } catch {
    // Ignore history API restrictions
  }
}

/**
 * Change this base URL if your app is hosted under a subpath or custom domain.
 * On localhost this resolves to: http://localhost:3000/verify-email
 */
export function getVerificationActionCodeSettings(): ActionCodeSettings {
  return {
    url: `${window.location.origin}/verify-email?verified=1`,
    handleCodeInApp: false,
  };
}

export interface VerificationSendResult {
  usedFallback: boolean;
}

/**
 * Returns a clear, user-facing error message for Firebase email verification errors.
 */
export function mapVerificationError(err: unknown): string {
  const code = (err as { code?: string })?.code ?? '';
  switch (code) {
    case 'auth/too-many-requests':
      return 'Too many verification emails requested. Wait a minute and try again.';
    case 'auth/network-request-failed':
      return 'Network error while sending the verification email. Check your connection and try again.';
    case 'auth/user-token-expired':
    case 'auth/requires-recent-login':
      return 'Your session expired. Sign out and sign back in, then resend the email.';
    case 'auth/operation-not-allowed':
      return 'Email/password sign-in is disabled in Firebase Console. Enable it under Authentication → Sign-in method.';
    case 'auth/unauthorized-continue-uri':
    case 'auth/invalid-continue-uri':
      return 'This domain is not authorized in Firebase Console → Authentication → Settings → Authorized domains.';
    default:
      return err instanceof Error
        ? `Could not send verification email: ${err.message}`
        : 'Could not send verification email right now. Please try again.';
  }
}

/**
 * Sends a Firebase email verification link configured to return to /verify-email.
 * Falls back to the default Firebase action link if the current domain is not
 * yet listed under Firebase Console -> Authentication -> Settings -> Authorized domains.
 */
export async function sendCustomEmailVerification(user: User): Promise<VerificationSendResult> {
  try {
    await sendEmailVerification(user, getVerificationActionCodeSettings());
    return { usedFallback: false };
  } catch (err) {
    const code = (err as { code?: string })?.code ?? '';
    console.warn('Custom verification ActionCodeSettings failed:', code, err);
    if (
      code === 'auth/unauthorized-continue-uri' ||
      code === 'auth/invalid-continue-uri' ||
      code === 'auth/missing-continue-uri' ||
      code === 'auth/invalid-dynamic-link-domain' ||
      code === 'auth/argument-error'
    ) {
      await sendEmailVerification(user);
      return { usedFallback: true };
    }
    throw err;
  }
}
