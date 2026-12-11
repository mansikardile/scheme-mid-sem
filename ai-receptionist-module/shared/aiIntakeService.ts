import { GoogleGenAI } from '@google/genai';

export interface AIIntakeSummaryResult {
  caseTitle: string;
  legalCategory: string;
  urgency: 'High' | 'Medium' | 'Normal';
  summary: string;
  keyFacts: string[];
  reliefSought: string;
  checklist: string[];
  recommendedNextStep: string;
  receptionistClosingRemark: string;
  aiEngineUsed: 'Gemini 2.5 Flash' | 'Legal Intelligence Parser (Local)';
  extractedName?: string;
  extractedPhone?: string;
  extractedEmail?: string;
  detectedLanguage?: 'English' | 'Hindi' | 'Marathi';
}

export function extractContactAndLanguageFromTranscript(rawTranscript: string): {
  extractedName?: string;
  extractedPhone?: string;
  extractedEmail?: string;
  detectedLanguage: 'English' | 'Hindi' | 'Marathi';
} {
  let extractedName: string | undefined;
  let extractedPhone: string | undefined;
  let extractedEmail: string | undefined;

  // 1. Check Cal.com booking JSON inside transcript
  const bookingMatch = rawTranscript.match(/\{"status":"success","data":\{[\s\S]*?\}\}/);
  if (bookingMatch) {
    try {
      const parsed = JSON.parse(bookingMatch[0]);
      const d = parsed?.data;
      if (d) {
        extractedName = d.attendees?.[0]?.name || d.bookingFieldsResponses?.name || undefined;
        extractedEmail = d.attendees?.[0]?.email || d.bookingFieldsResponses?.email || undefined;
      }
    } catch {
      // ignore malformed JSON
    }
  }

  // 2. Extract 10-digit Indian mobile number
  const phoneMatch = rawTranscript.match(/(?:\+91[\s-]?)?([6-9]\d{9})\b/);
  if (phoneMatch) {
    extractedPhone = phoneMatch[1];
  }

  // 3. Extract email if not found in booking JSON
  if (!extractedEmail) {
    const emailMatch = rawTranscript.match(/[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/);
    if (emailMatch) {
      extractedEmail = emailMatch[0];
    }
  }

  // 4. Extract name from spoken Hindi/Marathi/English phrases if still missing
  if (!extractedName) {
    const nameMatch =
      rawTranscript.match(/(?:मेरा पूरा नाम|मेरा नाम)\s+([^\s।,?!]+(?:\s+[^\s।,?!]+)?)\s+है/) ||
      rawTranscript.match(/(?:माझे पूर्ण नाव|माझे नाव)\s+([^\s।,?!]+(?:\s+[^\s।,?!]+)?)\s+आहे/) ||
      rawTranscript.match(/(?:my full name is|my name is)\s+([A-Za-z]+(?:\s+[A-Za-z]+)?)/i);
    if (nameMatch?.[1]) {
      extractedName = nameMatch[1].trim();
    }
  }

  // 5. Detect spoken language
  let detectedLanguage: 'English' | 'Hindi' | 'Marathi' = 'English';
  const hasDevanagari = /[\u0900-\u097F]/.test(rawTranscript);
  if (hasDevanagari) {
    const marathiMarkers = /(नमस्कार|आहे|कशी|करायचे|भाडेकरार|माझे|तुम्हाला|दाखवा)/;
    detectedLanguage = marathiMarkers.test(rawTranscript) ? 'Marathi' : 'Hindi';
  }

  return { extractedName, extractedPhone, extractedEmail, detectedLanguage };
}

export interface IntakeAnalysisInput {
  callerQuery: string;
  language: 'en' | 'hi' | 'mr';
  callerName?: string;
  callerPhone?: string;
}

/**
 * Normalizes speech recognition acoustic artifacts, Indian English/Hinglish phonetic slips,
 * and accidental stutters before AI or fallback analysis.
 */
export function normalizeSpokenLegalQuery(rawQuery: string): string {
  if (!rawQuery) return '';
  let cleaned = rawQuery.trim();

  // Common phonetic mishearings from Web Speech API in Indian contexts:
  // e.g. "I want to make a entirement front agreement rent agreement" -> "I want to make a rent agreement"
  cleaned = cleaned.replace(/\b(entirement|entire\s*ment|front\s*agreement)\b/gi, 'rent agreement');
  cleaned = cleaned.replace(/\b(rent\s*agreement\s+){2,}/gi, 'rent agreement ');
  cleaned = cleaned.replace(/\b(sale\s*deed\s+){2,}/gi, 'sale deed ');
  cleaned = cleaned.replace(/\b(भाडेकरार\s+){2,}/gi, 'भाडेकरार ');
  cleaned = cleaned.replace(/\b(सातबारा\s+){2,}/gi, 'सातबारा ');
  cleaned = cleaned.replace(/\b(रेंट\s*एग्रीमेंट\s+){2,}/gi, 'रेंट एग्रीमेंट ');
  cleaned = cleaned.replace(/\s{2,}/g, ' ').trim();

  return cleaned;
}

/**
 * High-precision multilingual rule-based classifier for Marathi, Hindi, and English.
 * Produces clean, professional legal briefs even without an external API key.
 */
function generateFallbackIntakeSummary(input: IntakeAnalysisInput): AIIntakeSummaryResult {
  const normalizedQuery = normalizeSpokenLegalQuery(input.callerQuery);
  const query = normalizedQuery.toLowerCase();
  const lang = input.language;

  let legalCategory = 'General Legal Advisory & Consultation';
  let urgency: 'High' | 'Medium' | 'Normal' = 'Normal';
  let caseTitle = 'General Legal Consultation Inquiry';
  let reliefSought = 'Preliminary legal consultation and advisory';
  const checklist: string[] = ['Government ID Proof (Aadhaar / PAN card)'];
  const keyFacts: string[] = [];
  let summary = '';

  // 1. Urgency assessment
  if (
    query.includes('urgent') ||
    query.includes('emergency') ||
    query.includes('police') ||
    query.includes('arrest') ||
    query.includes('stay') ||
    query.includes('court date') ||
    query.includes('उद्या') ||
    query.includes('तात्काळ') ||
    query.includes('तात्कालिक') ||
    query.includes('नोटीस') ||
    query.includes('तारीख') ||
    query.includes('कल कोर्ट')
  ) {
    urgency = 'High';
  } else if (
    query.includes('notice') ||
    query.includes('dispute') ||
    query.includes('problem') ||
    query.includes('वाद') ||
    query.includes('तक्रार') ||
    query.includes('झगड़ा')
  ) {
    urgency = 'Medium';
  }

  // 2. Domain Categorization: Rent & Leave and License Agreements
  if (
    query.includes('rent') ||
    query.includes('tenant') ||
    query.includes('landlord') ||
    query.includes('भाडे') ||
    query.includes('भाडेकरार') ||
    query.includes('भाडेकरू') ||
    query.includes('किराया') ||
    query.includes('किराएदार') ||
    query.includes('किरायेदार') ||
    query.includes('रेंट') ||
    query.includes('agreement') ||
    query.includes('एग्रीमेंट') ||
    query.includes('leave and license')
  ) {
    legalCategory = 'Rental & Leave and License Agreements';
    caseTitle = 'Registered Rent Agreement / Leave & License Inquiry';
    reliefSought = 'Drafting and online government registration of Leave & License / Rent Agreement with doorstep biometric execution';
    checklist.push(
      'Aadhaar & PAN cards of Licensor (Owner) and Licensee (Tenant)',
      'Property Electricity Bill or Tax Receipt as ownership proof',
      'Two witnesses with valid Aadhaar numbers for biometric verification'
    );
    keyFacts.push('Client requested assistance with drafting and registration of a Rent Agreement (Leave & License) in Pune.');
    summary = `Client reached out regarding the preparation and statutory registration of a Rent Agreement (Leave & License) in Pune. Involves standard tenancy terms drafting, identity verification, and statutory biometric registration.`;
  }
  // 3. Domain Categorization: Property & Real Estate
  else if (
    query.includes('property') ||
    query.includes('land') ||
    query.includes('flat') ||
    query.includes('plot') ||
    query.includes('7/12') ||
    query.includes('सातबारा') ||
    query.includes('जमीन') ||
    query.includes('खरेदी') ||
    query.includes('खरेदीखत') ||
    query.includes('मकान') ||
    query.includes('फ्लैट') ||
    query.includes('रजिस्ट्री') ||
    query.includes('नोंदणी') ||
    query.includes('दस्तावेज') ||
    query.includes('दस्ताऐवज') ||
    query.includes('सर्च') ||
    query.includes('sale deed') ||
    query.includes('title')
  ) {
    legalCategory = 'Property Law & Title Verification';
    caseTitle = 'Property Purchase & Title Verification Matter';
    reliefSought = '30-year title search report, scrutiny of revenue records, and sale deed verification';
    checklist.push(
      'Updated 7/12 Extract (सातबारा) / Property Card (मालमत्ता पत्रक)',
      'Index II (सूची क्रमांक २) & Previous Chain of Title Deeds',
      'Sanctioned Building Plan & Commencement/Completion Certificate',
      'Encumbrance Certificate & Tax Receipts'
    );
    keyFacts.push('Client seeks title search and document scrutiny for an immovable property transaction in Pune.');
    summary = `Client requested legal title due diligence, 30-year search report, and scrutiny of 7/12 extract / Index II records for a property transaction in Pune.`;
  }
  // 4. Domain Categorization: Family & Matrimonial
  else if (
    query.includes('divorce') ||
    query.includes('marriage') ||
    query.includes('wife') ||
    query.includes('husband') ||
    query.includes('maintenance') ||
    query.includes('custody') ||
    query.includes('घटस्फोट') ||
    query.includes('लग्न') ||
    query.includes('पोटगी') ||
    query.includes('कौटुंबिक') ||
    query.includes('तलाक') ||
    query.includes('पारिवारिक')
  ) {
    legalCategory = 'Family Law & Matrimonial Matters';
    caseTitle = 'Family Law & Matrimonial Advisory';
    reliefSought = 'Confidential consultation regarding marital rights, mutual consent petition, or mediation';
    checklist.push(
      'Marriage Registration Certificate / Marriage Photographs',
      'Identity proofs & residential address proofs',
      'Details of dependents / children and income certificates (if maintenance involved)'
    );
    keyFacts.push('Confidential inquiry regarding matrimonial dispute or family legal guidance.');
    summary = `Client seeks confidential consultation regarding matrimonial or family dispute resolution in Pune family courts.`;
  }
  // 5. Domain Categorization: Will, Succession & Inheritance
  else if (
    query.includes('will') ||
    query.includes('succession') ||
    query.includes('heir') ||
    query.includes('वारस') ||
    query.includes('हक्कसोड') ||
    query.includes('मृत्युपत्र') ||
    query.includes('वसीयत') ||
    query.includes('वारसा')
  ) {
    legalCategory = 'Will, Succession & Release Deeds';
    caseTitle = 'Will Drafting & Succession Planning Inquiry';
    reliefSought = 'Drafting of registered Will, Release Deed (हक्कसोड पत्र), or Heirship certificate application';
    checklist.push(
      'Death Certificate of original deceased property owner (if applicable)',
      'List of legal heirs and family pedigree tree (वंशावळ)',
      'Original title documents of ancestral or acquired properties'
    );
    keyFacts.push('Matter involves succession, family partition, or drafting of legal documents for property inheritance.');
    summary = `Client inquired regarding drafting or registration of a Will (मृत्युपत्र), legal heir succession, or Release Deed (हक्कसोड पत्र) in Pune.`;
  }
  // 6. Domain Categorization: Civil & Court Disputes
  else if (
    query.includes('court') ||
    query.includes('suit') ||
    query.includes('notice') ||
    query.includes('injunction') ||
    query.includes('dispute') ||
    query.includes('कोर्ट') ||
    query.includes('नोटीस') ||
    query.includes('दावा') ||
    query.includes('मनाई हुकूम')
  ) {
    legalCategory = 'Civil Litigation & Legal Notice';
    caseTitle = 'Civil Dispute & Legal Notice Consultation';
    reliefSought = 'Drafting legal reply to notice, issuing advocate notice, or civil court representation at Pune Shivajinagar Court';
    checklist.push(
      'Copy of received legal notice / summons / court order',
      'Chronological factual timeline of dispute',
      'Any prior correspondence, agreements, or payment proofs'
    );
    keyFacts.push('Involves civil dispute, legal notice response, or pending court proceeding in Pune district.');
    summary = `Client seeks legal counsel regarding a civil dispute, notice reply, or representation at Pune Shivajinagar Court.`;
  } else {
    checklist.push('Any relevant contracts, receipts, or correspondence related to the matter');
    keyFacts.push('Client has submitted a preliminary inquiry requiring general legal advisory.');
    summary = `Client submitted an inquiry regarding general legal advisory and consultation for an upcoming matter.`;
  }

  // Polite closing remarks in caller's preferred language
  let receptionistClosingRemark = 'Thank you for calling Adv. Neelam Kardile’s office. Your query has been recorded. Our chamber will review your matter and contact you shortly.';
  if (lang === 'hi') {
    receptionistClosingRemark = 'एडवोकेट नीलम करडीले के कार्यालय में संपर्क करने के लिए धन्यवाद। आपकी कानूनी समस्या दर्ज कर ली गई है। हमारी टीम जल्द ही आपसे संपर्क करेगी।';
  } else if (lang === 'mr') {
    receptionistClosingRemark = 'अ‍ॅड. नीलम करडीले यांच्या कार्यालयाशी संपर्क साधल्याबद्दल धन्यवाद. आपल्या समस्येची नोंद घेण्यात आली आहे. आमची कायदेशीर टीम लवकरच आपल्याशी संपर्क साधेल.';
  }

  const recommendedNextStep = `Adv. Neelam Kardile's chamber to review caller query regarding ${caseTitle}, verify documents (${checklist[0]}), and schedule an appointment.`;
  const extracted = extractContactAndLanguageFromTranscript(input.callerQuery);

  return {
    caseTitle,
    legalCategory,
    urgency,
    summary,
    keyFacts,
    reliefSought,
    checklist,
    recommendedNextStep,
    receptionistClosingRemark,
    aiEngineUsed: 'Legal Intelligence Parser (Local)',
    ...extracted,
  };
}

/**
 * Generate AI intake summary using Gemini 2.5 Flash, falling back gracefully
 * to local legal intelligence engine if Gemini key is missing or encounters issues.
 */
export async function generateAIIntakeSummary(input: IntakeAnalysisInput): Promise<AIIntakeSummaryResult> {
  const normalizedQuery = normalizeSpokenLegalQuery(input.callerQuery);
  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    return generateFallbackIntakeSummary({
      ...input,
      callerQuery: normalizedQuery,
    });
  }

  try {
    const ai = new GoogleGenAI({ apiKey });

    const languageLabel =
      input.language === 'mr' ? 'Marathi (मराठी)' : input.language === 'hi' ? 'Hindi (हिन्दी)' : 'English';

    const systemInstruction = `You are an expert legal intake specialist and assistant for Advocate Neelam Kardile, an experienced advocate practicing in Pune, Maharashtra, India (Vishrantwadi chamber, practicing in Pune District & Sessions Court, Shivajinagar, and Sub-Registrar offices).
The caller has contacted the advocate office voice helpline and chosen language: ${languageLabel}.

IMPORTANT AUDIO TRANSCRIPTION NORMALIZATION:
The input text was transcribed from a microphone via speech-to-text. It may contain accidental speech slips, phonetic repetitions, or acoustic artifacts (for example: "I want to make a entirement front agreement rent agreement" means the caller wants a "Rent Agreement / Leave & License").
- Identify the true legal intent of the caller.
- Do NOT repeat garbled acoustic errors in your summary.
- If the user asks for a rent agreement, title it clearly: "Registered Rent Agreement / Leave & License Inquiry".
- Formulate a clear, elegant 2-3 sentence legal summary of what the client actually needs.

Caller Spoken Transcript:
"""
${normalizedQuery}
"""
Caller Name: ${input.callerName || 'Not specified'}
Caller Phone: ${input.callerPhone || 'Not specified'}

Return ONLY a valid JSON object with the following exact keys:
{
  "caseTitle": "Clean 4-8 word title (e.g. Registered Rent Agreement / Leave & License Inquiry)",
  "legalCategory": "One of: Rental & Leave and License Agreements | Property Law & Title Verification | Civil Litigation & Legal Notice | Family Law & Matrimonial Matters | Will, Succession & Release Deeds | General Legal Advisory & Consultation",
  "urgency": "High" | "Medium" | "Normal",
  "summary": "2-3 clear, professional sentences summarizing the client's actual legal requirement without acoustic transcription errors",
  "keyFacts": ["Fact 1", "Fact 2"],
  "reliefSought": "Clear statement of what legal service the caller seeks",
  "checklist": ["Document 1 needed from client", "Document 2", "Document 3"],
  "recommendedNextStep": "Actionable recommendation for Adv. Neelam Kardile's chamber",
  "receptionistClosingRemark": "Courteous 1-2 sentence spoken reassurance for the caller in their selected language (${languageLabel})",
  "extractedName": "Client full name if mentioned in transcript or booking JSON, otherwise empty string",
  "extractedPhone": "10-digit mobile number if mentioned, otherwise empty string",
  "extractedEmail": "Client email if mentioned in transcript or booking JSON, otherwise empty string",
  "detectedLanguage": "English" | "Hindi" | "Marathi"
}
Do not include any markdown backticks or commentary outside the JSON object.`;

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: systemInstruction,
    });

    const responseText = response.text || '';
    const cleanJson = responseText
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();

    const parsed = JSON.parse(cleanJson);
    const fallbackExtracted = extractContactAndLanguageFromTranscript(input.callerQuery);

    return {
      caseTitle: parsed.caseTitle || 'Registered Rent Agreement / Legal Inquiry',
      legalCategory: parsed.legalCategory || 'General Legal Advisory & Consultation',
      urgency: parsed.urgency === 'High' || parsed.urgency === 'Medium' ? parsed.urgency : 'Normal',
      summary: parsed.summary || 'Client requested legal assistance regarding their matter.',
      keyFacts: Array.isArray(parsed.keyFacts) ? parsed.keyFacts : [normalizedQuery],
      reliefSought: parsed.reliefSought || 'Legal consultation',
      checklist: Array.isArray(parsed.checklist) ? parsed.checklist : ['Identity proof', 'Relevant property/matter documents'],
      recommendedNextStep: parsed.recommendedNextStep || 'Chamber review and client callback',
      receptionistClosingRemark: parsed.receptionistClosingRemark || 'Thank you. We have recorded your legal inquiry.',
      aiEngineUsed: 'Gemini 2.5 Flash',
      extractedName: parsed.extractedName || fallbackExtracted.extractedName,
      extractedPhone: parsed.extractedPhone || fallbackExtracted.extractedPhone,
      extractedEmail: parsed.extractedEmail || fallbackExtracted.extractedEmail,
      detectedLanguage:
        parsed.detectedLanguage === 'Hindi' || parsed.detectedLanguage === 'Marathi' || parsed.detectedLanguage === 'English'
          ? parsed.detectedLanguage
          : fallbackExtracted.detectedLanguage,
    };
  } catch (error) {
    console.warn('Gemini AI intake generation encountered an error, using intelligent fallback parser:', error);
    return generateFallbackIntakeSummary({
      ...input,
      callerQuery: normalizedQuery,
    });
  }
}

