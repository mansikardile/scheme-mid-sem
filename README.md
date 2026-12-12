# Scheme Sathi — Universal Welfare, Scholarship & GR Discovery Platform 🇮🇳

> **Scheme Sathi** is an intelligent welfare, scholarship, and Government Resolution (GR) discovery platform for Indian citizens. It evaluates citizen profiles across **28 eligibility parameters** against **Central, Maharashtra State (MahaDBT2), AICTE, Buddy4Study, myScheme, and Corporate CSR schemes**, backed by **AWS Cognito**, **AWS DynamoDB**, **Google Gemini Flash-Lite**, and an automated **7-day MahaDBT2 HTML & GR parser**.

---

## 🌟 Key Features

- **Prioritized Multi-Source Scheme Discovery:** Aggregates MahaDBT2 & Farmer schemes (**180** live-synced), Buddy4Study/AICTE (**120+** AICTE references), myScheme (`allSchemes.json`), and CSR grants, prioritized in the order: **MahaDBT → Buddy4Study → myScheme**.
- **28-Parameter Eligibility Engine (`src/utils/matchingEngine.ts`):** Evaluates state domicile, age, gender, caste/social category, annual family income, education level, occupation/farmer landholding, disability percentage, and defence/minority status.
- **Official GR (शासन निर्णय) Notifications Center (`src/components/NotificationsModal.tsx`):** Indexes **147 official MahaDBT2 GR PDFs** sorted newest-first with portal filtering, keyword search, and direct View/Download PDF links.
- **Gemini Flash-Lite AI & Multilingual Voice Assistant (`server/gemini.mjs`, `src/components/VoiceSchemeAssistantModal.tsx`):** Streaming SSE chat assistant and multilingual speech-to-text / text-to-speech helper with citizen profile context.
- **Silent Email + Calendar Invite Alerts (`server/notifications.mjs`):** Saving a scheme or clicking **Remind Me** sends a Gmail SMTP email containing an embedded RFC 5545 `METHOD:REQUEST` iCalendar (`.ics`) invite addressed to your registered email so Google Calendar can add it automatically without popups.
- **Light & Dark Mode + Mobile-Responsive UI:** Glassmorphic Tailwind UI with Lenis smooth scrolling (`data-lenis-prevent` inside modals) and Spline 3D visuals.

---

## 🏗️ Tech Stack

### Frontend
- **Framework:** React `19.2` + TypeScript `~6.0.2`
- **Build Tool:** Vite `8.3`
- **Styling & UI:** TailwindCSS `3.4`, Lucide React (`lucide-react`), `clsx`, `tailwind-merge`
- **Animations & 3D:** Framer Motion `13.4`, Lenis (`lenis`), Spline (`@splinetool/react-spline`), `canvas-confetti`
- **Voice & Speech:** Web Speech API (`src/utils/speechHelper.ts`)

