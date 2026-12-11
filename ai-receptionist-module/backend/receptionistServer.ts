import express, { Request, Response } from 'express';
import dotenv from 'dotenv';
import { generateAIIntakeSummary } from '../shared/aiIntakeService.js';

dotenv.config();

const app = express();
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '100kb' }));

// In-memory store for standalone testing (replace with DB or JSON file in production)
const callRecords: any[] = [];

// 1. Retell AI Public Key & Agent ID Config
app.get('/api/retell/config', (_req: Request, res: Response) => {
  const defaultAgentId = process.env.VITE_RETELL_AGENT_ID || process.env.RETELL_AGENT_ID || '';
  res.json({
    success: true,
    publicKey: process.env.VITE_RETELL_PUBLIC_KEY || process.env.RETELL_PUBLIC_KEY || '',
    agentId: defaultAgentId,
    agentIds: {
      en: defaultAgentId,
      hi: process.env.VITE_RETELL_AGENT_ID_HI || process.env.RETELL_AGENT_ID_HI || '',
      mr: process.env.VITE_RETELL_AGENT_ID_MR || process.env.RETELL_AGENT_ID_MR || '',
    },
    isConfigured: !!(
      (process.env.VITE_RETELL_PUBLIC_KEY || process.env.RETELL_PUBLIC_KEY) &&
      defaultAgentId
    ),
  });
});

// 2. Save Completed Retell AI Web Call + Generate Gemini Summary
app.post('/api/retell/save-call', async (req: Request, res: Response) => {
  try {
    const { callId, callerName, callerPhone, legalCategory, duration, transcript, utterances, dynamicVariables } = req.body;
    const fullTranscript =
      transcript ||
      (Array.isArray(utterances)
        ? utterances
            .filter((u: any) => u.content)
            .map((u: any) => `${u.role === 'agent' ? 'Advocate AI' : 'Client'}: ${u.content}`)
            .join('\n')
        : 'Retell Web Call completed.');

    const summaryResult = await generateAIIntakeSummary({
      callerQuery: fullTranscript,
      language: 'en',
      callerName: callerName ? String(callerName).trim() : undefined,
      callerPhone: callerPhone ? String(callerPhone).trim() : undefined,
    });

    const inquiryId = `INQ-RETELL-${Date.now()}`;
    const record = {
      id: inquiryId,
      createdAt: new Date().toISOString(),
      fullName: summaryResult.extractedName || callerName || 'Retell Web Caller',
      phoneNumber: summaryResult.extractedPhone || callerPhone || 'Browser Voice Call',
      email: summaryResult.extractedEmail || null,
      legalService: summaryResult.legalCategory || legalCategory || 'Legal Advisory',
      briefDescription: fullTranscript,
      aiSummary: summaryResult.summary,
      caseTitle: summaryResult.caseTitle,
      urgency: summaryResult.urgency,
      keyFacts: summaryResult.keyFacts,
      checklist: summaryResult.checklist,
      recommendedNextStep: summaryResult.recommendedNextStep,
      language: dynamicVariables?.preferred_language || summaryResult.detectedLanguage || 'English',
      retellCallId: callId,
      callDuration: duration,
    };

    callRecords.unshift(record);
    return res.status(201).json({ success: true, inquiryId, inquiry: record });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Failed to save Retell call.' });
  }
});

// 3. Gemini AI Voice Intake Summary Endpoint
app.post('/api/ai/voice-intake-summary', async (req: Request, res: Response) => {
  try {
    const { callerQuery, language, callerName, callerPhone } = req.body;
    if (!callerQuery || typeof callerQuery !== 'string' || callerQuery.trim().length < 3) {
      return res.status(400).json({ success: false, error: 'Caller query transcript required.' });
    }

    const validLang = language === 'mr' || language === 'hi' ? language : 'en';
    const result = await generateAIIntakeSummary({
      callerQuery: callerQuery.trim(),
      language: validLang,
      callerName,
      callerPhone,
    });

    return res.json({ success: true, result, language: validLang });
  } catch {
    return res.status(500).json({ success: false, error: 'Failed to generate AI summary.' });
  }
});

const PORT = Number(process.env.PORT) || 3001;
app.listen(PORT, () => {
  console.log(`Standalone AI Receptionist Server running on http://localhost:${PORT}`);
});

export default app;
