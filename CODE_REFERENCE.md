# Scheme Sathi — Function & Code Reference

Complete index of every backend & frontend module, where each function/component/route is stored (with exact line numbers), and its core code pattern.

---

## 1. Backend Server (`server/`)

### `server/index.mjs` — Express App, Security, API Routes & 7-Day Sync Scheduler
- **Security Headers & Rate Limiting** (`lines 34–74`)
  ```js
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use('/api/auth', createRateLimiter(5 * 60 * 1000, 30));
  app.use('/api/chat', createRateLimiter(5 * 60 * 1000, 40));
  app.use('/api', createRateLimiter(5 * 60 * 1000, 200));
  ```
- **Health Check** (`GET /health`, `line 97`): Returns `{ ok: true, services: { cognito, dynamodb, gemini } }`.
- **Profile Routes** (`GET /api/profile` `line 118`, `PUT /api/profile` `line 131`): Reads/writes citizen profile & 28-parameter answers in DynamoDB (`requireAuth`).
- **Saved Schemes Routes** (`GET /api/saved-schemes` `line 147`, `PUT /api/saved-schemes` `line 157`): Persists shortlisted scheme IDs in DynamoDB.
- **MahaDBT2 & GR Routes**:
  - `GET /api/schemes/mahadbt` (`line 168`): Checks `isSyncDue()` and returns live or stored MahaDBT2 schemes.
  - `GET /api/schemes/gr-notifications` (`line 187`): Returns `{ grs: getStoredMahadbtGrs(), meta: getMahadbtSyncMeta() }`.
  - `POST /api/schemes/mahadbt/sync` (`line 194`): Triggers manual `syncAllMahadbt2Schemes()`.
- **7-Day Auto-Sync Scheduler** (`lines 232–245`):
  ```js
  setTimeout(checkAndSyncMahadbt, 5000);
  setInterval(checkAndSyncMahadbt, 12 * 60 * 60 * 1000);
  ```

---

### `server/mahadbtSync.mjs` — MahaDBT2 & Farmer HTML/GR Parser
- `cleanHtmlText(str)` (`line 28`): Strips `<script>`, `<style>`, tags, and HTML entities while preserving line breaks.
- `toSlug(title)` (`line 50`): Converts a scheme title to a 72-char URL-safe slug.
- `extractSections(modalHtml)` (`line 58`): Regex-parses `<p class="fw-bold ..."><strong>Heading</strong></p><div class="card">...` blocks inside modals.
- `parseMaxIncome(text)` (`line 73`): Extracts income caps in Lakhs (`2.5 lakh` → `250000`) or Rupees.
- `parseMaxBenefit(text)` (`line 89`): Extracts maximum monetary benefit value from benefit/description text.
- `inferCastes(title, text)` (`line 101`): Classifies `SC`, `ST`, `OBC` (including VJNT/SBC/SEBC), `EWS`, `Minority`, or `All`.
- `inferCategories(portal, title, combinedText)` (`line 112`): Assigns categories (`student`, `women`, `disability`, `farmer`, `senior_citizen`, `housing`, `healthcare`, `unemployed`).
- `inferBenefitType(portal, combinedText)` (`line 126`): Maps to `Scholarship & Fee Waiver`, `Direct Cash Transfer`, `Housing / Infrastructure`, `Health & Insurance`, `Skill Training & Certification`, or `Subsidized Loan / Capital`.
- `parseDocuments(docsText)` (`line 139`): Converts bulleted document lines into `{ name, description, mandatory }` items.
- `fetchPortalSchemes(portal)` (`line 167`): Fetches a MahaDBT2 portal page, loops `<tr data-index="N">`, extracts `details-modal-N`, `benefit-modal-N`, and `grs-modal-N` (official GR PDFs).
  ```js
  const grsRegex = new RegExp(`id="grs-modal-${idx}"([\\s\\S]*?)(?=<!--\\s*Tentative Benefit Modal|id="benefit-modal-${idx}")`, 'i');
  ```
- `extractFarmerSection(html, heading)` (`line 315`) & `fetchMahadbtFarmerSchemes()` (`line 325`): Fetches English Farmer portal (`AgriLogin` + `ChangeLanguage?lang=en` cookie) and extracts Agri schemes.
- `getMahadbtSyncMeta()` (`line 430`), `getStoredMahadbtSchemes()` (`line 441`), `getStoredMahadbtGrs()` (`line 452`): Read cached JSON files from `src/data/`.
- `syncAllMahadbt2Schemes()` (`line 466`): Syncs all portals, deduplicates schemes & GRs (sorted newest-first), and writes `mahadbtSchemes.json`, `mahadbtGrs.json`, and `mahadbtSyncMeta.json`.
- `isSyncDue()` (`line 542`): Returns `true` if `SEVEN_DAYS_MS` (7 days) have elapsed since `lastSyncedAt`.

---