// ═══════════════════════════════════════════════
// AI Legal Draft Reviewer (Admin Advocate Desk)
// ═══════════════════════════════════════════════

export interface DraftReviewInput {
  draftText?: string;
  fileBase64?: string;
  mimeType?: string;
  fileName?: string;
  documentType: string;
}

export interface DraftReviewResult {
  verdict: 'Ready for Execution' | 'Needs Minor Revisions' | 'Needs Major Legal Revision';
  riskLevel: 'Low' | 'Medium' | 'High';
  overallAssessment: string;
  missingClauses: string[];
  ambiguitiesAndRisks: { excerpt: string; issue: string; severity: 'High' | 'Medium' | 'Low' }[];
  suggestedImprovements: { title: string; suggestion: string; sampleWording?: string }[];
  complianceChecklist: string[];
  engineUsed: 'Gemini 2.5 Flash' | 'Local Legal Draft Analyzer';
}

function buildFallbackDraftReview(input: DraftReviewInput): DraftReviewResult {
  const text = (input.draftText || '').toLowerCase();
  const docType = input.documentType || 'Legal Draft';
  const missingClauses: string[] = [];
  const ambiguitiesAndRisks: { excerpt: string; issue: string; severity: 'High' | 'Medium' | 'Low' }[] = [];
  const suggestedImprovements: { title: string; suggestion: string; sampleWording?: string }[] = [];
  const complianceChecklist: string[] = [
    'Verify full legal names, ages, PAN, and Aadhaar particulars of all executants.',
    'Confirm applicable stamp duty & registration fees under the Maharashtra Stamp Act.',
    'Ensure two independent adult witnesses with valid ID proof sign the final instrument.',
  ];

  if (!text.includes('jurisdiction') && !text.includes('pune') && !text.includes('court')) {
    missingClauses.push('Exclusive Jurisdiction & Dispute Resolution Clause (Pune Courts)');
    suggestedImprovements.push({
      title: 'Add Pune Jurisdiction Clause',
      suggestion: 'Specify exclusive jurisdiction of competent courts at Pune, Maharashtra.',
      sampleWording:
        'All disputes arising out of or in connection with this instrument shall be subject to the exclusive jurisdiction of the competent Courts at Pune, Maharashtra.',
    });
  }

  if (!text.includes('indemnif') && !text.includes('encumbrance')) {
    missingClauses.push('Indemnity & Encumbrance-Free Title Representation');
    suggestedImprovements.push({
      title: 'Insert Indemnity & Clear Title Representation',
      suggestion: 'Protect the transferee/client against undisclosed prior charges, liens, or third-party claims.',
      sampleWording:
        'The First Party hereby represents and warrants that the subject property/right is free from all encumbrances, mortgages, liens, or litigation and agrees to indemnify the Second Party against any defect in title.',
    });
  }

  if (docType.toLowerCase().includes('rent') || docType.toLowerCase().includes('license')) {
    if (!text.includes('notice') && !text.includes('terminat')) {
      missingClauses.push('Notice Period & Early Termination Clause');
    }
    if (!text.includes('deposit')) {
      missingClauses.push('Security Deposit Refund & Deduction Terms');
    }
    complianceChecklist.push('Register under Section 55 of the Maharashtra Rent Control Act, 1999.');
  } else if (docType.toLowerCase().includes('sale')) {
    if (!text.includes('7/12') && !text.includes('survey') && !text.includes('cts')) {
      missingClauses.push('Detailed Property Schedule (Survey / CTS No., Boundaries, Area)');
    }
    complianceChecklist.push('Attach updated 7/12 Extract / Property Card and Index II copies.');
  }

  if (text.length > 0 && text.length < 250) {
    ambiguitiesAndRisks.push({
      excerpt: 'Overall Draft Length',
      issue: 'The provided draft is very brief and lacks standard operative recitals, consideration/payment schedule, and execution blocks.',
      severity: 'High',
    });
  }

  if (text.includes('etc') || text.includes('as soon as possible') || text.includes('reasonable time')) {
    ambiguitiesAndRisks.push({
      excerpt: 'Vague phrases ("etc.", "as soon as possible", "reasonable time")',
      issue: 'Open-ended terms create ambiguity in enforcement; replace with exact calendar days or enumerated items.',
      severity: 'Medium',
    });
  }

  const riskLevel: 'Low' | 'Medium' | 'High' =
    missingClauses.length >= 2 || ambiguitiesAndRisks.some((r) => r.severity === 'High')
      ? 'High'
      : missingClauses.length === 1 || ambiguitiesAndRisks.length > 0
      ? 'Medium'
      : 'Low';

  return {
    verdict:
      riskLevel === 'High'
        ? 'Needs Major Legal Revision'
        : riskLevel === 'Medium'
        ? 'Needs Minor Revisions'
        : 'Ready for Execution',
    riskLevel,
    overallAssessment: `Preliminary review of "${input.fileName || docType}" completed. ${missingClauses.length} key protective clause(s) and ${ambiguitiesAndRisks.length} potential risk area(s) were identified under Maharashtra legal practice.`,
    missingClauses,
    ambiguitiesAndRisks,
    suggestedImprovements,
    complianceChecklist,
    engineUsed: 'Local Legal Draft Analyzer',
  };
}

