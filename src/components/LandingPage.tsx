import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Calculator,
  ChevronDown,
  ClipboardList,
  Coins,
  FileDown,
  Flame,
  MapPin,
  Menu,
  Play,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  Trophy,
  X,
} from 'lucide-react';
import { calculatePointsTable, formatNRR } from '../engine/tournament';
import { Match, MatchEvent, Team } from '../engine/types';
import { createSampleMatch, createSampleTournamentShowcase } from '../lib/sampleData';
import { CricketBallIcon } from './BrandLogo';
import { ScorecardView } from './ScorecardView';
import { ScoringDashboard } from './ScoringDashboard';

interface LandingPageProps {
  onGetStarted: () => void;
  onTryProduct: () => void;
  onOpenPrivacy: () => void;
}

const APK_DOWNLOAD_URL = '/download/crease.apk';
const APK_FILENAME = 'crease.apk';

const AndroidIcon: React.FC<{ className?: string }> = ({ className = 'w-5 h-5' }) => (
  <svg
    viewBox="0 0 24 24"
    fill="currentColor"
    className={className}
    aria-hidden="true"
  >
    <path d="M17.6 9.48l1.84-3.18c.16-.31.04-.69-.26-.85-.29-.15-.65-.06-.83.22l-1.88 3.24a11.46 11.46 0 0 0-8.94 0L5.65 5.67c-.19-.29-.58-.38-.87-.2-.28.18-.37.54-.22.83L6.4 9.48A10.78 10.78 0 0 0 2 18h20a10.78 10.78 0 0 0-4.4-8.52ZM8.5 14.75a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Zm7 0a1.25 1.25 0 1 1 0-2.5 1.25 1.25 0 0 1 0 2.5Z" />
  </svg>
);

const FEATURES = [
  {
    icon: Smartphone,
    title: 'Live ball-by-ball scoring',
    description: 'Tap runs, extras, and wickets from one thumb-friendly screen designed for pitchside scoring.',
  },
  {
    icon: ShieldCheck,
    title: 'Automatic cricket rules',
    description: 'Legal balls, over changes, strike rotation, extras attribution, and bowler limits handled automatically.',
  },
  {
    icon: Flame,
    title: 'Free hit tracking',
    description: 'No balls automatically arm a free hit banner and carry it forward across wides or another no ball.',
  },
  {
    icon: Calculator,
    title: 'Live CRR & required rate',
    description: 'Current run rate updates every delivery. In the chase, target, runs needed, balls left, and RRR stay visible.',
  },
  {
    icon: ClipboardList,
    title: 'Batting & bowling scorecards',
    description: 'Full innings breakdowns with dismissals, extras, fall of wickets, maidens, economy, and strike rates.',
  },
  {
    icon: Coins,
    title: 'Digital coin toss',
    description: 'Flip an animated coin or enter the toss manually and lock in who bats or bowls first.',
  },
  {
    icon: MapPin,
    title: 'Saved venues',
    description: 'Pick from your saved grounds or add a new venue once and reuse it across matches and tournaments.',
  },
  {
    icon: Trophy,
    title: 'Groups & knockout tournaments',
    description: 'Run round-robin groups with automatic NRR tables, cross-group knockouts, byes, and straight brackets.',
  },
  {
    icon: FileDown,
    title: 'PDF export & share links',
    description: 'Export clean printable scorecards as PDF or create a read-only link anyone can open without signing in.',
  },
];

const HOW_IT_WORKS = [
  {
    step: '01',
    title: 'Create match',
    description: 'Add team names, player lists, overs, venue, and rules in under a minute.',
  },
  {
    step: '02',
    title: 'Toss',
    description: 'Run the coin flip, record the winner’s decision, and choose the openers.',
  },
  {
    step: '03',
    title: 'Tap each ball',
    description: 'Log runs, extras, and wickets. Every total, strike change, and run rate updates live.',
  },
  {
    step: '04',
    title: 'Share result',
    description: 'Review both innings, export a PDF scorecard, or share a read-only match link.',
  },
];

