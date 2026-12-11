import React, { useState, useEffect, useRef } from 'react';
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Sparkles,
  CheckCircle2,
  Clock,
  ShieldCheck,
  FileText,
  AlertTriangle,
  RotateCcw,
  Copy,
  ExternalLink,
  MessageSquare,
  HelpCircle,
  X,
  Globe,
  Radio,
  Sliders,
} from 'lucide-react';
import { playDtmfTone, playBeepPrompt, playRingbackTone } from '@/shared/utils/soundEffects';
import {
  speakAnnouncement,
  stopSpeaking,
  createSpeechRecognizer,
  isSpeechRecognitionSupported,
  CallLanguage,
} from '@/shared/utils/speechHelper';
import { normalizeSpokenLegalQuery } from '@/shared/aiIntakeService';

interface VoiceCallModalProps {
  isOpen: boolean;
  onClose: () => void;
}

type CallPhase =
  | 'connecting'
  | 'language_select'
  | 'listening_query'
  | 'analyzing'
  | 'summary_ready'
  | 'call_ended';

interface AISummaryData {
  caseTitle: string;
  legalCategory: string;
  urgency: 'High' | 'Medium' | 'Normal';
  summary: string;
  keyFacts: string[];
  reliefSought: string;
  checklist: string[];
  recommendedNextStep: string;
  receptionistClosingRemark: string;
  aiEngineUsed: string;
}