### `server/auth.mjs` — AWS Cognito Authentication & Cookie Sessions
- `computeSecretHash(username)` (`line 55`): Computes HMAC-SHA256 `SECRET_HASH` if a Cognito client secret is configured.
- `isHttpsRequest(req)` (`line 63`), `setAuthCookies(req, res, authResult)` (`line 67`), `clearAuthCookies(req, res)` (`line 96`): Manages `httpOnly` JWT cookies (`ss_access_token`, `ss_id_token`, `ss_refresh_token`).
- `authenticateRequest(req, res)` (`line 107`) & `requireAuth(req, res, next)` (`line 169`): Verifies Cognito JWTs via `aws-jwt-verify` and auto-refreshes expired tokens using `REFRESH_TOKEN_AUTH`.
- `mapCognitoError(err)` (`line 189`): Maps Cognito error codes (`UsernameExistsException`, `UserNotConfirmedException`, etc.) to HTTP status & user-friendly messages.
- `createAuthRouter()` (`line 252`): Mounts `GET /session` (`line 266`), `POST /signup` (`line 284`), `POST /confirm` (`line 319`), `POST /resend-code` (`line 388`), `POST /login` (`line 410`), `POST /forgot-password` (`line 465`), `POST /confirm-forgot-password` (`line 487`), and `POST /logout` (`line 514`).

---

### `server/db.mjs` — AWS DynamoDB Persistence (`scheme_sathi_users`)
- `toPublicProfile(item)` (`line 21`): Normalizes DynamoDB item into `{ id, email, fullName, phone, selectedCategory, answers, createdAt, updatedAt }`.
- `getUserRecord(userId)` (`line 39`): `GetCommand` by `userId`.
- `getUserProfileAndSaved(userId)` (`line 49`): Returns `{ profile, savedSchemeIds }`.
- `ensureUserProfile(userId, defaults)` (`line 64`): Creates or updates user record on first login/signup without overwriting existing answers.
- `saveUserProfile(userId, profileData)` (`line 116`): `UpdateCommand` persisting profile fields & 28-parameter `answers`.
- `getSavedSchemes(userId)` (`line 152`) & `saveSavedSchemes(userId, schemeIds)` (`line 157`): Reads/updates `savedSchemeIds`.

---

### `server/gemini.mjs` — Google Gemini Flash-Lite SSE Chat Proxy
- `isTextFlashLiteModel(modelName)` (`line 12`): Validates text Flash-Lite model selection.
- `createGeminiRouter()` (`line 22`):
  - `GET /status` (`line 26`): Reports whether Gemini API key & model are configured.
  - `POST /` (`line 66`): Streams Gemini Flash-Lite responses over Server-Sent Events (`text/event-stream`) with citizen profile & matched scheme context.

---

### `server/notifications.mjs` — Gmail SMTP Email + Embedded Google Calendar Invite
- `getSmtpConfig()` (`line 7`) & `getSmsConfig()` (`line 16`): Reads `SMTP_*` and optional SMS env vars.
- `normalizeIndianPhone(rawPhone)` (`line 35`): Formats 10-digit numbers to `+91...`.
- `resolveReminderDate(deadline)` (`line 45`), `formatIcsUtc(date)` (`line 64`), `escapeIcsText(text)` (`line 76`): Computes reminder timestamp (2 days before deadline at 10:00 AM IST, or +7 days if ongoing).
- `buildCalendarInvite({ toEmail, toName, fromEmail, scheme })` (`line 84`): Generates RFC 5545 `METHOD:REQUEST` VCALENDAR payload with `ATTENDEE` & `VALARM`.
- `sendRealEmail({ toEmail, toName, scheme })` (`line 134`): Sends HTML + text email via Nodemailer with `icalEvent` attached (`filename: 'scheme-reminder.ics'`).
  ```js
  await transporter.sendMail({
    from: `"Scheme Sathi" <${smtp.from}>`,
    to: toEmail,
    subject: `Scheme Sathi Reminder: ${scheme.title}`,
    text: textBody,
    html: htmlBody,
    icalEvent: { filename: 'scheme-reminder.ics', method: 'request', content: icsContent },
  });
  ```
- `sendRealSms({ toPhone, scheme })` (`line 217`): Optional Twilio / Fast2SMS / AWS SNS sender.
- `createNotificationsRouter(requireAuth)` (`line 288`): Mounts `GET /status` (`line 291`) and `POST /send` (`line 301`).

---

### `server/config.mjs` — Environment & Service Configuration
- `isCognitoConfigured()` (`line 13`), `isDynamoConfigured()` (`line 17`), `isGeminiConfigured()` (`line 21`): Checks runtime `.env` / container configuration flags.

---

## 2. Frontend Core Services & Utilities (`src/`)

### `src/utils/matchingEngine.ts` — 28-Parameter Eligibility Engine
- `evaluateSchemeEligibility(scheme, answers, primaryCategory)` (`line 12`): Evaluates state domicile, age, gender, caste/social category, income limits, occupation/farmer/student/MSME/defence/disability rules, returning `{ scheme, matchScore, isEligible, matchedCriteria, unmetCriteria }`.
- `calculateTotalPotentialBenefit(matchedSchemes)` (`line 557`): Sums `financialBenefitMax` across eligible schemes.