export async function reviewLegalDraft(input: DraftReviewInput): Promise<DraftReviewResult> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.trim() === '') {
    return buildFallbackDraftReview(input);
  }

  try {
    const ai = new GoogleGenAI({ apiKey: apiKey.trim() });
    const prompt = `You are a senior legal drafting & conveyancing specialist assisting Adv. Neelam Kardile (practicing in Pune, Maharashtra, India).
Review the provided ${input.documentType} draft under Indian law (Transfer of Property Act, Indian Contract Act, Registration Act, Maharashtra Stamp Act, Maharashtra Rent Control Act, CPC as applicable).

Return ONLY a valid JSON object (no markdown fences) with these exact keys:
{
  "verdict": "Ready for Execution" | "Needs Minor Revisions" | "Needs Major Legal Revision",
  "riskLevel": "Low" | "Medium" | "High",
  "overallAssessment": "2-3 formal sentences summarizing the draft's legal soundness and key gaps",
  "missingClauses": ["Missing protective or statutory clause 1", "Missing clause 2"],
  "ambiguitiesAndRisks": [
    { "excerpt": "Short quote or section name", "issue": "Clear explanation of legal risk or ambiguity", "severity": "High" | "Medium" | "Low" }
  ],
  "suggestedImprovements": [
    { "title": "Short title", "suggestion": "What to change and why", "sampleWording": "Formal legal clause wording ready to insert" }
  ],
  "complianceChecklist": ["Maharashtra stamp duty / registration / witness / 7-12 check 1", "Check 2"]
}`;

    const parts: any[] = [{ text: prompt }];
    if (input.draftText && input.draftText.trim()) {
      parts.push({ text: `\n\nDraft Content (${input.fileName || input.documentType}):\n"""\n${input.draftText.trim()}\n"""` });
    }
    if (input.fileBase64 && input.mimeType) {
      parts.push({
        inlineData: {
          mimeType: input.mimeType,
          data: input.fileBase64,
        },
      });
    }

    const response = await ai.models.generateContent({
      model: 'gemini-2.5-flash',
      contents: [{ role: 'user', parts }],
    });

    const cleanJson = (response.text || '')
      .replace(/```json/gi, '')
      .replace(/```/g, '')
      .trim();

    const parsed = JSON.parse(cleanJson);
    return {
      verdict:
        parsed.verdict === 'Ready for Execution' || parsed.verdict === 'Needs Major Legal Revision'
          ? parsed.verdict
          : 'Needs Minor Revisions',
      riskLevel: parsed.riskLevel === 'Low' || parsed.riskLevel === 'High' ? parsed.riskLevel : 'Medium',
      overallAssessment: parsed.overallAssessment || 'Draft review completed.',
      missingClauses: Array.isArray(parsed.missingClauses) ? parsed.missingClauses : [],
      ambiguitiesAndRisks: Array.isArray(parsed.ambiguitiesAndRisks) ? parsed.ambiguitiesAndRisks : [],
      suggestedImprovements: Array.isArray(parsed.suggestedImprovements) ? parsed.suggestedImprovements : [],
      complianceChecklist: Array.isArray(parsed.complianceChecklist) ? parsed.complianceChecklist : [],
      engineUsed: 'Gemini 2.5 Flash',
    };
  } catch (error) {
    console.warn('Gemini draft review encountered an error, using local analyzer:', error);
    return buildFallbackDraftReview(input);
  }
}
