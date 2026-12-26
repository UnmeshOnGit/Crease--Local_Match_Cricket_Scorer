# Crease — Cricket Scorer

Offline-first limited-overs cricket scoring and tournament manager following the MCC Laws of Cricket.

## Overview

Crease is a web-based cricket scoring application built with React and Vite. It supports full limited-overs match scoring, tournament management, offline use via PWA, and Firebase-backed sync with email verification. It is designed to run locally, be installed as a PWA, or be deployed to Vercel/AI Studio.

## Features

- Live match scoring for limited-overs cricket (MCC Laws compliant)
- Tournament creation, fixtures, and brackets
- Scorecards, match charts, and result views
- Sharing of matches (Shared Match View)
- Offline-first PWA with service worker caching
- Firebase authentication and Firestore sync
- Email verification flow
- Export (PDF scorecards via jsPDF)
- Profile menu and privacy policy

## Tech Stack

- **Frontend:** React 19, TypeScript 7, Vite 8
- **Styling:** Tailwind CSS 4
- **Icons:** lucide-react
- **Backend/Data:** Firebase (Auth + Firestore)
- **AI:** Google GenAI (`@google/genai`) — server-side Gemini API
- **Export:** jsPDF, jspdf-autotable
- **PWA:** vite-plugin-pwa (Workbox)
- **Testing:** TypeScript type-check (`tsc --noEmit`)

## Prerequisites

- Node.js (LTS recommended)
- npm (or bun — `bun.lock` is included)
- A Firebase project (see configuration below)
- (Optional) A Gemini API key for AI features

## Getting Started

1. **Clone the repository**

   ```bash
   git clone <repo-url>
   cd "crease — cricket scorer v2.0"
   ```

2. **Install dependencies**

   ```bash
   npm install
   # or
   bun install
   ```

3. **Configure environment**

   Copy `.env.example` to `.env.local` and fill in values:

   ```bash
   cp .env.example .env.local
   ```

   Required variables (see `.env.example`):

   - `GEMINI_API_KEY` — Gemini API key (injected by AI Studio at runtime; configure locally if using AI features)
   - `APP_URL` — the URL where the app is hosted (used for self-referential links, OAuth callbacks, API endpoints)

4. **Configure Firebase**

   Edit `firebase-applet-config.json` with your Firebase project credentials. Firestore rules live in `firestore.rules` and the data model in `firebase-blueprint.json`. See `security_spec.md` for security details.

5. **Run the development server**

   ```bash
   npm run dev
   ```

   The app starts at `http://localhost:3000` (host `0.0.0.0`).

## Scripts

| Command | Description |
| --- | --- |
| `npm run dev` | Start Vite dev server on port 3000 |
| `npm run build` | Production build (outputs to `dist/`) |
| `npm run preview` | Preview the production build |
| `npm run clean` | Remove `dist/` and `server.js` |
| `npm run lint` | TypeScript type-check (`tsc --noEmit`) |

## Project Structure

```
.
├── src/
│   ├── App.tsx                 # Root component
│   ├── main.tsx                # Entry point
│   ├── index.css               # Global styles
│   ├── components/             # UI views (scoring, tournaments, auth, etc.)
│   ├── engine/                 # Cricket scoring rules & tournament logic (with tests)
│   ├── hooks/                  # React hooks (e.g. PWA install)
│   └── lib/                    # Firebase, storage, sync, export, sample data
├── public/                     # Static assets & PWA icons
├── firestore.rules             # Firestore security rules
├── firebase-blueprint.json     # Data model
├── security_spec.md            # Security specification
├── vite.config.ts              # Vite + PWA configuration
├── tsconfig.json
└── package.json
```

## Firebase & Security

- Authentication and Firestore sync are configured in `src/lib/firebase.ts`.
- Security rules are defined in `firestore.rules`; the security model is documented in `security_spec.md`.
- Email verification flow is implemented in `src/components/EmailVerificationPage.tsx` and `src/lib/emailVerification.ts`.

## Offline / PWA

The app is configured as a PWA via `vite-plugin-pwa` (see `vite.config.ts`). Assets are cached with Workbox, and Google Fonts are cached `CacheFirst`. The service worker auto-updates. The app can be installed on supported browsers and runs offline for cached content.

## Deployment

### Vercel

`vercel.json` is included for Vercel deployment. Build with `npm run build` and deploy the `dist/` output.

### AI Studio

The app is also runnable in Google AI Studio. `metadata.json` declares the app name and capabilities. AI Studio injects `GEMINI_API_KEY` and `APP_URL` at runtime.

## Environment Variables

| Variable | Description |
| --- | --- |
| `GEMINI_API_KEY` | Gemini API key (server-side, injected by AI Studio) |
| `APP_URL` | Hosted URL of the app |

See `.env.example` for the full template. Note `.env*` files are gitignored except `.env.example`.

## Testing

Run the type-checker:

```bash
npm run lint
```

Engine tests live in `src/engine/rules.test.ts` and `src/engine/tournament.test.ts`.

## Contributing

1. Fork and create a feature branch.
2. Run `npm run lint` before committing.
3. Open a pull request describing your changes.

## License

No license specified. Add a `LICENSE` file if you intend to open-source this project.