const FAQS = [
  {
    q: 'Does scoring still work when there is no signal at the ground?',
    a: 'Yes. Every delivery saves locally on your device first and syncs to your cloud account automatically when your connection returns.',
  },
  {
    q: 'Can I try the scorer before creating an account?',
    a: 'Yes. Tap Try Product to open a sample match with no login. Your changes stay on your device, and you can choose to save them after signing up.',
  },
  {
    q: 'What if I tap the wrong button?',
    a: 'Tap Undo to revert the last delivery or event. Because scores are derived from the ordered delivery list, totals, strike, and bowler stats recalculate cleanly.',
  },
  {
    q: 'Can two devices accidentally score the same match at once?',
    a: 'No. When signed in, Crease uses a single-device scoring lock so only one device actively records deliveries at a time.',
  },
  {
    q: 'Do shared match links expose my email address?',
    a: 'No. Read-only share links contain only the match scorecard and result snapshot—never your email address or account details.',
  },
];

function useReveal() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const targets = el.querySelectorAll('.reveal-up');
    if (typeof IntersectionObserver === 'undefined') {
      targets.forEach((t) => t.classList.add('is-visible'));
      return;
    }
    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12 }
    );
    targets.forEach((t) => observer.observe(t));
    return () => observer.disconnect();
  }, []);
  return ref;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onGetStarted,
  onTryProduct,
  onOpenPrivacy,
}) => {
  const containerRef = useReveal();
  const [menuOpen, setMenuOpen] = useState(false);
  const [transformed, setTransformed] = useState(false);
  const [showcaseTab, setShowcaseTab] = useState<'dashboard' | 'batting' | 'bowling' | 'points'>('dashboard');
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [downloadNotice, setDownloadNotice] = useState<string | null>(null);
  const downloadTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (downloadTimerRef.current !== null) {
        window.clearTimeout(downloadTimerRef.current);
      }
    };
  }, []);

  const showDownloadNotice = (message: string) => {
    setDownloadNotice(message);
    if (downloadTimerRef.current !== null) {
      window.clearTimeout(downloadTimerRef.current);
    }
    downloadTimerRef.current = window.setTimeout(() => {
      setDownloadNotice(null);
    }, 5000);
  };

  const handleDownloadApp = async (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
      return;
    }
    e.preventDefault();
    try {
      const res = await fetch(APK_DOWNLOAD_URL, { method: 'HEAD', cache: 'no-store' });
      const contentType = (res.headers.get('content-type') || '').toLowerCase();
      if ((res.ok && !contentType.includes('text/html')) || res.status === 405) {
        const link = document.createElement('a');
        link.href = APK_DOWNLOAD_URL;
        link.download = APK_FILENAME;
        document.body.appendChild(link);
        link.click();
        link.remove();
        setDownloadNotice(null);
        return;
      }
      showDownloadNotice('APK not uploaded yet. Place crease.apk inside public/download/.');
    } catch {
      showDownloadNotice('Unable to download right now. Please try again.');
    }
  };

  // Real sample match & tournament for showcase (uses app's actual components & engine)
  const [showcaseMatch, setShowcaseMatch] = useState<Match>(() => createSampleMatch());
  const sampleTour = useMemo(() => createSampleTournamentShowcase(), []);
  const sampleTable = useMemo(
    () => calculatePointsTable(sampleTour.tournament, sampleTour.matches),
    [sampleTour]
  );

  // Interactive Mini Demo state
  const [demoRuns, setDemoRuns] = useState(42);
  const [demoWickets, setDemoWickets] = useState(1);
  const [demoLegalBalls, setDemoLegalBalls] = useState(20); // 3.2 overs
  const [demoStrikerIdx, setDemoStrikerIdx] = useState<0 | 1>(0);
  const [demoBatters, setDemoBatters] = useState<Array<{ name: string; r: number; b: number }>>([
    { name: 'Arjun Nair', r: 24, b: 12 },
    { name: 'Rohan Desai', r: 16, b: 8 },
  ]);
  const [demoOverChips, setDemoOverChips] = useState<Array<{ label: string; kind: 'run' | 'four' | 'six' | 'wide' | 'wicket' }>>([
    { label: '1', kind: 'run' },
    { label: '4', kind: 'four' },
  ]);
  const [scorePopKey, setScorePopKey] = useState(0);

  const handleDemoTap = (action: '1' | '4' | '6' | 'Wide' | 'Wicket') => {
    setScorePopKey((k) => k + 1);
    if (action === 'Wide') {
      setDemoRuns((r) => r + 1);
      setDemoOverChips((prev) => [...prev.slice(-7), { label: 'Wd', kind: 'wide' }]);
      return;
    }

    const nextLegal = demoLegalBalls + 1;
    const isEndOfOver = nextLegal % 6 === 0;
    setDemoLegalBalls(nextLegal);

    if (action === 'Wicket') {
      setDemoWickets((w) => Math.min(10, w + 1));
      setDemoBatters((prev) => {
        const copy = [...prev];
        copy[demoStrikerIdx] = {
          name: `Batter #${demoWickets + 3}`,
          r: 0,
          b: 0,
        };
        return copy;
      });
      setDemoOverChips((prev) =>
        isEndOfOver ? [{ label: 'W', kind: 'wicket' }] : [...prev.slice(-7), { label: 'W', kind: 'wicket' }]
      );
      if (isEndOfOver) {
        setDemoStrikerIdx((s) => (s === 0 ? 1 : 0));
      }
      return;
    }

    const rVal = action === '1' ? 1 : action === '4' ? 4 : 6;
    setDemoRuns((r) => r + rVal);
    setDemoBatters((prev) => {
      const copy = [...prev];
      copy[demoStrikerIdx] = {
        ...copy[demoStrikerIdx],
        r: copy[demoStrikerIdx].r + rVal,
        b: copy[demoStrikerIdx].b + 1,
      };
      return copy;
    });
    const chipKind = action === '4' ? 'four' : action === '6' ? 'six' : 'run';
    setDemoOverChips((prev) =>
      isEndOfOver ? [{ label: action, kind: chipKind }] : [...prev.slice(-7), { label: action, kind: chipKind }]
    );

    const oddRun = rVal % 2 === 1;
    if ((oddRun && !isEndOfOver) || (!oddRun && isEndOfOver)) {
      setDemoStrikerIdx((s) => (s === 0 ? 1 : 0));
    }
  };

  const resetDemo = () => {
    setDemoRuns(42);
    setDemoWickets(1);
    setDemoLegalBalls(20);
    setDemoStrikerIdx(0);
    setDemoBatters([
      { name: 'Arjun Nair', r: 24, b: 12 },
      { name: 'Rohan Desai', r: 16, b: 8 },
    ]);
    setDemoOverChips([
      { label: '1', kind: 'run' },
      { label: '4', kind: 'four' },
    ]);
    setScorePopKey((k) => k + 1);
  };

  // Smoothly trigger paper-to-digital showcase once scrolled into view
  const problemRef = useRef<HTMLElement>(null);
  useEffect(() => {
    const el = problemRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const obs = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          const timer = window.setTimeout(() => setTransformed(true), 650);
          obs.disconnect();
          return () => window.clearTimeout(timer);
        }
      },
      { threshold: 0.35 }
    );
    obs.observe(el);
    return () => obs.disconnect();
  }, []);

  const handleShowcaseAppend = (event: MatchEvent) => {
    setShowcaseMatch((prev) => ({
      ...prev,
      innings: prev.innings.map((inn, i) =>
        i === prev.activeInningsIndex ? { ...inn, events: [...inn.events, event] } : inn
      ),
    }));
  };

  const handleShowcaseUndo = () => {
    setShowcaseMatch((prev) => ({
      ...prev,
      innings: prev.innings.map((inn, i) =>
        i === prev.activeInningsIndex ? { ...inn, events: inn.events.slice(0, -1) } : inn
      ),
    }));
  };

  const handleShowcaseTeams = (teams: [Team, Team]) => {
    setShowcaseMatch((prev) => ({ ...prev, teams }));
  };

  const demoOversText = `${Math.floor(demoLegalBalls / 6)}.${demoLegalBalls % 6}`;
  const demoCRR = demoLegalBalls > 0 ? ((demoRuns / demoLegalBalls) * 6).toFixed(2) : '0.00';

  return (
    <div ref={containerRef} className="min-h-dvh bg-white text-[#0f1713] overflow-x-clip">
      {/* 1. Navigation */}
      <header className="sticky top-0 z-40 h-16 bg-white/95 backdrop-blur-md border-b border-[#d5ddd7]">
        <div className="mx-auto max-w-6xl h-full px-4 sm:px-6 flex items-center justify-between gap-4">
          <a href="#top" className="inline-flex items-center gap-2 font-display text-xl font-extrabold tracking-tight text-[#145c38]">
            <CricketBallIcon className="w-5 h-5" />
            <span>Crease</span>
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-semibold text-[#4a5750]">
            <a href="#features" className="hover:text-[#145c38] transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-[#145c38] transition-colors">
              How It Works
            </a>
            <button
              type="button"
              onClick={onTryProduct}
              className="hover:text-[#145c38] transition-colors"
            >
              Try Product
            </button>
          </nav>

          <div className="hidden md:flex items-center gap-3">
            <button
              type="button"
              onClick={onGetStarted}
              className="min-h-[40px] px-4 rounded-xl bg-[#145c38] hover:bg-[#0e462a] text-white text-sm font-bold transition-colors"
            >
              Get Started
            </button>
          </div>

          <button
            type="button"
            onClick={() => setMenuOpen((v) => !v)}
            className="md:hidden min-w-[44px] min-h-[44px] rounded-xl flex items-center justify-center text-[#0f1713] hover:bg-[#ebf0ec]"
            aria-label="Toggle menu"
          >
            {menuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        </div>

        {menuOpen && (
          <div className="md:hidden bg-white border-b border-[#d5ddd7] px-4 py-4 space-y-2 shadow-lg">
            <a
              href="#features"
              onClick={() => setMenuOpen(false)}
              className="block py-2.5 text-sm font-semibold text-[#0f1713]"
            >
              Features
            </a>
            <a
              href="#how-it-works"
              onClick={() => setMenuOpen(false)}
              className="block py-2.5 text-sm font-semibold text-[#0f1713]"
            >
              How It Works
            </a>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onTryProduct();
              }}
              className="block w-full text-left py-2.5 text-sm font-semibold text-[#145c38]"
            >
              Try Product
            </button>
            <button
              type="button"
              onClick={() => {
                setMenuOpen(false);
                onGetStarted();
              }}
              className="w-full min-h-[46px] mt-2 rounded-xl bg-[#145c38] text-white text-sm font-bold"
            >
              Get Started
            </button>
          </div>
        )}
      </header>

      {/* 2. Hero */}
      <section id="top" className="relative min-h-[540px] sm:min-h-[600px] flex items-center overflow-hidden bg-[#0c2e1c]">
        <img
          src="/src/assets/images/cricket_ground_hero_1798183256615.jpg"
          alt="Lush green cricket ground with pitch, stumps, and twilight stadium lights"
          className="absolute inset-0 w-full h-full object-cover object-center"
          referrerPolicy="no-referrer"
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(105deg, rgba(10, 38, 23, 0.90) 0%, rgba(12, 46, 28, 0.72) 55%, rgba(12, 46, 28, 0.45) 100%)',
          }}
        />

        <div className="relative z-10 mx-auto max-w-6xl w-full px-4 sm:px-6 py-20 sm:py-28">
          <div className="max-w-2xl">
            <h1 className="font-display text-4xl sm:text-6xl font-extrabold text-white tracking-tight leading-[1.05]">
              Score every ball.{' '}
              <span className="text-[#86efac]">Skip the paper.</span>
            </h1>
            <p className="mt-5 text-base sm:text-xl text-white/90 leading-relaxed max-w-xl">
              Tap runs, extras, and wickets from one screen. Automatic rules, live run rates,
              full scorecards, and group-to-knockout tournaments—working offline right at the ground.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row sm:flex-wrap gap-3">
              <button
                type="button"
                onClick={onGetStarted}
                className="min-h-[52px] px-7 rounded-xl bg-[#b91c1c] hover:bg-[#991b1b] active:scale-[0.98] text-white text-base font-bold inline-flex items-center justify-center gap-2 transition-all shadow-lg"
              >
                Get Started
                <ArrowRight className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={onTryProduct}
                className="min-h-[52px] px-7 rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur-sm border border-white/40 active:scale-[0.98] text-white text-base font-bold inline-flex items-center justify-center gap-2 transition-all"
              >
                <Play className="w-4 h-4" />
                Try Product
              </button>
              <a
                href={APK_DOWNLOAD_URL}
                download={APK_FILENAME}
                onClick={handleDownloadApp}
                className="min-h-[52px] px-7 rounded-xl bg-[#145c38]/90 hover:bg-[#145c38] backdrop-blur-sm border border-[#86efac]/50 active:scale-[0.98] text-white text-base font-bold inline-flex items-center justify-center gap-2 transition-all shadow-lg"
              >
                <AndroidIcon className="w-5 h-5 text-[#86efac]" />
                Download App
              </a>
            </div>
            {downloadNotice && (
              <p
                role="status"
                className="mt-3 text-xs sm:text-sm font-semibold text-[#fef08a]"
              >
                {downloadNotice}
              </p>
            )}
          </div>
        </div>

        {/* Rolling cricket ball accent */}
        <div className="absolute bottom-3 left-0 right-0 pointer-events-none overflow-hidden h-7">
          <div className="animate-ball-roll inline-block">
            <CricketBallIcon className="w-6 h-6 drop-shadow-md" />
          </div>
        </div>
      </section>

      {/* 3. Problem — Messy Paper Sheet -> Clean Digital Scorecard */}
      <section ref={problemRef} className="bg-[#f4f6f4] py-16 sm:py-24 border-b border-[#d5ddd7]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
            <div className="lg:col-span-5 reveal-up">
              <h2 className="font-display text-3xl sm:text-4xl font-extrabold text-[#0f1713] tracking-tight">
                Paper scorebooks break down fast on match day.
              </h2>
              <ul className="mt-6 space-y-3.5 text-sm sm:text-base text-[#4a5750]">
                {[
                  'Sheets tear in the wind or soak through in rain',
                  'Totals get added wrong when overs run close',
                  'Run rates have to be worked out by hand',
                  'Extras, no balls, and strike changes get mixed up',
                  'Old scorecards disappear in a kit bag after the game',
                ].map((item) => (
                  <li key={item} className="flex items-start gap-3">
                    <span className="mt-1.5 w-2 h-2 rounded-full bg-[#b91c1c] shrink-0" />
                    <span>{item}</span>
                  </li>
                ))}
              </ul>

              <button
                type="button"
                onClick={() => setTransformed((t) => !t)}
                className="mt-7 min-h-[44px] px-5 rounded-xl border border-[#145c38] text-[#145c38] hover:bg-[#e3f0e8] text-sm font-bold transition-colors"
              >
                {transformed ? 'Show messy paper sheet' : 'Transform to digital'}
              </button>
            </div>

            <div className="lg:col-span-7 reveal-up">
              <div className="relative min-h-[300px] sm:min-h-[320px]">
                {/* Messy Paper Sheet */}
                <div
                  className={`rounded-2xl border-2 border-[#cbbba0] bg-[#fbf5e6] p-5 sm:p-6 shadow-md transition-all duration-700 ${
                    transformed
                      ? 'opacity-0 scale-95 -rotate-3 pointer-events-none absolute inset-0'
                      : 'opacity-100 scale-100 rotate-1 relative'
                  }`}
                >
                  <div className="flex items-center justify-between border-b border-dashed border-[#a69273] pb-2">
                    <span className="font-mono text-xs text-[#6f5e45] line-through">
                      Ov 4: 1 . Wd 4 ? 2 nb
                    </span>
                    <span className="font-mono text-xs font-bold text-[#b91c1c] rotate-2">
                      wet corner!
                    </span>
                  </div>
                  <div className="mt-4 space-y-3 font-mono text-sm text-[#4a3f2f]">
                    <p>Arjun: 4 1 0 6 <span className="line-through">2</span> 4 = 15? (17?)</p>
                    <p className="pl-3 -rotate-1">Extras: wd+1, nb+1+1?, lb ?? </p>
                    <p className="text-[#b91c1c]">Total: 61/3 <span className="line-through">59/3</span> wait 63/3</p>
                    <p className="text-xs text-[#7c6a50] italic pt-2">
                      Who is on strike next over? Check ball 5...
                    </p>
                  </div>
                  <div className="mt-5 h-3 w-40 rounded-full bg-[#38bdf8]/20 blur-[1px]" />
                </div>

                {/* Clean Digital Scorecard */}
                <div
                  className={`rounded-2xl border border-[#145c38]/30 bg-white p-5 sm:p-6 shadow-xl transition-all duration-700 ${
                    transformed
                      ? 'opacity-100 scale-100 rotate-0 relative'
                      : 'opacity-0 scale-95 rotate-2 pointer-events-none absolute inset-0'
                  }`}
                >
                  <div className="flex items-center justify-between pb-3 border-b border-[#d5ddd7]">
                    <div>
                      <p className="text-xs font-semibold text-[#4a5750]">Ridgeview XI · Innings 1</p>
                      <p className="font-display text-3xl font-extrabold text-[#0f1713] tabular-nums">
                        63/3 <span className="font-mono text-base font-bold text-[#4a5750]">(5.0 ov)</span>
                      </p>
                    </div>
                    <div className="text-right">
                      <p className="text-xs font-semibold text-[#4a5750]">CRR</p>
                      <p className="font-mono text-xl font-bold text-[#145c38] tabular-nums">12.60</p>
                    </div>
                  </div>
                  <div className="mt-4 divide-y divide-[#ebf0ec] text-sm">
                    <div className="flex items-center justify-between py-2">
                      <span className="font-bold text-[#0f1713]">Owen Hayes *</span>
                      <span className="font-mono font-bold tabular-nums text-[#0f1713]">26 (11) · SR 236</span>
                    </div>
                    <div className="flex items-center justify-between py-2">
                      <span className="font-semibold text-[#4a5750]">Marcus Cole</span>
                      <span className="font-mono tabular-nums text-[#4a5750]">1 (1) · SR 100</span>
                    </div>
                    <div className="flex items-center justify-between py-2 text-xs">
                      <span className="text-[#4a5750]">Extras (wd 1, nb 1, lb 1)</span>
                      <span className="font-mono font-bold text-[#0f1713]">3</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* 4. Features */}
      <section id="features" className="py-16 sm:py-24 bg-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl reveal-up">
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0f1713]">
              Everything needed at the boundary table.
            </h2>
            <p className="mt-3 text-base text-[#4a5750]">
              Built for club matches, weekend leagues, and full knockouts—without clutter.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-x-8 gap-y-10">
            {FEATURES.map((f) => {
              const Icon = f.icon;
              return (
                <div key={f.title} className="reveal-up">
                  <div className="w-10 h-10 rounded-xl bg-[#e3f0e8] text-[#145c38] flex items-center justify-center">
                    <Icon className="w-5 h-5" />
                  </div>
                  <h3 className="mt-4 text-lg font-bold text-[#0f1713]">{f.title}</h3>
                  <p className="mt-1.5 text-sm text-[#4a5750] leading-relaxed">{f.description}</p>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* 5. How It Works */}
      <section id="how-it-works" className="py-16 sm:py-24 bg-[#145c38] text-white">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-xl reveal-up">
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
              From coin toss to final scorecard in four steps.
            </h2>
          </div>

          <div className="mt-12 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-8">
            {HOW_IT_WORKS.map((item) => (
              <div key={item.step} className="reveal-up border-t border-white/25 pt-5">
                <span className="font-mono text-sm font-bold text-[#86efac]">{item.step}</span>
                <h3 className="mt-2 text-xl font-bold">{item.title}</h3>
                <p className="mt-2 text-sm text-white/80 leading-relaxed">{item.description}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 6. Scorecard Showcase (Built from real app components!) */}
      <section className="py-16 sm:py-24 bg-[#f4f6f4] border-b border-[#d5ddd7]">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-2xl reveal-up">
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0f1713]">
              See the real product before you sign up.
            </h2>
            <p className="mt-3 text-base text-[#4a5750]">
              Live previews rendered directly from the app’s actual scoring engine and sample match data.
            </p>
          </div>

          <div className="mt-8 flex items-center gap-2 overflow-x-auto pb-1">
            {(
              [
                { id: 'dashboard', label: 'Live dashboard' },
                { id: 'batting', label: 'Batting card' },
                { id: 'bowling', label: 'Bowling card' },
                { id: 'points', label: 'Points table' },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setShowcaseTab(tab.id)}
                className={`min-h-[42px] px-4 rounded-xl text-sm font-bold whitespace-nowrap transition-colors ${
                  showcaseTab === tab.id
                    ? 'bg-[#145c38] text-white'
                    : 'bg-white text-[#4a5750] border border-[#d5ddd7] hover:text-[#0f1713]'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="mt-5 rounded-3xl border border-[#d5ddd7] bg-[#f4f6f4] overflow-hidden shadow-lg">
            {showcaseTab === 'dashboard' && (
              <div className="bg-[var(--canvas)] text-[var(--ink)] max-h-[620px] overflow-y-auto">
                <ScoringDashboard
                  match={showcaseMatch}
                  onAppendEvent={handleShowcaseAppend}
                  onUndo={handleShowcaseUndo}
                  onUpdateTeams={handleShowcaseTeams}
                  onOpenScorecard={() => setShowcaseTab('batting')}
                />
              </div>
            )}

            {(showcaseTab === 'batting' || showcaseTab === 'bowling') && (
              <div className="bg-[var(--canvas)] text-[var(--ink)] max-h-[620px] overflow-y-auto">
                <ScorecardView
                  match={showcaseMatch}
                  onBack={() => setShowcaseTab('dashboard')}
                  onUpdateTeams={handleShowcaseTeams}
                />
              </div>
            )}

            {showcaseTab === 'points' && (
              <div className="bg-white p-5 sm:p-8 overflow-x-auto">
                <div className="mb-4">
                  <h3 className="text-lg font-extrabold text-[#0f1713]">{sampleTour.tournament.name}</h3>
                  <p className="text-xs text-[#4a5750]">{sampleTour.tournament.venue} · Sample group standings</p>
                </div>
                <table className="w-full text-left border-collapse min-w-[460px]">
                  <thead>
                    <tr className="border-b border-[#d5ddd7] bg-[#ebf0ec] text-xs font-semibold text-[#4a5750]">
                      <th className="py-3 px-4">Team</th>
                      <th className="py-3 px-3 text-right">P</th>
                      <th className="py-3 px-3 text-right">W</th>
                      <th className="py-3 px-3 text-right">L</th>
                      <th className="py-3 px-3 text-right">T</th>
                      <th className="py-3 px-3 text-right">NR</th>
                      <th className="py-3 px-3 text-right">Pts</th>
                      <th className="py-3 px-4 text-right">NRR</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#ebf0ec] text-sm">
                    {sampleTable.map((row, idx) => (
                      <tr key={row.teamId} className={idx < 2 ? 'bg-[#e3f0e8]/35' : ''}>
                        <td className="py-3 px-4 font-bold text-[#0f1713]">{row.teamName}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#4a5750]">{row.played}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#0f1713]">{row.won}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#4a5750]">{row.lost}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#4a5750]">{row.tied}</td>
                        <td className="py-3 px-3 text-right font-mono tabular-nums text-[#4a5750]">{row.noResult}</td>
                        <td className="py-3 px-3 text-right font-mono font-extrabold tabular-nums text-[#145c38]">{row.points}</td>
                        <td className="py-3 px-4 text-right font-mono text-xs tabular-nums text-[#0f1713]">
                          {formatNRR(row.nrr)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      </section>

      {/* 7. Interactive Mini Demo */}
      <section className="py-16 sm:py-24 bg-white">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 text-center">
          <div className="reveal-up">
            <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0f1713]">
              Try five deliveries right here.
            </h2>
            <p className="mt-3 text-base text-[#4a5750]">
              Tap any button below and watch the score, over progress, and striker rotate automatically.
            </p>
          </div>

          <div className="mt-8 rounded-3xl border border-[#d5ddd7] bg-[#f4f6f4] p-5 sm:p-8 text-left shadow-sm reveal-up">
            <div className="flex items-start justify-between gap-4">
              <div>
                <p className="text-xs font-semibold text-[#4a5750]">Harbor CC · Mini Demo</p>
                <p
                  key={scorePopKey}
                  className="mt-1 font-display text-5xl font-extrabold text-[#0f1713] tabular-nums animate-score-pop"
                >
                  {demoRuns}/{demoWickets}
                </p>
                <p className="mt-1 font-mono text-sm font-bold text-[#4a5750] tabular-nums">
                  {demoOversText} overs · CRR {demoCRR}
                </p>
              </div>
              <button
                type="button"
                onClick={resetDemo}
                className="min-h-[40px] px-3 rounded-xl border border-[#d5ddd7] bg-white hover:bg-[#ebf0ec] text-xs font-bold text-[#4a5750] inline-flex items-center gap-1.5"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            </div>

            <div className="mt-5 grid grid-cols-2 gap-3">
              {demoBatters.map((b, i) => {
                const onStrike = i === demoStrikerIdx;
                return (
                  <div
                    key={i}
                    className={`rounded-2xl border p-3 transition-colors ${
                      onStrike
                        ? 'border-[#145c38] bg-[#e3f0e8]'
                        : 'border-[#d5ddd7] bg-white'
                    }`}
                  >
                    <p className={`text-xs truncate ${onStrike ? 'font-extrabold text-[#145c38]' : 'font-semibold text-[#4a5750]'}`}>
                      {b.name}{onStrike ? ' *' : ''}
                    </p>
                    <p className="mt-1 font-mono text-lg font-bold text-[#0f1713] tabular-nums">
                      {b.r} <span className="text-xs font-normal text-[#4a5750]">({b.b})</span>
                    </p>
                  </div>
                );
              })}
            </div>

            <div className="mt-4 flex items-center gap-1.5 min-h-[34px] overflow-x-auto">
              <span className="text-xs font-semibold text-[#4a5750] mr-1">This over:</span>
              {demoOverChips.map((chip, idx) => (
                <span
                  key={`${chip.label}_${idx}`}
                  className={`inline-flex items-center justify-center min-w-[30px] h-7 px-2 rounded-full font-mono text-xs font-bold ${
                    chip.kind === 'four'
                      ? 'bg-[#145c38] text-white'
                      : chip.kind === 'six'
                      ? 'bg-[#0f1713] text-white'
                      : chip.kind === 'wide'
                      ? 'bg-[#fef3c7] text-[#b45309] border border-[#b45309]'
                      : chip.kind === 'wicket'
                      ? 'bg-[#b91c1c] text-white'
                      : 'bg-white text-[#0f1713] border border-[#d5ddd7]'
                  }`}
                >
                  {chip.label}
                </span>
              ))}
            </div>

            <div className="mt-6 grid grid-cols-5 gap-2">
              {(['1', '4', '6', 'Wide', 'Wicket'] as const).map((btn) => (
                <button
                  key={btn}
                  type="button"
                  onClick={() => handleDemoTap(btn)}
                  className={`min-h-[54px] rounded-xl font-bold text-sm sm:text-base active:scale-95 transition-transform ${
                    btn === 'Wicket'
                      ? 'bg-[#b91c1c] hover:bg-[#991b1b] text-white'
                      : btn === '4'
                      ? 'bg-[#145c38] hover:bg-[#0e462a] text-white'
                      : btn === '6'
                      ? 'bg-[#0f1713] hover:bg-[#243029] text-white'
                      : btn === 'Wide'
                      ? 'bg-[#fef3c7] border border-[#b45309] text-[#b45309]'
                      : 'bg-white border border-[#d5ddd7] text-[#0f1713] hover:border-[#145c38]'
                  }`}
                >
                  {btn}
                </button>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* 8. FAQ */}
      <section className="py-16 sm:py-24 bg-[#f4f6f4] border-t border-[#d5ddd7]">
        <div className="mx-auto max-w-3xl px-4 sm:px-6">
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0f1713] text-center reveal-up">
            Frequently asked questions
          </h2>

          <div className="mt-10 divide-y divide-[#d5ddd7] border-y border-[#d5ddd7]">
            {FAQS.map((faq, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={faq.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full py-5 flex items-center justify-between gap-4 text-left"
                  >
                    <span className="font-bold text-base text-[#0f1713]">{faq.q}</span>
                    <ChevronDown
                      className={`w-5 h-5 text-[#4a5750] shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <p className="pb-5 text-sm sm:text-base text-[#4a5750] leading-relaxed">
                      {faq.a}
                    </p>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Final Call to Action */}
      <section className="py-16 sm:py-20 bg-[#0f1713] text-white text-center">
        <div className="mx-auto max-w-3xl px-4 sm:px-6 reveal-up">
          <CricketBallIcon className="w-9 h-9 mx-auto mb-5" />
          <h2 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight">
            Ready for the next first ball?
          </h2>
          <p className="mt-3 text-base text-white/75 max-w-lg mx-auto">
            Create a free account to sync matches across devices, or launch the guest scorer with no login.
          </p>
          <div className="mt-8 flex flex-col sm:flex-row sm:flex-wrap justify-center gap-3">
            <button
              type="button"
              onClick={onGetStarted}
              className="min-h-[52px] px-7 rounded-xl bg-[#b91c1c] hover:bg-[#991b1b] text-white text-base font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              Get Started
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onTryProduct}
              className="min-h-[52px] px-7 rounded-xl border border-white/30 hover:bg-white/10 text-white text-base font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              Try Product
            </button>
            <a
              href={APK_DOWNLOAD_URL}
              download={APK_FILENAME}
              onClick={handleDownloadApp}
              className="min-h-[52px] px-7 rounded-xl bg-[#145c38] hover:bg-[#0e462a] border border-[#86efac]/40 text-white text-base font-bold inline-flex items-center justify-center gap-2 transition-colors"
            >
              <AndroidIcon className="w-5 h-5 text-[#86efac]" />
              Download App
            </a>
          </div>
          {downloadNotice && (
            <p
              role="status"
              className="mt-3 text-xs sm:text-sm font-semibold text-[#fef08a]"
            >
              {downloadNotice}
            </p>
          )}
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-[#0b100e] text-white/70 border-t border-white/10 py-10">
        <div className="mx-auto max-w-6xl px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-4 text-sm">
          <div className="inline-flex items-center gap-2 font-display font-bold text-white">
            <CricketBallIcon className="w-4 h-4" />
            <span>Crease — Cricket Scorer</span>
          </div>
          <div className="flex items-center gap-6">
            <a href="#features" className="hover:text-white transition-colors">
              Features
            </a>
            <a href="#how-it-works" className="hover:text-white transition-colors">
              How It Works
            </a>
            <button
              type="button"
              onClick={onOpenPrivacy}
              className="hover:text-white transition-colors"
            >
              Privacy Policy
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
};