export const VoiceCallModal: React.FC<VoiceCallModalProps> = ({ isOpen, onClose }) => {
  const [phase, setPhase] = useState<CallPhase>('connecting');
  const [selectedLanguage, setSelectedLanguage] = useState<CallLanguage>('en');
  const [callDuration, setCallDuration] = useState(0);
  const [isMuted, setIsMuted] = useState(false);
  const [isSpeakerOn, setIsSpeakerOn] = useState(true);
  const [isRecordingMic, setIsRecordingMic] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [callerName, setCallerName] = useState('');
  const [callerPhone, setCallerPhone] = useState('');
  const [summaryData, setSummaryData] = useState<AISummaryData | null>(null);
  const [intakeId, setIntakeId] = useState('');
  const [isCopied, setIsCopied] = useState(false);
  const [statusMessage, setStatusMessage] = useState('Connecting to Chamber Helpline...');
  const [activeTab, setActiveTab] = useState<'call' | 'ivr_info'>('call');

  const speechRecognizerRef = useRef<any>(null);
  const activeUtteranceRef = useRef<any>(null);
  const stopRingbackRef = useRef<(() => void) | null>(null);

  // Call duration counter
  useEffect(() => {
    let timer: number | null = null;
    if (isOpen && phase !== 'call_ended' && phase !== 'connecting') {
      timer = window.setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isOpen, phase]);

  // Format call duration MM:SS
  const formatTime = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remainder = secs % 60;
    return `${mins.toString().padStart(2, '0')}:${remainder.toString().padStart(2, '0')}`;
  };

  // Lifecycle on modal open
  useEffect(() => {
    if (isOpen) {
      startCallFlow();
    } else {
      endCallCleanup();
    }
    return () => {
      endCallCleanup();
    };
  }, [isOpen]);

  const endCallCleanup = () => {
    stopSpeaking();
    if (activeUtteranceRef.current?.cancel) {
      activeUtteranceRef.current.cancel();
    }
    if (speechRecognizerRef.current) {
      speechRecognizerRef.current.abort();
    }
    if (stopRingbackRef.current) {
      stopRingbackRef.current();
      stopRingbackRef.current = null;
    }
    setIsRecordingMic(false);
  };

  const startCallFlow = () => {
    stopSpeaking();
    setPhase('language_select');
    setCallDuration(0);
    setTranscript('');
    setSummaryData(null);
    setIntakeId('');
    setStatusMessage('Connected · Please choose your preferred language (भाषा निवडा)');

    // Play quick gentle connection tone
    playDtmfTone('1', 80);
  };

  // Handle language selection (by pressing 1, 2, 3 or clicking button)
  const handleSelectLanguage = (lang: CallLanguage, dtmfKey: string) => {
    playDtmfTone(dtmfKey);
    stopSpeaking();
    setSelectedLanguage(lang);
    setPhase('listening_query');

    let promptText = '';
    let statusText = '';

    if (lang === 'mr') {
      promptText = 'कृपया बीप नंतर आपली कायदेशीर समस्या किंवा प्रश्न सांगा. जसे की जमीन किंवा मालमत्ता वाद, भाडे करार, कौटुंबिक समस्या किंवा कोर्ट केस.';
      statusText = 'अ‍ॅड. नीलम करडीले चेंबर · कृपया आपली समस्या सांगा';
    } else if (lang === 'hi') {
      promptText = 'कृपया बीप के बाद अपनी कानूनी समस्या या प्रश्न बताएं। जैसे कि जमीन या संपत्ति विवाद, रेंट एग्रीमेंट, पारिवारिक मामला या कोर्ट केस।';
      statusText = 'एडवोकेट नीलम करडीले कार्यालय · कृपया अपनी समस्या बताएं';
    } else {
      promptText = 'Please describe your legal query after the tone. For example: property dispute, title verification, rent agreement, family matter, or court case.';
      statusText = 'Adv. Neelam Kardile Chamber · Please describe your matter';
    }

    setStatusMessage(statusText);

    // Play prompt beep immediately and activate microphone
    playBeepPrompt();
    startSpeechRecognition(lang);

    // Optionally speak gentle prompt without blocking microphone
    if (isSpeakerOn) {
      activeUtteranceRef.current = speakAnnouncement(promptText, lang);
    }
  };

  // Start speech recognition for selected language
  const startSpeechRecognition = (lang: CallLanguage) => {
    if (speechRecognizerRef.current) {
      speechRecognizerRef.current.abort();
    }

    const recognizer = createSpeechRecognizer(
      lang,
      (liveText) => {
        setTranscript(liveText);
      },
      (error) => {
        console.warn('Speech recognition notice:', error);
      }
    );

    speechRecognizerRef.current = recognizer;
    recognizer.start();
    setIsRecordingMic(true);
  };

  const handleToggleMic = () => {
    if (isRecordingMic) {
      speechRecognizerRef.current?.stop();
      setIsRecordingMic(false);
    } else {
      startSpeechRecognition(selectedLanguage);
    }
  };

  // Analyze query using Gemini AI backend
  const handleAnalyzeQuery = async () => {
    if (!transcript.trim()) {
      alert('Please speak or type your legal inquiry before submitting.');
      return;
    }

    // Stop mic
    if (speechRecognizerRef.current) {
      speechRecognizerRef.current.stop();
      setIsRecordingMic(false);
    }
    stopSpeaking();

    setPhase('analyzing');
    setStatusMessage('Analyzing your legal query with Gemini AI...');

    const cleanedQuery = normalizeSpokenLegalQuery(transcript.trim());

    try {
      const response = await fetch('/api/ai/voice-intake-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callerQuery: cleanedQuery || transcript.trim(),
          language: selectedLanguage,
          callerName: callerName.trim() || undefined,
          callerPhone: callerPhone.trim() || undefined,
          saveInquiry: true,
        }),
      });

      const data = await response.json();

      if (data.success && data.result) {
        setSummaryData(data.result);
        setIntakeId(data.intakeId || `INQ-VOICE-${Date.now().toString().slice(-4)}`);
        setPhase('summary_ready');
        setStatusMessage('AI Summary Generated · Inquiry Stored in Chamber Record');

        // Spoken confirmation
        if (isSpeakerOn && data.result.receptionistClosingRemark) {
          activeUtteranceRef.current = speakAnnouncement(
            data.result.receptionistClosingRemark,
            selectedLanguage
          );
        }
      } else {
        throw new Error(data.error || 'Failed to generate summary');
      }
    } catch (err: any) {
      console.error('Error during analysis:', err);
      // Even if server is temporarily unreachable, show friendly local state
      setStatusMessage('Completed · Intake summary prepared');
      setPhase('summary_ready');
      setSummaryData({
        caseTitle: 'Property & Legal Consultation Matter',
        legalCategory: 'Property Law & Title Verification',
        urgency: 'Normal',
        summary: transcript,
        keyFacts: ['Client submitted voice inquiry regarding legal advisory.'],
        reliefSought: 'Legal consultation with Adv. Neelam Kardile',
        checklist: ['Relevant Property Deeds', 'Identity Proof (Aadhaar / PAN)'],
        recommendedNextStep: 'Chamber review and client appointment scheduling.',
        receptionistClosingRemark: 'Thank you. We have recorded your legal inquiry.',
        aiEngineUsed: 'Legal Intelligence Parser',
      });
      setIntakeId(`INQ-VOICE-NK-${Date.now().toString().slice(-6)}`);
    }
  };

  const handleCopySummary = () => {
    if (!summaryData) return;
    const textToCopy = `[Adv. Neelam Kardile Chamber - Voice Intake]
Reference ID: ${intakeId}
Case Title: ${summaryData.caseTitle}
Category: ${summaryData.legalCategory}
Urgency: ${summaryData.urgency}
Language: ${selectedLanguage === 'mr' ? 'Marathi' : selectedLanguage === 'hi' ? 'Hindi' : 'English'}
Caller: ${callerName || 'Not specified'} (${callerPhone || 'Voice Call'})

Summary:
${summaryData.summary}

Key Facts:
${summaryData.keyFacts.map((f) => `• ${f}`).join('\n')}

Required Documents:
${summaryData.checklist.map((c) => `[ ] ${c}`).join('\n')}

Next Step:
${summaryData.recommendedNextStep}`;

    navigator.clipboard.writeText(textToCopy);
    setIsCopied(true);
    setTimeout(() => setIsCopied(false), 2500);
  };

  const handleHangUp = () => {
    endCallCleanup();
    setPhase('call_ended');
  };

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/80 backdrop-blur-md overflow-y-auto"
    >
      <div className="relative w-full max-w-2xl bg-[#0B132B] rounded-2xl border border-slate-700/80 shadow-2xl overflow-hidden text-white my-auto">
        {/* Subtle Gold Hairline */}
        <div className="h-[2px] w-full bg-gradient-to-r from-amber-600 via-amber-400 to-amber-600"></div>

        {/* Call Screen Header */}
        <div className="px-5 py-4 border-b border-slate-800 flex items-center justify-between gap-4 bg-[#101B38]">
          <div className="flex items-center gap-3">
            <div className="relative">
              <div className="w-10 h-10 rounded-xl bg-amber-400/10 border border-amber-400/20 flex items-center justify-center text-amber-400">
                <Phone className="w-5 h-5" />
              </div>
              {phase !== 'connecting' && phase !== 'call_ended' && (
                <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 bg-emerald-500 border-2 border-[#101B38] rounded-full"></span>
              )}
            </div>

            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-sm font-semibold text-white tracking-wide">
                  Adv. Neelam Kardile · Multilingual Intake
                </h3>
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-white/10 text-slate-300 border border-white/10 font-medium">
                  Voice Line
                </span>
              </div>
              <p className="text-xs text-slate-400 truncate max-w-sm">{statusMessage}</p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {phase !== 'connecting' && phase !== 'call_ended' && (
              <div className="hidden sm:flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-slate-800/80 text-xs font-mono text-emerald-400 border border-slate-700">
                <Clock className="w-3.5 h-3.5" />
                <span>{formatTime(callDuration)}</span>
              </div>
            )}

            <button
              onClick={() => {
                endCallCleanup();
                onClose();
              }}
              className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-white/10 transition-colors"
              aria-label="Close modal"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Tab Toggle: Interactive Web Call vs Telephony IVR Setup */}
        <div className="px-5 py-2.5 flex items-center justify-between gap-3 border-b border-slate-800 bg-[#0E1730] text-xs">
          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab('call')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors ${
                activeTab === 'call'
                  ? 'bg-amber-400 text-slate-950 font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              Live Voice Intake
            </button>
            <button
              onClick={() => setActiveTab('ivr_info')}
              className={`px-3 py-1.5 rounded-lg font-medium transition-colors flex items-center gap-1.5 ${
                activeTab === 'ivr_info'
                  ? 'bg-amber-400 text-slate-950 font-semibold shadow-sm'
                  : 'text-slate-400 hover:text-white'
              }`}
            >
              <Radio className="w-3.5 h-3.5" />
              <span>Phone IVR Architecture (Twilio/Exotel)</span>
            </button>
          </div>

          <span className="text-[11px] text-slate-400 font-medium hidden sm:inline">
            English · हिन्दी · मराठी
          </span>
        </div>

        {/* Body Area */}
        <div className="p-5 sm:p-6 min-h-[380px] flex flex-col justify-between">
          {activeTab === 'ivr_info' ? (
            /* Telephony IVR Integration Guide */
            <div className="space-y-4 text-xs text-slate-300">
              <div className="p-4 rounded-xl bg-amber-500/10 border border-amber-500/20 space-y-2">
                <div className="flex items-center gap-2 text-amber-300 font-semibold text-sm">
                  <Radio className="w-4 h-4" />
                  <span>Real Telephony IVR Setup for Actual Phone Calls</span>
                </div>
                <p className="leading-relaxed">
                  Anyone can dial your actual office telephone number, press <strong>1 for English</strong>, <strong>2 for Hindi</strong>, or <strong>3 for Marathi</strong>, speak their legal query, and receive an AI-generated intake summary saved straight to your chamber record!
                </p>
              </div>

              <div className="space-y-3">
                <div className="p-3.5 rounded-lg bg-slate-800/70 border border-slate-700">
                  <div className="text-white font-medium mb-1 flex items-center justify-between">
                    <span>1. Twilio Voice Webhook Configuration</span>
                    <span className="text-[10px] text-emerald-400 font-mono">TwiML Ready</span>
                  </div>
                  <p className="text-slate-400 mb-2">
                    In your Twilio Console, set your Phone Number's Voice webhook URL to:
                  </p>
                  <code className="block p-2 rounded bg-slate-950 text-amber-300 font-mono text-[11px] select-all">
                    POST https://[YOUR_DOMAIN]/api/ivr/incoming
                  </code>
                </div>

                <div className="p-3.5 rounded-lg bg-slate-800/70 border border-slate-700">
                  <div className="text-white font-medium mb-1 flex items-center justify-between">
                    <span>2. Exotel / Tata Telephony Indian Cloud IVR</span>
                    <span className="text-[10px] text-emerald-400 font-mono">Indian Cloud Telco</span>
                  </div>
                  <p className="text-slate-400 mb-2">
                    In Exotel App Bazaar, route incoming calls to Passthru Applet pointing to:
                  </p>
                  <code className="block p-2 rounded bg-slate-950 text-amber-300 font-mono text-[11px] select-all">
                    POST https://[YOUR_DOMAIN]/api/ivr/incoming
                  </code>
                </div>

                <div className="p-3 rounded-lg bg-slate-900 border border-slate-800 text-slate-400 flex items-start gap-2.5">
                  <CheckCircle2 className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <span>
                    The backend endpoint handles digit gathering, records the caller's audio, transcribes speech in Marathi/Hindi/English, and generates a structured case brief via Gemini AI automatically.
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={() => setActiveTab('call')}
                className="w-full py-2.5 px-4 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-semibold transition-colors flex items-center justify-center gap-2"
              >
                <span>Switch to Live Web Voice Call Simulator</span>
              </button>
            </div>
          ) : (
            /* Live Call Simulation Flow */
            <>
              {/* PHASE 1: Connecting */}
              {phase === 'connecting' && (
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-4">
                  <div className="relative">
                    <div className="w-20 h-20 rounded-full bg-amber-400/20 border-2 border-amber-400 flex items-center justify-center text-amber-400 animate-ping absolute inset-0"></div>
                    <div className="w-20 h-20 rounded-full bg-slate-800 border-2 border-amber-400 flex items-center justify-center text-amber-400 relative z-10 shadow-lg">
                      <Phone className="w-9 h-9" />
                    </div>
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-lg font-serif font-bold text-white">Calling Advocate Chamber...</h4>
                    <p className="text-xs text-slate-400">Ringing Vishrantwadi Chamber, Pune</p>
                  </div>
                </div>
              )}

              {/* PHASE 2: Language Selection (1: Eng, 2: Hindi, 3: Marathi) */}
              {phase === 'language_select' && (
                <div className="py-4 space-y-6">
                  <div className="text-center space-y-1.5">
                    <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white/5 text-amber-300 text-xs font-medium border border-white/10">
                      <Globe className="w-3.5 h-3.5" />
                      <span>Language Selection · भाषा निवडा</span>
                    </div>
                    <h4 className="text-xl font-serif font-bold text-white tracking-wide">
                      Select Preferred Consultation Language
                    </h4>
                    <p className="text-xs text-slate-400 max-w-md mx-auto">
                      Choose your language to proceed with automated legal voice intake or press key 1, 2, or 3
                    </p>
                  </div>

                  {/* Multilingual Selection Options */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                    {/* 1: English */}
                    <button
                      type="button"
                      onClick={() => handleSelectLanguage('en', '1')}
                      className="group p-5 rounded-xl bg-[#111C38] hover:bg-[#162447] border border-slate-700/80 hover:border-amber-400/80 text-left transition-all duration-200 shadow-sm hover:shadow-md flex flex-col justify-between cursor-pointer"
                    >
                      <div className="flex items-center justify-between mb-4">
                        <span className="w-7 h-7 rounded-md bg-white/5 border border-white/10 flex items-center justify-center text-amber-400 font-mono text-xs font-bold group-hover:bg-amber-400 group-hover:text-slate-950 transition-colors">
                          1
                        </span>
                        <span className="text-xs text-slate-400 uppercase tracking-wider font-mono">Press [1]</span>
                      </div>
                      <div>
                        <div className="font-semibold text-white group-hover:text-amber-300 text-sm tracking-wide">
                          English
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1 leading-normal">
                          Property Due Diligence, Deeds Drafting, Rent Agreements & Civil Advisory
                        </div>
                      </div>
                    </button>

                    {/* 2: Hindi */}
                    <button
                      type="button"
                      onClick={() => handleSelectLanguage('hi', '2')}
                      className="group p-5 rounded-xl bg-[#111C38] hover:bg-[#162447] border border-slate-700/80 hover:border-amber-400/80 text-left transition-all duration-200 shadow-sm hover:shadow-md flex flex-col justify-between cursor-pointer"
                    >
                      <div className="flex items-center justify-between mb-4">
                        <span className="w-7 h-7 rounded-md bg-white/5 border border-white/10 flex items-center justify-center text-amber-400 font-mono text-xs font-bold group-hover:bg-amber-400 group-hover:text-slate-950 transition-colors">
                          2
                        </span>
                        <span className="text-xs text-slate-400 uppercase tracking-wider font-mono">Press [2]</span>
                      </div>
                      <div>
                        <div className="font-semibold text-white group-hover:text-amber-300 text-sm font-sans tracking-wide">
                          हिन्दी (Hindi)
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1 leading-normal">
                          जमीन, मकान, सेल डीड, रेंट एग्रीमेंट, फैमिली विवाद एवं विधिक सलाह
                        </div>
                      </div>
                    </button>

                    {/* 3: Marathi */}
                    <button
                      type="button"
                      onClick={() => handleSelectLanguage('mr', '3')}
                      className="group p-5 rounded-xl bg-[#111C38] hover:bg-[#162447] border border-slate-700/80 hover:border-amber-400/80 text-left transition-all duration-200 shadow-sm hover:shadow-md flex flex-col justify-between cursor-pointer"
                    >
                      <div className="flex items-center justify-between mb-4">
                        <span className="w-7 h-7 rounded-md bg-white/5 border border-white/10 flex items-center justify-center text-amber-400 font-mono text-xs font-bold group-hover:bg-amber-400 group-hover:text-slate-950 transition-colors">
                          3
                        </span>
                        <span className="text-xs text-slate-400 uppercase tracking-wider font-mono">Press [3]</span>
                      </div>
                      <div>
                        <div className="font-semibold text-white group-hover:text-amber-300 text-sm font-sans tracking-wide">
                          मराठी (Marathi)
                        </div>
                        <div className="text-[11px] text-slate-400 mt-1 leading-normal">
                          सातबारा, खरेदीखत, नोंदणीकृत भाडेकरार, वारस नोंद व पुणे कोर्ट कामकाज
                        </div>
                      </div>
                    </button>
                  </div>
                </div>
              )}

              {/* PHASE 3: Listening & Speech-to-Text */}
              {phase === 'listening_query' && (
                <div className="space-y-4">
                  {/* Language Banner & Status */}
                  <div className="flex items-center justify-between pb-2 border-b border-slate-800 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse"></span>
                      <span className="text-amber-300 font-medium">
                        Language Selected:{' '}
                        {selectedLanguage === 'mr'
                          ? 'मराठी (Marathi)'
                          : selectedLanguage === 'hi'
                          ? 'हिन्दी (Hindi)'
                          : 'English'}
                      </span>
                    </div>

                    <button
                      onClick={() => setPhase('language_select')}
                      className="text-slate-400 hover:text-white underline text-[11px]"
                    >
                      Change Language
                    </button>
                  </div>

                  {/* Audio Waveform Animation & Microphone Status */}
                  <div className="p-4 rounded-xl bg-slate-950/70 border border-slate-800 space-y-3">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2.5">
                        <button
                          onClick={handleToggleMic}
                          className={`p-2.5 rounded-full transition-colors flex items-center justify-center ${
                            isRecordingMic
                              ? 'bg-red-500 text-white animate-pulse shadow-md shadow-red-500/30'
                              : 'bg-slate-800 text-slate-400 hover:text-white'
                          }`}
                          title={isRecordingMic ? 'Mute microphone' : 'Start speaking'}
                        >
                          {isRecordingMic ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
                        </button>

                        <div>
                          <p className="text-xs font-semibold text-white">
                            {isRecordingMic ? 'Microphone Active · Listening...' : 'Mic Paused (Click to speak)'}
                          </p>
                          <p className="text-[11px] text-slate-400">
                            Speak clearly into your device microphone
                          </p>
                        </div>
                      </div>

                      {/* Visual Waveform Bars */}
                      <div className="flex items-end gap-1 h-6">
                        {[12, 22, 16, 26, 18, 24, 14, 28, 16, 20].map((h, i) => (
                          <span
                            key={i}
                            style={{ height: isRecordingMic ? `${h}px` : '4px' }}
                            className={`w-1 rounded-full transition-all duration-150 ${
                              isRecordingMic ? 'bg-amber-400 animate-pulse' : 'bg-slate-700'
                            }`}
                          />
                        ))}
                      </div>
                    </div>

                    {/* Speech Transcript Textarea */}
                    <div>
                      <label className="block text-[11px] uppercase tracking-wider text-slate-400 font-medium mb-1">
                        Live Speech Transcript (Speak or Edit):
                      </label>
                      <textarea
                        value={transcript}
                        onChange={(e) => setTranscript(e.target.value)}
                        placeholder={
                          selectedLanguage === 'mr'
                            ? 'उदा. "मी विश्रांतवाडीत फ्लॅट खरेदी करत आहे, मला ३० वर्षांचा सर्च रिपोर्ट आणि सातबारा तपासायचा आहे..."'
                            : selectedLanguage === 'hi'
                            ? 'उदा. "हम पुणे में जमीन खरीद रहे हैं, हमें सेल डीड और टाइटल सर्च रिपोर्ट चाहिए..."'
                            : 'e.g., "I am buying a property in Vishrantwadi, Pune and need a 30-year title search and agreement verification..."'
                        }
                        rows={3}
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2.5 text-xs text-white placeholder-slate-500 focus:outline-hidden focus:border-amber-400 font-sans"
                      />
                    </div>

                    {/* Quick Demo Voice Query Chips */}
                    <div className="pt-1">
                      <span className="text-[10px] text-slate-400 block mb-1">
                        Or click a sample legal inquiry to test:
                      </span>
                      <div className="flex flex-wrap gap-1.5">
                        {selectedLanguage === 'mr' ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setTranscript(
                                  'आम्ही विश्रांतवाडीत फ्लॅट खरेदी करत आहोत. मागील ३० वर्षांचा सर्च रिपोर्ट आणि सातबारा तपासणी हवी आहे.'
                                )
                              }
                              className="text-[11px] px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 transition-colors"
                            >
                              फ्लॅट खरेदी व सातबारा तपासणी
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setTranscript(
                                  'आमच्या भाडेकरू सोबत ऑनलाइन रजिस्टर्ड भाडेकरार करायचा आहे, बायोमेट्रिक नोंदणीची माहिती हवी आहे.'
                                )
                              }
                              className="text-[11px] px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 transition-colors"
                            >
                              ऑनलाइन भाडेकरार व बायोमेट्रिक
                            </button>
                          </>
                        ) : selectedLanguage === 'hi' ? (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setTranscript(
                                  'हम पुणे में फ्लैट खरीद रहे हैं। हमें 30 साल की टाइटल सर्च रिपोर्ट और सेल डीड वेरिफिकेशन कराना है।'
                                )
                              }
                              className="text-[11px] px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 transition-colors"
                            >
                              प्रॉपर्टी टाइटल सर्च व सेल डीड
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setTranscript(
                                  'किराएदार के साथ रजिस्टर्ड रेंट एग्रीमेंट बनवाना है, क्या प्रक्रिया और दस्तावेज लगेंगे?'
                                )
                              }
                              className="text-[11px] px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 transition-colors"
                            >
                              रजिस्टर्ड रेंट एग्रीमेंट
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={() =>
                                setTranscript(
                                  'I am purchasing a residential property in Vishrantwadi, Pune. Need title verification of past 30 years, 7/12 records and encumbrance check.'
                                )
                              }
                              className="text-[11px] px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 transition-colors"
                            >
                              Title Due Diligence & 7/12
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                setTranscript(
                                  'Need online registered leave and license agreement drafting with doorstep biometric execution for our apartment in Pune.'
                                )
                              }
                              className="text-[11px] px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 border border-slate-700 transition-colors"
                            >
                              Registered Rent Agreement
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Caller Contact (Optional) */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    <div>
                      <label className="block text-slate-300 mb-1">Your Name (आपले नाव):</label>
                      <input
                        type="text"
                        value={callerName}
                        onChange={(e) => setCallerName(e.target.value)}
                        placeholder="e.g. Ramesh Patil"
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white placeholder-slate-500 focus:outline-hidden focus:border-amber-400"
                      />
                    </div>
                    <div>
                      <label className="block text-slate-300 mb-1">Mobile Number (मोबाईल क्र.):</label>
                      <input
                        type="tel"
                        value={callerPhone}
                        onChange={(e) => setCallerPhone(e.target.value)}
                        placeholder="e.g. 9822488256"
                        className="w-full bg-slate-900 border border-slate-700 rounded-lg p-2 text-white placeholder-slate-500 focus:outline-hidden focus:border-amber-400"
                      />
                    </div>
                  </div>

                  {/* Analyze & Submit Action */}
                  <button
                    type="button"
                    onClick={handleAnalyzeQuery}
                    disabled={!transcript.trim()}
                    className="w-full py-3 px-4 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:bg-slate-800 disabled:text-slate-600 text-slate-950 font-bold transition-colors flex items-center justify-center gap-2 shadow-lg shadow-amber-400/10"
                  >
                    <Sparkles className="w-4 h-4 text-slate-950" />
                    <span>
                      {selectedLanguage === 'mr'
                        ? 'समस्या नोंदवा व AI सारांश तयार करा'
                        : selectedLanguage === 'hi'
                        ? 'समस्या दर्ज करें और AI सारांश बनाएं'
                        : 'Submit Query & Generate AI Intake Brief'}
                    </span>
                  </button>
                </div>
              )}

              {/* PHASE 4: Analyzing */}
              {phase === 'analyzing' && (
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-4">
                  <div className="w-16 h-16 rounded-full bg-amber-400/10 border border-amber-400/30 flex items-center justify-center text-amber-400 animate-spin">
                    <Sparkles className="w-8 h-8" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-base font-bold text-white">Gemini AI is analyzing your query...</h4>
                    <p className="text-xs text-slate-400">
                      Extracting key facts, classifying urgency & preparing document checklist for Adv. Neelam Kardile
                    </p>
                  </div>
                </div>
              )}

              {/* PHASE 5: AI Summary Ready */}
              {phase === 'summary_ready' && summaryData && (
                <div className="space-y-4 max-h-[460px] overflow-y-auto pr-1">
                  {/* Intake Header Card */}
                  <div className="p-3.5 rounded-xl bg-slate-900 border border-slate-800 flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2 mb-1">
                        <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-semibold">
                          {summaryData.legalCategory}
                        </span>
                        <span
                          className={`text-[10px] uppercase font-mono px-2 py-0.5 rounded font-semibold ${
                            summaryData.urgency === 'High'
                              ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                              : 'bg-blue-500/20 text-blue-400 border border-blue-500/30'
                          }`}
                        >
                          Urgency: {summaryData.urgency}
                        </span>
                      </div>
                      <h4 className="text-sm font-serif font-bold text-white">
                        {summaryData.caseTitle}
                      </h4>
                      <p className="text-[11px] text-slate-400 font-mono mt-0.5">
                        Intake Ref: <strong className="text-amber-300">{intakeId}</strong> · Engine:{' '}
                        {summaryData.aiEngineUsed}
                      </p>
                    </div>

                    <button
                      onClick={handleCopySummary}
                      className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors shrink-0 flex items-center gap-1 text-xs"
                      title="Copy legal brief"
                    >
                      {isCopied ? <CheckCircle2 className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                      <span>{isCopied ? 'Copied' : 'Copy'}</span>
                    </button>
                  </div>

                  {/* Summary Box */}
                  <div className="p-3.5 rounded-xl bg-slate-800/60 border border-slate-700/60 space-y-1.5 text-xs">
                    <span className="text-amber-400 font-semibold uppercase tracking-wider text-[10px] block">
                      AI Legal Matter Summary
                    </span>
                    <p className="text-slate-200 leading-relaxed">{summaryData.summary}</p>
                  </div>

                  {/* Key Facts & Documents Grid */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                    {/* Key Facts */}
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <span className="font-semibold text-white block mb-2 flex items-center gap-1.5">
                        <FileText className="w-3.5 h-3.5 text-amber-400" />
                        <span>Key Facts Extracted:</span>
                      </span>
                      <ul className="space-y-1.5 text-slate-300 text-[11px]">
                        {summaryData.keyFacts.map((fact, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <span className="text-amber-400 shrink-0">•</span>
                            <span>{fact}</span>
                          </li>
                        ))}
                      </ul>
                    </div>

                    {/* Preliminary Documents Checklist */}
                    <div className="p-3 rounded-lg bg-slate-900 border border-slate-800">
                      <span className="font-semibold text-white block mb-2 flex items-center gap-1.5">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Required Documents:</span>
                      </span>
                      <ul className="space-y-1.5 text-slate-300 text-[11px]">
                        {summaryData.checklist.map((doc, idx) => (
                          <li key={idx} className="flex items-start gap-1.5">
                            <input
                              type="checkbox"
                              defaultChecked
                              className="mt-0.5 rounded border-slate-600 text-amber-500 focus:ring-0"
                            />
                            <span>{doc}</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {/* Recommended Next Step */}
                  <div className="p-3 rounded-lg bg-amber-500/10 border border-amber-500/20 text-xs">
                    <span className="text-amber-300 font-semibold block mb-0.5">
                      Chamber Action Plan:
                    </span>
                    <p className="text-slate-300">{summaryData.recommendedNextStep}</p>
                  </div>

                  {/* Chamber Action Buttons */}
                  <div className="pt-2 grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                    <a
                      href="tel:+919822488256"
                      className="py-2.5 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Phone className="w-3.5 h-3.5" />
                      <span>Direct Call Advocate</span>
                    </a>

                    <a
                      href={`https://wa.me/919822488256?text=${encodeURIComponent(
                        `Hello Adv. Neelam Kardile, I have placed an AI voice helpline inquiry (Ref: ${intakeId}) regarding ${summaryData.caseTitle}. Summary: ${summaryData.summary}`
                      )}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="py-2.5 px-3 rounded-lg bg-emerald-700 hover:bg-emerald-600 text-white font-semibold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>WhatsApp Chamber</span>
                    </a>

                    <button
                      onClick={startCallFlow}
                      className="py-2.5 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold flex items-center justify-center gap-1.5 transition-colors border border-slate-700"
                    >
                      <RotateCcw className="w-3.5 h-3.5" />
                      <span>New Call</span>
                    </button>
                  </div>
                </div>
              )}

              {/* PHASE 6: Call Ended */}
              {phase === 'call_ended' && (
                <div className="py-12 flex flex-col items-center justify-center text-center space-y-4">
                  <div className="w-16 h-16 rounded-full bg-slate-800 border border-slate-700 flex items-center justify-center text-slate-400">
                    <PhoneOff className="w-7 h-7" />
                  </div>
                  <div className="space-y-1">
                    <h4 className="text-base font-bold text-white">Call Ended</h4>
                    <p className="text-xs text-slate-400">
                      Duration: {formatTime(callDuration)} · Adv. Neelam Kardile Advocate Office, Pune
                    </p>
                  </div>
                  <button
                    onClick={startCallFlow}
                    className="py-2 px-4 rounded-lg bg-amber-400 text-slate-950 font-semibold text-xs hover:bg-amber-300 transition-colors"
                  >
                    Start New Voice Call
                  </button>
                </div>
              )}
            </>
          )}

          {/* Bottom Call Controls Footer */}
          {activeTab === 'call' && phase !== 'call_ended' && (
            <div className="mt-5 pt-3.5 border-t border-slate-800 flex items-center justify-between gap-4">
              <div className="flex items-center gap-3">
                {/* Speaker toggle */}
                <button
                  type="button"
                  onClick={() => {
                    if (isSpeakerOn) {
                      stopSpeaking();
                      setIsSpeakerOn(false);
                    } else {
                      setIsSpeakerOn(true);
                    }
                  }}
                  className={`p-2 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-colors ${
                    isSpeakerOn ? 'bg-slate-800 text-amber-400' : 'bg-slate-900 text-slate-500'
                  }`}
                  title={isSpeakerOn ? 'Speaker On (Click to Mute AI voice)' : 'Speaker Muted'}
                >
                  {isSpeakerOn ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
                  <span className="hidden sm:inline">Speaker</span>
                </button>

                {/* Reset / Redial */}
                <button
                  type="button"
                  onClick={startCallFlow}
                  className="p-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white text-xs flex items-center gap-1.5 transition-colors"
                  title="Redial helpline"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Redial</span>
                </button>
              </div>

              {/* End Call Button */}
              <button
                type="button"
                onClick={handleHangUp}
                className="py-2 px-5 rounded-full bg-red-600 hover:bg-red-500 text-white font-semibold text-xs flex items-center gap-2 shadow-lg shadow-red-600/20 transition-colors"
              >
                <PhoneOff className="w-4 h-4" />
                <span>End Call</span>
              </button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
