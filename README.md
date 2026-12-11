# Scheme Sathi — Universal Welfare, Scholarship & GR Discovery Platform 🇮🇳

> **Scheme Sathi** is an intelligent welfare, scholarship, and Government Resolution (GR) discovery platform for Indian citizens. It matches users against **Central, Maharashtra State (MahaDBT2), AICTE, Buddy4Study, myScheme, and CSR schemes** using a 28-parameter eligibility engine, backed by **AWS Cognito**, **AWS DynamoDB**, and **Google Gemini Flash-Lite**.

---

## ✅ Implemented Features & Verification Status

| Requirement | Status | Implementation Details |
|---|---|---|
| **GR Changes & Notifications** | ✅ Implemented | Extracts **147 official MahaDBT2 GR PDFs (शासन निर्णय)** during the 7-day auto-sync (`server/mahadbtSync.mjs`), served via `GET /api/schemes/gr-notifications` and displayed in the Navbar **Bell / GR Notifications Modal** (`src/components/NotificationsModal.tsx`). |
| **Database Hosting & Auth** | ✅ Implemented | Hosted on **AWS DynamoDB** (`server/db.mjs`) for user profiles & saved schemes, and **AWS Cognito** (`server/auth.mjs`) with `httpOnly` cookie sessions. |
| **AICTE & Scheme Datasets** | ✅ Bundled (Static) | Includes **120** AICTE scheme references alongside MahaDBT2 (**180** live-synced schemes), Buddy4Study, and myScheme datasets. *(Note: MahaDBT2 syncs automatically every 7 days; live AICTE portal scraping is not yet automated.)* |
| **Source Attribution** | ✅ Implemented | Official portal links and issuing department/ministry citations are displayed in `Footer.tsx`, `SchemeDetailModal.tsx`, and `NotificationsModal.tsx`. |
| **Disclaimer** | ✅ Implemented | Clear informational disclaimer advising users to verify final eligibility, deadlines, and GR rules on official government portals before applying. |
| **Eligibility Accuracy** | ✅ Implemented | Strict 28-parameter eligibility evaluation (`src/utils/eligibilityEngine.ts`) prioritizing MahaDBT → Buddy4Study → myScheme. *(Automated E2E/unit test coverage across all scheme rules is planned.)* |
| **Security, Load Balancing & Scalability** | ⚙️ Baseline Hardened | Express security headers (`X-Frame-Options`, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy`, `Cross-Origin-Opener-Policy`), per-IP rate limiting (`/api/auth`, `/api/chat`, `/api`), `gzip` compression, and `trust proxy` for reverse-proxy/AWS App Runner load balancing. *(Formal load testing & security penetration testing are not yet run.)* |
| **AI Assistant & Alerts** | ✅ Implemented | **Gemini Flash-Lite** conversational & multilingual voice helper (`server/gemini.mjs`) with citizen profile memory, plus **Gmail SMTP** email alerts (`server/notifications.mjs`) and **`.ics` phone calendar reminders** (`src/utils/alerts.ts`). |

---

## 🏗️ Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, TailwindCSS, Lucide React, Lenis Smooth Scroll
- **Backend:** Node.js + Express (`server/index.mjs`)
- **Cloud Database & Auth:** AWS DynamoDB (`ap-southeast-2`), AWS Cognito
- **AI Assistant:** Google Gemini Flash-Lite (`@google/genai` / SSE streaming)
- **Notifications:** Nodemailer (Gmail SMTP) & `.ics` Calendar Alerts
- **Live Sync:** MahaDBT2 & Farmer portal HTML/GR parser (`server/mahadbtSync.mjs`, 7-day cycle)

---

## 🌐 Official Data Sources

- **MahaDBT2 & Official GRs:** https://mahadbt2.maharashtra.gov.in  
- **myScheme (National Portal):** https://www.myscheme.gov.in  
- **National Scholarship Portal (NSP):** https://scholarships.gov.in  
- **AICTE Scholarships:** https://www.aicte-india.org  
- **Buddy4Study:** https://www.buddy4study.com  

---

## 🚀 Running Locally

### Prerequisites
- Node.js 18+
- `.env` configured with AWS (`AWS_REGION`, `COGNITO_USER_POOL_ID`, `COGNITO_CLIENT_ID`, DynamoDB table names), `GEMINI_API_KEY`, and optional `SMTP_*` variables.

### Commands
```bash
# 1. Install dependencies
npm install

# 2. Start Backend API (port 8080)
node --env-file-if-exists=.env server/index.mjs

# 3. Start Frontend Dev Server (port 5173)
npm run dev

# 4. Production Build
npm run build
```

---

## ⚠️ Disclaimer

Scheme Sathi is an **informational discovery and eligibility-matching aid**, not an official government website or legal/financial advisory service. Eligibility scores, benefit amounts, AI assistant replies, and GR summaries are provided for guidance only — citizens must verify final terms, documents, and deadlines directly on the respective official government portal before submitting an application.
