import React from 'react';
import { ArrowLeft } from 'lucide-react';
import { CricketBallIcon } from './BrandLogo';

interface PrivacyPolicyViewProps {
  onBack: () => void;
}

export const PrivacyPolicyView: React.FC<PrivacyPolicyViewProps> = ({ onBack }) => {
  return (
    <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)]">
      <header className="sticky top-0 z-20 h-[52px] bg-[var(--surface)]/95 backdrop-blur-md border-b border-[var(--border-subtle)] px-4 sm:px-6 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 min-h-[44px] text-sm font-semibold text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="w-4 h-4" />
          Back
        </button>
        <span className="inline-flex items-center gap-1.5 font-display text-sm font-extrabold text-[var(--accent)]">
          <CricketBallIcon className="w-4 h-4 shrink-0" />
          <span>Crease</span>
        </span>
      </header>

      <main className="mx-auto max-w-2xl px-4 sm:px-6 py-10 space-y-6">
        <h1 className="font-display text-3xl font-extrabold tracking-tight">Privacy Policy</h1>
        <p className="text-sm text-[var(--ink-muted)]">Last updated: December 2026</p>

        <section className="space-y-2 text-sm sm:text-base text-[var(--ink-muted)] leading-relaxed">
          <h2 className="text-lg font-bold text-[var(--ink)]">What we store</h2>
          <p>
            When you create an account, Crease uses Firebase Authentication to handle sign-in. We
            never store your password in our database. Your profile (display name and optional photo)
            and your scoring data—teams, players, venues, matches, ball-by-ball deliveries, and
            tournaments—are stored under your private user account in Cloud Firestore. Your email
            address is kept in an owner-only private document.
          </p>
        </section>

        <section className="space-y-2 text-sm sm:text-base text-[var(--ink-muted)] leading-relaxed">
          <h2 className="text-lg font-bold text-[var(--ink)]">Offline storage &amp; guest mode</h2>
          <p>
            To keep scoring reliable without internet, Crease caches matches and deliveries locally
            in your browser storage and Firestore’s offline cache. In guest mode, data stays solely
            on your device unless you sign up and choose to import it.
          </p>
        </section>

        <section className="space-y-2 text-sm sm:text-base text-[var(--ink-muted)] leading-relaxed">
          <h2 className="text-lg font-bold text-[var(--ink)]">Shared match links</h2>
          <p>
            Matches are private by default. If you create a read-only share link, only the match
            scorecard and result snapshot are made accessible via that unique link. Your email
            address and account details are never included in shared snapshots.
          </p>
        </section>

        <section className="space-y-2 text-sm sm:text-base text-[var(--ink-muted)] leading-relaxed">
          <h2 className="text-lg font-bold text-[var(--ink)]">Deleting your account</h2>
          <p>
            You can permanently delete your account and cloud data at any time from the profile
            menu inside the app. Once confirmed, your profile, matches, deliveries, teams, venues,
            tournaments, and share links are removed from Cloud Firestore and your authentication
            account is deleted.
          </p>
        </section>
      </main>
    </div>
  );
};