### Backend & Security
- **Runtime & API Server:** Node.js `22` + Express `5.3` (`server/index.mjs`)
- **Middleware:** `compression` (with SSE passthrough for `/api/chat`), `cookie-parser`
- **Security Hardening:** `x-powered-by` disabled, `trust proxy` enabled, security headers (`X-Frame-Options: SAMEORIGIN`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`), and per-IP sliding-window rate limiters on `/api/auth` (30 req / 5 min), `/api/chat` (40 req / 5 min), and `/api` (200 req / 5 min).

### Cloud, Database & Auth (AWS)
- **Authentication:** Amazon Cognito (`@aws-sdk/client-cognito-identity-provider`, `aws-jwt-verify`) with `httpOnly` cookie sessions (`server/auth.mjs`)
- **Database:** Amazon DynamoDB (`@aws-sdk/client-dynamodb`, `@aws-sdk/lib-dynamodb`) in `ap-southeast-2` (`server/db.mjs`)
- **Hosting & CI/CD:** Multi-stage Docker (`Dockerfile`) → **Amazon Lightsail Containers** (`scheme-sathi`) via GitHub Actions (`.github/workflows/deploy-lightsail.yml`)

### AI & Notifications
- **LLM:** Google Gemini Flash-Lite (`server/gemini.mjs`)
- **Email & Calendar Invites:** Nodemailer `10.6` over Gmail SMTP with embedded `icalEvent` (`server/notifications.mjs`)

---

## ⚙️ MahaDBT2 HTML Parser Algorithm & 7-Day Auto-Sync

Implemented in [`server/mahadbtSync.mjs`](server/mahadbtSync.mjs), the parser keeps MahaDBT2 and Farmer schemes plus official GR PDFs fresh without requiring a headless browser:

1. **Multi-Portal Fetching (`fetchPortalSchemes` & `fetchMahadbtFarmerSchemes`):**
   - Fetches server-rendered HTML from all 6 MahaDBT2 portals (`/en/college-student`, `/en/school-student`, `/en/farmer`, `/en/pensioner`, `/en/divyang`, `/en/others`) with a 20s `AbortSignal.timeout`.
   - Fetches the Farmer portal (`AgriLogin` with `ChangeLanguage?lang=en` session cookie).
2. **Table & Modal Extraction (`extractSections`):**
   - Matches each `<tr data-index="N">` row to extract `department`, `howToApplyNote`, and `title`.
   - Extracts pre-rendered modal blocks by ID: `details-modal-N`, `benefit-modal-N`, and `grs-modal-N`.
   - Strips scripts, styles, and HTML tags via `cleanHtmlText()`, normalizing structured sections (`description`, `benefits`, `eligibility`, `documents required`, `application timeline`, `renewal policy`).
3. **GR (शासन निर्णय) PDF Extraction:**
   - Parses `grs-modal-N` table rows to extract `fileName`, `date`, and `/documents/...` PDF URLs, deduplicates by `pdfUrl`, and sorts newest-first.
4. **Eligibility Rule Inference:**
   - `parseMaxIncome()` extracts income ceilings in Lakhs or Rupees (e.g., `2.5 lakh` → `250000`, `8 lakh` → `800000`).
   - `parseMaxBenefit()` extracts the highest monetary benefit value.
   - `inferCastes()` & `inferCategories()` classify `SC`, `ST`, `OBC/VJNT/SBC/SEBC`, `EWS`, `Minority`, and target segments (`student`, `women`, `disability`, `farmer`, `senior_citizen`, `housing`, `healthcare`, `unemployed`).
   - `parseDocuments()` converts bulleted document text into structured `{ name, description, mandatory }` objects.
5. **7-Day Auto-Sync Schedule (`server/index.mjs`):**
   - `SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000`.
   - Checks `isSyncDue()` **5 seconds after server startup**, **every 12 hours** (`setInterval`), and on `GET /api/schemes/mahadbt`. Manual sync is also available via `POST /api/schemes/mahadbt/sync`.
   - *(Note: myScheme, Buddy4Study, AICTE, and CSR datasets are bundled in `src/data/` and do not auto-sync every 7 days.)*

---

## 💾 Where Data Is Stored

### Local / Bundled Scheme Datasets (`src/data/`)
| File | Purpose |
|---|---|
| `src/data/mahadbtSchemes.json` | Live-synced MahaDBT2 & Farmer schemes (**180** schemes) |
| `src/data/mahadbtGrs.json` | Extracted official MahaDBT2 GR PDFs (**147** records) |
| `src/data/mahadbtSyncMeta.json` | Sync timestamps (`lastSyncedAt`, `nextSyncAfter`) & portal counts |
| `src/data/buddy4studySchemes.json` | Buddy4Study & AICTE scholarship schemes |
| `src/data/allSchemes.json` | Central / myScheme welfare schemes dataset |
| `src/data/schemesData.ts` & `privateSchemesData.ts` | Core government & corporate CSR schemes |
| `src/data/questionnaireData.ts` | 28-parameter eligibility questionnaire schema |

### Cloud User Data (AWS DynamoDB)
- **Table `scheme_sathi_users` (`ap-southeast-2`):** Stores each authenticated citizen's profile, questionnaire answers, and shortlisted `savedSchemeIds` via `server/db.mjs`.

---

## 🔌 API Endpoints (`server/index.mjs`)

- `GET /health` — Service health & integration status (`cognito`, `dynamodb`, `gemini`)
- `POST /api/auth/*` — Cognito signup, email OTP verification, login, logout, session refresh
- `GET/PUT /api/profile` — Read/save citizen profile & 28-parameter answers (DynamoDB)
- `GET/PUT /api/saved-schemes` — Read/save shortlisted scheme IDs (DynamoDB)
- `POST /api/chat` & `GET /api/chat/status` — Gemini Flash-Lite SSE streaming assistant
- `POST /api/notifications/send` & `GET /api/notifications/status` — Gmail SMTP email + embedded `.ics` calendar invite
- `GET /api/schemes/mahadbt` & `POST /api/schemes/mahadbt/sync` — MahaDBT2 schemes & 7-day sync trigger
- `GET /api/schemes/gr-notifications` — Official MahaDBT2 GR PDFs & sync metadata

---

## 🚀 Running Locally

```bash
# 1. Install dependencies
npm install

# 2. Configure .env (AWS Cognito, DynamoDB, GEMINI_API_KEY, SMTP_USER, SMTP_PASS)
cp .env.example .env

# 3. Start Backend API (port 8080)
node --env-file-if-exists=.env server/index.mjs

# 4. Start Frontend Dev Server (port 5173)
npm run dev

# 5. Production Build & Lint
npm run build
npm run lint
```

---

## ☁️ AWS Deployment (Lightsail Containers + GitHub Actions)

- Containerized with a 2-stage [`Dockerfile`](Dockerfile) (`node:22-alpine`), serving both `dist/` and `server/` + `src/data/` on port `8080`.
- Automated deployment workflow in [`.github/workflows/deploy-lightsail.yml`](.github/workflows/deploy-lightsail.yml) builds `linux/amd64`, pushes to Amazon Lightsail (`scheme-sathi` in `ap-southeast-2`), and preserves existing runtime environment secrets. See [`AWS_DEPLOYMENT.md`](AWS_DEPLOYMENT.md) for full details.

---

## ✅ Feature & Compliance Checklist

| Item | Status | Notes |
|---|---|---|
| GR Changes & Notifications | ✅ Done | 147 official MahaDBT2 GR PDFs in `NotificationsModal.tsx` |
| Database Hosting & Auth | ✅ Done | AWS DynamoDB + AWS Cognito (`ap-southeast-2`) |
| Source Attribution | ✅ Done | Official portal URLs & ministries cited in Footer, Scheme Detail Modal, and GR Modal |
| Disclaimer | ✅ Done | Informational disclaimer displayed in Footer, Scheme Detail Modal, and GR Modal |
| AICTE Schemes | ✅ Bundled | 120 AICTE matches in static datasets *(live AICTE auto-sync not yet automated)* |
| Security & Scalability | ⚙️ Baseline Hardened | Security headers, per-IP rate limiting, compression, `trust proxy` *(formal load/pen-testing planned)* |

---

## 🌐 Official Data Sources & Disclaimer

- **Sources:** [MahaDBT2](https://mahadbt2.maharashtra.gov.in), [myScheme](https://www.myscheme.gov.in), [National Scholarship Portal](https://scholarships.gov.in), [AICTE](https://www.aicte-india.org), and [Buddy4Study](https://www.buddy4study.com).
- **Disclaimer:** Scheme Sathi is an informational discovery and eligibility-matching aid, not an official government portal or legal/financial advisory service. Citizens must verify final eligibility, deadlines, GR updates, and required documents on the official portal before applying.
