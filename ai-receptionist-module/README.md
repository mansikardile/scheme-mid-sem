# AI Receptionist Module (Standalone Copy)

This folder contains the complete **AI Receptionist** module extracted from the main Advocate Office application, along with its `.env` API keys.

## What Is Inside

| File | Role |
| :--- | :--- |
| `frontend/RetellVoiceAgentSection.tsx` | Live WebRTC voice receptionist UI powered by `retell-client-js-sdk` with English / हिन्दी / मराठी support, audio visualizer, and live transcript. |
| `frontend/VoiceCallModal.tsx` | Browser speech-recognition intake modal + telephony IVR documentation. |
| `frontend/VoiceCallFloatingTrigger.tsx` | Floating trigger button for `VoiceCallModal`. |
| `shared/aiIntakeService.ts` | Gemini 2.5 Flash intake summarizer (`generateAIIntakeSummary`) + local legal classifier fallback + contact/language extractor. |
| `shared/LanguageContext.tsx` | `SiteLang` (`en \| hi \| mr`) React context. |
| `shared/ThemeContext.tsx` | Light / Dark theme React context. |
| `shared/utils/speechHelper.ts` | Web Speech API recognition & speech synthesis helper. |
| `shared/utils/soundEffects.ts` | Subtle ringtone/notification audio effects. |
| `backend/receptionistServer.ts` | Standalone Express server exposing `/api/retell/config`, `/api/retell/save-call`, and `/api/ai/voice-intake-summary`. |
| `.env` | Contains `GEMINI_API_KEY`, `VITE_RETELL_PUBLIC_KEY`, and `VITE_RETELL_AGENT_ID` (gitignored — do not commit to a public repo). |

## API Keys Used
1. **Retell AI (`VITE_RETELL_PUBLIC_KEY`, `VITE_RETELL_AGENT_ID`)**: Powers the real-time browser WebRTC voice receptionist (`retell-client-js-sdk`).
2. **Gemini API (`GEMINI_API_KEY`)**: Powers `generateAIIntakeSummary` (`gemini-2.5-flash`) to turn raw spoken transcripts into structured case titles, urgency, key facts, and document checklists.
