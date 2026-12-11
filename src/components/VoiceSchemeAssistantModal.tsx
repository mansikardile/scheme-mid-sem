import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Send,
  Sparkles,
  ArrowUpRight,
  UserCheck,
  Award,
  Loader2,
  Languages,
} from 'lucide-react';
import type { Scheme, UserProfile } from '../types';
import { ollamaService, type ChatMessage } from '../services/ollamaService';
import {
  createSpeechRecognition,
  isSpeechRecognitionSupported,
  speakAnnouncement,
  stopSpeaking,
  type CallLanguage,
} from '../utils/speechHelper';

interface VoiceSchemeAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile?: UserProfile | null;
  onSelectScheme: (scheme: Scheme) => void;
}

const GREETINGS: Record<CallLanguage, (name: string, cat: string, state: string) => string> = {
  en: (name, cat, state) =>
    `Namaste ${name}! I already have your ${cat} profile in ${state} loaded. Tell me what kind of scheme or scholarship you are looking for.`,
  hi: (name, cat, state) =>
    `नमस्ते ${name}! मेरे पास ${state} में आपकी ${cat} प्रोफ़ाइल पहले से लोड है। बताइए, आप किस योजना या छात्रवृत्ति की तलाश कर रहे हैं?`,
  mr: (name, cat, state) =>
    `नमस्कार ${name}! तुमची ${state} मधील ${cat} प्रोफाइल माझ्याकडे आधीपासून आहे. तुम्हाला कोणती योजना किंवा शिष्यवृत्ती हवी आहे ते सांगा.`,
};