### `src/services/schemeService.ts` — Scheme Loader, Prioritization & Search
- `SchemeService` (`class`, `schemeService` exported at `line 295`):
  - Merges & deduplicates datasets in priority order (**MahaDBT → Buddy4Study → Core/CSR → myScheme**).
  - Refreshes MahaDBT2 live schemes from `/api/schemes/mahadbt` on initialization.
  - Provides category, type, and keyword search filtering plus live scheme detail enrichment.

### `src/services/notificationService.ts` — Browser, Email & Calendar Alerts
- `getNotificationPrefs()` (`line 25`) & `setNotificationPrefs(prefs)` (`line 37`): Reads/writes alert preferences in `localStorage`.
- `requestBrowserNotificationPermission()` (`line 48`) & `sendBrowserNotification(title, body)` (`line 61`): Native Web Notification API alerts.
- `downloadSchemeCalendarReminder(scheme)` (`line 130`) & `openGoogleCalendarReminder(scheme)` (`line 190`): Client-side `.ics` and Google Calendar template helpers.
- `sendSchemeBackendNotification(...)` (`line 230`), `sendSchemeEmailAlert(...)` (`line 274`), `sendSchemeSmsAlert(...)` (`line 363`): Calls `POST /api/notifications/send`.

### `src/lib/supabase.ts` — Frontend API Client (`authService`, `storageService`)
- `apiRequest<T>(url, options)` (`line 3`): Fetch wrapper with `credentials: 'include'` for `httpOnly` cookie auth.
- `authService` (`line 36`): `getSession`, `signUp`, `confirmSignUp`, `resendCode`, `signIn`, `forgotPassword`, `confirmForgotPassword`, `signOut`.
- `storageService` (`line 125`): `getProfile`, `saveProfile`, `getSavedSchemes`, `saveSavedSchemes`.

### `src/utils/speechHelper.ts` — Multilingual Voice Input/Output
- `getVoicesAsync()` (`line 15`), `pickBestVoice(voices, lang)` (`line 35`), `splitIntoChunks(text, maxLen)` (`line 60`): Selects best `en-IN` / `hi-IN` / `mr-IN` browser voice and chunks long replies.
- `speakAnnouncement(...)` (`line 107`), `stopSpeaking()` (`line 187`): Web Speech Synthesis wrapper.
- `isSpeechRecognitionSupported()` (`line 194`) & `createSpeechRecognition(...)` (`line 200`): Web Speech Recognition wrapper.

### `src/services/ollamaService.ts` — Streaming AI Chat Helper
- `isTextFlashLiteModel(modelName)` (`line 26`): Validates Flash-Lite model IDs for the frontend chat client.

### `src/context/ThemeContext.tsx` — Light/Dark Theme State
- `ThemeProvider` (`line 13`) & `useTheme()` (`line 51`): Toggles `.dark` class on `<html>` and persists theme in `localStorage`.

---

## 3. Frontend UI Components (`src/components/` & `src/App.tsx`)

| Component | Location | Responsibility |
|---|---|---|
| `App` / `raf` | `src/App.tsx` (`lines 17, 40`) | Root state, Lenis smooth scroll loop, view routing (`landing`, `dashboard`, `saved`, `profile`), and modals |
| `Navbar` | `src/components/Navbar.tsx` (`line 32`) | Top nav, theme toggle, user dropdown, and **GR Notifications Bell** with live badge |
| `NotificationsModal` | `src/components/NotificationsModal.tsx` (`line 64`) | Searchable modal for **147 Official GR PDFs** + 7-day sync status & saved scheme alerts (`data-lenis-prevent`) |
| `Dashboard` | `src/components/Dashboard.tsx` (`line 52`) | Eligible/All scheme tabs, filters, bookmarking, and silent **Remind Me** / **Email** actions |
| `SchemeDetailModal` | `src/components/SchemeDetailModal.tsx` (`line 48`) | Scheme overview, eligibility breakdown, documents, source & disclaimer, **Remind Me**, and **Email** buttons |
| `AuthModal` | `src/components/AuthModal.tsx` (`line 30`) | Cognito Sign In, Sign Up, OTP verification, and Forgot Password flows |
| `ProfileSection` | `src/components/ProfileSection.tsx` (`line 35`) | Citizen profile editor & 28-parameter questionnaire |
| `QuestionnaireModal` | `src/components/QuestionnaireModal.tsx` (`line 30`) | Guided multi-step onboarding questionnaire |
| `ChatBot` | `src/components/ChatBot.tsx` (`line 192`) | Floating Gemini Flash-Lite assistant with streaming responses & voice modal trigger |
| `VoiceSchemeAssistantModal` | `src/components/VoiceSchemeAssistantModal.tsx` (`line 42`) | Multilingual voice + text scheme assistant (`en` / `hi` / `mr`) |
| `LandingPage` | `src/components/LandingPage.tsx` (`line 98`) | Hero section, category explorer, and call-to-action |
| `Footer` | `src/components/Footer.tsx` (`line 4`) | Citizen helplines, official portal links, **Official Sources**, and **Disclaimer** |
| `Indian3DScene` / `IndianParallaxScene` / `ParallaxMountainScene` / `SplineScene` | `src/components/*.tsx` | Visual 3D & parallax background scenes |