export const VoiceSchemeAssistantModal: React.FC<VoiceSchemeAssistantModalProps> = ({
  isOpen,
  onClose,
  userProfile,
  onSelectScheme,
}) => {
  const [lang, setLang] = useState<CallLanguage>('en');
  const [isListening, setIsListening] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isMuted, setIsMuted] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [textInput, setTextInput] = useState('');
  const [statusError, setStatusError] = useState<string | null>(null);
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [matchedSchemes, setMatchedSchemes] = useState<Scheme[]>([]);

  const recognitionRef = useRef<any>(null);
  const transcriptEndRef = useRef<HTMLDivElement>(null);

  const firstName = userProfile?.fullName ? userProfile.fullName.split(' ')[0] : 'Citizen';
  const categoryLabel = userProfile?.selectedCategory || 'student';
  const stateLabel = userProfile?.answers?.state || 'Maharashtra';
  const casteLabel = userProfile?.answers?.casteCategory || 'General';
  const incomeLabel = userProfile?.answers?.annualIncome
    ? `₹${Number(userProfile.answers.annualIncome).toLocaleString('en-IN')}`
    : 'Not set';

  useEffect(() => {
    if (!isOpen) {
      stopSpeaking();
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      setIsSpeaking(false);
      return;
    }

    const greeting = GREETINGS[lang](firstName, categoryLabel, stateLabel);
    setHistory([
      {
        id: 'voice_welcome',
        sender: 'bot',
        text: greeting,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      },
    ]);
    setMatchedSchemes([]);
    setStatusError(null);

    if (!isMuted) {
      setIsSpeaking(true);
      speakAnnouncement(greeting, lang, () => setIsSpeaking(false));
    }

    return () => {
      stopSpeaking();
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
    };
  }, [isOpen, lang, firstName, categoryLabel, stateLabel]);

  useEffect(() => {
    transcriptEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history, interimText, isProcessing]);

  if (!isOpen) return null;

  const handleUserQuery = async (spokenText: string) => {
    const query = spokenText.trim();
    if (!query || isProcessing) return;

    setStatusError(null);
    setInterimText('');
    setIsProcessing(true);
    stopSpeaking();

    const langHint =
      lang === 'hi'
        ? ' [Please reply concisely in Hindi (हिन्दी) so it can be spoken aloud clearly.]'
        : lang === 'mr'
          ? ' [Please reply concisely in Marathi (मराठी) so it can be spoken aloud clearly.]'
          : ' [Keep the answer concise and conversational so it can be spoken aloud clearly.]';

    const userMsg: ChatMessage = {
      id: `vusr_${Date.now()}`,
      sender: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    };

    const nextHistory = [...history, userMsg];
    setHistory(nextHistory);

    try {
      const response = await ollamaService.generateChatResponse({
        userMessage: `${query}${langHint}`,
        chatHistory: nextHistory,
        userProfile,
      });

      const botMsg: ChatMessage = {
        id: `vbot_${Date.now()}`,
        sender: 'bot',
        text: response.replyText,
        timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        matchedSchemes: response.matchedSchemes,
      };

      setHistory((prev) => [...prev, botMsg]);
      setMatchedSchemes(response.matchedSchemes || []);

      if (!isMuted && response.replyText) {
        setIsSpeaking(true);
        speakAnnouncement(response.replyText, lang, () => setIsSpeaking(false));
      }
    } catch {
      setStatusError('Could not reach the AI assistant right now. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  const toggleListening = () => {
    if (isListening) {
      try {
        recognitionRef.current?.stop();
      } catch {
        // ignore
      }
      setIsListening(false);
      return;
    }

    if (!isSpeechRecognitionSupported()) {
      setStatusError('Voice microphone is not supported in this browser. Type your question below.');
      return;
    }

    stopSpeaking();
    setIsSpeaking(false);
    setStatusError(null);

    const rec = createSpeechRecognition(
      lang,
      (transcript, isFinal) => {
        if (isFinal) {
          setIsListening(false);
          void handleUserQuery(transcript);
        } else {
          setInterimText(transcript);
        }
      },
      (err) => {
        setIsListening(false);
        if (err === 'not-allowed') {
          setStatusError('Microphone permission denied. Allow mic access or type below.');
        } else if (err !== 'aborted' && err !== 'no-speech') {
          setStatusError(`Voice input note: ${err}. You can also type below.`);
        }
      },
      () => {
        setIsListening(false);
      }
    );

    if (rec) {
      recognitionRef.current = rec;
      setIsListening(true);
      rec.start();
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-6 bg-black/75 backdrop-blur-md animate-in fade-in duration-200">
      <div
        data-lenis-prevent
        className="relative w-full max-w-2xl h-[90dvh] sm:h-[680px] max-h-[92dvh] rounded-2xl sm:rounded-3xl bg-white dark:bg-[#0c1220] border border-slate-200 dark:border-white/15 shadow-2xl flex flex-col overflow-hidden"
      >
        {/* Header */}
        <div className="p-4 bg-gradient-to-r from-slate-900 via-emerald-950 to-slate-900 text-white flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className={`w-10 h-10 rounded-2xl flex items-center justify-center border shrink-0 ${
              isListening
                ? 'bg-rose-500/20 border-rose-400 text-rose-300 animate-pulse'
                : isSpeaking
                  ? 'bg-emerald-500/20 border-emerald-400 text-emerald-300 animate-pulse'
                  : 'bg-white/10 border-white/20 text-emerald-300'
            }`}>
              <Sparkles className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-sm font-extrabold tracking-tight truncate">
                Scheme Sathi Voice Helper
              </h3>
              <p className="text-[11px] text-emerald-300/90 font-medium truncate">
                {isListening
                  ? 'Listening to your voice...'
                  : isProcessing
                    ? 'Matching schemes with Gemini Flash-Lite...'
                    : isSpeaking
                      ? 'Speaking response...'
                      : 'Profile Memory Active • EN / HI / MR'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            {/* Language Switcher */}
            <div className="flex items-center bg-black/30 rounded-xl p-0.5 border border-white/15">
              <Languages className="w-3.5 h-3.5 text-white/70 mx-1.5 hidden sm:block" />
              {(['en', 'hi', 'mr'] as CallLanguage[]).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => setLang(code)}
                  className={`px-2 py-1 rounded-lg text-[10px] font-bold uppercase cursor-pointer transition-all ${
                    lang === code ? 'bg-emerald-500 text-white' : 'text-white/70 hover:text-white'
                  }`}
                >
                  {code === 'en' ? 'EN' : code === 'hi' ? 'हिं' : 'मर'}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => {
                if (!isMuted) stopSpeaking();
                setIsMuted(!isMuted);
              }}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              title={isMuted ? 'Unmute Voice' : 'Mute Voice'}
            >
              {isMuted ? <VolumeX className="w-4 h-4 text-amber-300" /> : <Volume2 className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={onClose}
              className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white cursor-pointer"
              title="Close Voice Helper"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Loaded Profile Memory Strip */}
        <div className="px-4 py-2 bg-emerald-50 dark:bg-emerald-950/30 border-b border-emerald-200/70 dark:border-emerald-500/20 flex flex-wrap items-center gap-2 text-[11px] text-emerald-800 dark:text-emerald-300 shrink-0">
          <span className="inline-flex items-center gap-1 font-bold">
            <UserCheck className="w-3.5 h-3.5" />
            Profile Memory:
          </span>
          <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/30 font-semibold capitalize">
            {categoryLabel.replace('_', ' ')}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/30 font-semibold">
            {stateLabel}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/30 font-semibold">
            {casteLabel}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-white dark:bg-slate-900 border border-emerald-200 dark:border-emerald-500/30 font-semibold">
            Income: {incomeLabel}
          </span>
        </div>

        {/* Transcript & Matched Schemes */}
        <div
          data-lenis-prevent
          className="flex-1 overflow-y-auto p-4 space-y-3 bg-slate-50/70 dark:bg-[#080d17]"
        >
          {history.map((msg) => {
            const isUser = msg.sender === 'user';
            return (
              <div key={msg.id} className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}>
                <div
                  className={`max-w-[88%] px-4 py-2.5 rounded-2xl text-xs leading-relaxed ${
                    isUser
                      ? 'bg-emerald-600 text-white rounded-br-sm'
                      : 'bg-white dark:bg-[#121c32] text-slate-800 dark:text-slate-200 border border-slate-200 dark:border-white/10 rounded-bl-sm shadow-sm'
                  }`}
                >
                  {msg.text}
                </div>
                <span className="text-[9px] text-slate-400 mt-1 px-1">{msg.timestamp}</span>
              </div>
            );
          })}

          {interimText && (
            <div className="flex justify-end">
              <div className="max-w-[85%] px-4 py-2 rounded-2xl bg-emerald-500/20 border border-emerald-500/40 text-xs text-emerald-700 dark:text-emerald-300 italic">
                {interimText}...
              </div>
            </div>
          )}

          {isProcessing && (
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400 px-2">
              <Loader2 className="w-3.5 h-3.5 animate-spin text-emerald-500" />
              <span>Checking your eligibility across 3,600+ schemes...</span>
            </div>
          )}

          {matchedSchemes.length > 0 && (
            <div className="pt-2 space-y-2">
              <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5 px-1">
                <Award className="w-3.5 h-3.5 text-emerald-500" />
                <span>Recommended Schemes For Your Profile</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {matchedSchemes.map((s) => (
                  <button
                    key={s.id}
                    type="button"
                    onClick={() => {
                      onSelectScheme(s);
                      onClose();
                    }}
                    className="text-left p-3 rounded-2xl bg-white dark:bg-[#10182b] border border-emerald-500/30 hover:border-emerald-500 transition-all shadow-sm space-y-1.5 cursor-pointer group"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[9px] font-bold uppercase px-2 py-0.5 rounded bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                        {s.type}
                      </span>
                      <ArrowUpRight className="w-3.5 h-3.5 text-slate-400 group-hover:text-emerald-500 shrink-0" />
                    </div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white line-clamp-2">
                      {s.title}
                    </div>
                    <div className="text-[11px] font-semibold text-emerald-600 dark:text-emerald-400 truncate">
                      {s.financialBenefitText}
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {statusError && (
            <div className="px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] text-amber-700 dark:text-amber-300">
              {statusError}
            </div>
          )}

          <div ref={transcriptEndRef} />
        </div>

        {/* Voice Mic + Text Input Controls */}
        <div className="p-3 sm:p-4 bg-white dark:bg-[#0c1220] border-t border-slate-200 dark:border-white/10 space-y-2.5 shrink-0">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleListening}
              disabled={isProcessing}
              className={`px-4 py-2.5 rounded-xl font-bold text-xs flex items-center gap-2 transition-all cursor-pointer shrink-0 ${
                isListening
                  ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/30'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-md shadow-emerald-600/20'
              }`}
            >
              {isListening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
              <span>{isListening ? 'Stop' : 'Speak'}</span>
            </button>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (textInput.trim()) {
                  const t = textInput;
                  setTextInput('');
                  void handleUserQuery(t);
                }
              }}
              className="flex-1 flex items-center gap-2"
            >
              <input
                type="text"
                value={textInput}
                onChange={(e) => setTextInput(e.target.value)}
                placeholder={
                  lang === 'hi'
                    ? 'यहाँ बोलें या लिखें...'
                    : lang === 'mr'
                      ? 'येथे बोला किंवा टाइप करा...'
                      : 'Or type your question...'
                }
                className="flex-1 px-3.5 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-900 border border-slate-200 dark:border-white/10 text-xs text-slate-900 dark:text-white focus:outline-none focus:border-emerald-500"
              />
              <button
                type="submit"
                disabled={!textInput.trim() || isProcessing}
                className="p-2.5 rounded-xl bg-slate-900 dark:bg-emerald-600 text-white disabled:opacity-40 cursor-pointer shrink-0"
                title="Send"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          </div>
        </div>
      </div>
    </div>
  );
};
