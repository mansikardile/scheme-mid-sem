import React, { useState, useEffect, useRef } from 'react';
import {
  Phone,
  PhoneOff,
  Mic,
  MicOff,
  Volume2,
  Sparkles,
  Settings,
  ShieldCheck,
  CheckCircle2,
  Clock,
  AlertCircle,
  FileText,
  User,
  ExternalLink,
  ChevronDown,
  ChevronUp,
  Radio,
  RotateCcw,
  Info,
} from 'lucide-react';
import { RetellClient, WebCallSession, SessionStatus } from 'retell-client-js-sdk';
import { useTheme } from '@/shared/ThemeContext';
import { useLanguage, SiteLang } from '@/shared/LanguageContext';

type VoiceLang = SiteLang;

const VOICE_UI_COPY: Record<
  VoiceLang,
  {
    langName: string;
    badgeLeft: string;
    badgeRight: string;
    headingPrefix: string;
    headingHighlight: string;
    subheading: string;
    statusLive: string;
    statusConnecting: string;
    statusEnded: string;
    statusStandby: string;
    agentSpeaking: string;
    micMuted: string;
    listening: string;
    directMicNote: string;
    callerInfo: string;
    orbReady: string;
    orbConnecting: string;
    orbSpeaking: string;
    orbListening: string;
    startCall: string;
    muteMic: string;
    unmuteMic: string;
    endCall: string;
    sampleLabel: string;
    samples: string[];
    transcriptTitle: string;
    awaitingSpeech: string;
    turnsSuffix: string;
    transcriptEmpty: string;
    footerCompliance: string;
    footerAudio: string;
  }
> = {
  en: {
    langName: 'English',
    badgeLeft: '24/7 Office Intake Helpline',
    badgeRight: 'Instant Browser Voice Desk',
    headingPrefix: 'Speak with our',
    headingHighlight: 'Office Reception Desk',
    subheading:
      'Connect directly through your browser to outline your legal matter—whether property title verification, deed drafting, or registered rent agreements. Your preliminary brief is securely logged for Adv. Neelam Kardile’s review.',
    statusLive: 'Live Consultation in Progress',
    statusConnecting: 'Connecting to Office Desk...',
    statusEnded: 'Consultation Concluded & Logged',
    statusStandby: 'Office Voice Desk Standby',
    agentSpeaking: 'Office Receptionist is speaking...',
    micMuted: 'Microphone is currently muted',
    listening: 'Listening to your legal inquiry...',
    directMicNote: 'Direct browser microphone call · No telephone charges',
    callerInfo: 'Caller Info',
    orbReady: 'Ready',
    orbConnecting: 'Connecting...',
    orbSpeaking: 'Speaking',
    orbListening: 'Listening',
    startCall: 'Start Voice Consultation',
    muteMic: 'Mute Mic',
    unmuteMic: 'Unmute Mic',
    endCall: 'End Call',
    sampleLabel: 'Sample queries:',
    samples: [
      '“How to verify 7/12 extract for land purchase?”',
      '“What documents are needed for registered rent agreement?”',
      '“Can I schedule an in-person office consultation?”',
    ],
    transcriptTitle: 'Live Conversation Transcript',
    awaitingSpeech: 'Awaiting speech input...',
    turnsSuffix: 'turns recorded',
    transcriptEmpty:
      'A live transcript of your voice consultation will appear here as you speak with our Office Reception Desk.',
    footerCompliance: 'Complies with Bar Council of India standards. Preliminary intake facilitation only.',
    footerAudio: 'Encrypted Browser Audio · Confidential Office Intake',
  },
  hi: {
    langName: 'Hindi',
    badgeLeft: '24/7 चैंबर सहायता हेल्पलाइन',
    badgeRight: 'त्वरित ब्राउज़र वॉइस डेस्क',
    headingPrefix: 'बात करें हमारे',
    headingHighlight: 'चैंबर रिसेप्शन डेस्क से',
    subheading:
      'प्रॉपर्टी टाइटल जांच, कानूनी ड्राफ्टिंग या रजिस्टर्ड रेंट एग्रीमेंट के लिए सीधे अपने ब्राउज़र से बात करें। आपका प्रारंभिक विवरण एड. नीलम करडिले की समीक्षा के लिए सुरक्षित रूप से दर्ज किया जाता है।',
    statusLive: 'लाइव परामर्श जारी है',
    statusConnecting: 'चैंबर डेस्क से जुड़ रहा है...',
    statusEnded: 'परामर्श समाप्त व सुरक्षित दर्ज',
    statusStandby: 'चैंबर वॉइस डेस्क तैयार है',
    agentSpeaking: 'चैंबर रिसेप्शनिस्ट बोल रहे हैं...',
    micMuted: 'माइक्रोफ़ोन अभी म्यूट है',
    listening: 'आपकी कानूनी बात सुनी जा रही है...',
    directMicNote: 'सीधी ब्राउज़र वॉइस कॉल · कोई टेलीफोन शुल्क नहीं',
    callerInfo: 'कॉलर विवरण',
    orbReady: 'तैयार',
    orbConnecting: 'जुड़ रहा है...',
    orbSpeaking: 'बोल रहे हैं',
    orbListening: 'सुन रहे हैं',
    startCall: 'वॉइस परामर्श शुरू करें',
    muteMic: 'माइक म्यूट करें',
    unmuteMic: 'माइक चालू करें',
    endCall: 'कॉल समाप्त करें',
    sampleLabel: 'उदाहरण प्रश्न:',
    samples: [
      '“ज़मीन खरीद के लिए 7/12 उतारा कैसे जांचें?”',
      '“रजिस्टर्ड रेंट एग्रीमेंट के लिए कौन से दस्तावेज़ चाहिए?”',
      '“क्या मैं चैंबर में व्यक्तिगत भेंट का समय ले सकता हूँ?”',
    ],
    transcriptTitle: 'लाइव बातचीत प्रतिलेख',
    awaitingSpeech: 'बोलने की प्रतीक्षा है...',
    turnsSuffix: 'संवाद दर्ज',
    transcriptEmpty:
      'जैसे ही आप चैंबर रिसेप्शन डेस्क से बात करेंगे, आपकी बातचीत का लाइव प्रतिलेख यहाँ दिखाई देगा।',
    footerCompliance: 'बार काउंसिल ऑफ इंडिया के मानकों के अनुरूप। केवल प्रारंभिक जानकारी हेतु।',
    footerAudio: 'सुरक्षित ब्राउज़र ऑडियो · गोपनीय चैंबर सहायता',
  },
  mr: {
    langName: 'Marathi',
    badgeLeft: '२४/७ चेंबर मदत हेल्पलाइन',
    badgeRight: 'त्वरित ब्राउझर व्हॉईस डेस्क',
    headingPrefix: 'संपर्क साधा आमच्या',
    headingHighlight: 'चेंबर रिसेप्शन डेस्कशी',
    subheading:
      'मालमत्तेची टायटल तपासणी, कायदेशीर मसुदा (ड्राफ्टिंग) किंवा नोंदणीकृत भाडेकराराबाबत थेट ब्राउझरवरून संवाद साधा. तुमचा प्राथमिक तपशील अ‍ॅड. नीलम कर्डिले यांच्या पुनरावलोकनासाठी सुरक्षित नोंदवला जातो.',
    statusLive: 'थेट सल्लामसलत सुरू आहे',
    statusConnecting: 'चेंबर डेस्कशी जोडले जात आहे...',
    statusEnded: 'संवाद पूर्ण व सुरक्षित नोंदवला',
    statusStandby: 'चेंबर व्हॉईस डेस्क सज्ज आहे',
    agentSpeaking: 'चेंबर रिसेप्शनिस्ट बोलत आहेत...',
    micMuted: 'मायक्रोफोन सध्या म्यूट आहे',
    listening: 'तुमची कायदेशीर विचारणा ऐकली जात आहे...',
    directMicNote: 'थेट ब्राउझर मायक्रोफोन कॉल · कोणतेही फोन शुल्क नाही',
    callerInfo: 'कॉलर माहिती',
    orbReady: 'सज्ज',
    orbConnecting: 'जोडत आहे...',
    orbSpeaking: 'बोलत आहेत',
    orbListening: 'ऐकत आहेत',
    startCall: 'व्हॉईस सल्लामसलत सुरू करा',
    muteMic: 'माइक म्यूट करा',
    unmuteMic: 'माइक सुरू करा',
    endCall: 'कॉल समाप्त करा',
    sampleLabel: 'नमुना प्रश्न:',
    samples: [
      '“जमीन खरेदीसाठी ७/१२ उतारा कसा तपासावा?”',
      '“नोंदणीकृत भाडेकरारासाठी कोणती कागदपत्रे लागतात?”',
      '“प्रत्यक्ष चेंबर भेटीची वेळ कशी निश्चित करता येईल?”',
    ],
    transcriptTitle: 'थेट संभाषण उतारा',
    awaitingSpeech: 'बोलण्याची प्रतीक्षा आहे...',
    turnsSuffix: 'नोंदी झाल्या',
    transcriptEmpty:
      'तुम्ही चेंबर रिसेप्शन डेस्कशी बोलताच तुमचा थेट संवाद उतारा येथे दिसेल.',
    footerCompliance: 'बार कौन्सिल ऑफ इंडियाच्या नियमांनुसार. केवळ प्राथमिक माहिती संकलनासाठी.',
    footerAudio: 'सुरक्षित ब्राउझर ऑडिओ · गोपनीय चेंबर नोंदणी',
  },
};

interface TranscriptItem {
  role: 'agent' | 'user' | string;
  content: string;
  timestamp?: string;
}

export const RetellVoiceAgentSection: React.FC = () => {
  const { isLight } = useTheme();
  const { lang: voiceLang, setLang: setVoiceLang } = useLanguage();
  const t = VOICE_UI_COPY[voiceLang];
  // Retell credentials state
  const [publicKey, setPublicKey] = useState<string>(() => {
    return (
      localStorage.getItem('retell_public_key') ||
      import.meta.env.VITE_RETELL_PUBLIC_KEY ||
      ''
    );
  });
  const [agentId, setAgentId] = useState<string>(() => {
    return (
      localStorage.getItem('retell_agent_id') ||
      import.meta.env.VITE_RETELL_AGENT_ID ||
      ''
    );
  });
  const [langAgentIds, setLangAgentIds] = useState<{ en?: string; hi?: string; mr?: string }>({});

  // Dynamic caller variables
  const [customerName, setCustomerName] = useState('');
  const [customerPhone, setCustomerPhone] = useState('');
  const [practiceArea, setPracticeArea] = useState('Property Title & Land Due Diligence');

  // Call status and session state
  const [callStatus, setCallStatus] = useState<SessionStatus | 'idle'>('idle');
  const [isMuted, setIsMuted] = useState(false);
  const [isAgentTalking, setIsAgentTalking] = useState(false);
  const [callDuration, setCallDuration] = useState(0);
  const [audioLevel, setAudioLevel] = useState(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [savedInquiryId, setSavedInquiryId] = useState<string | null>(null);
  const [isSavingCall, setIsSavingCall] = useState(false);

  // Settings & variable toggle
  const [showSettings, setShowSettings] = useState(false);
  const [showVariables, setShowVariables] = useState(false);

  // Live transcript
  const [transcript, setTranscript] = useState<TranscriptItem[]>([]);

  // Refs
  const callSessionRef = useRef<WebCallSession | null>(null);
  const durationTimerRef = useRef<number | null>(null);
  const transcriptContainerRef = useRef<HTMLDivElement | null>(null);

  // Load configuration from backend if not set in frontend env
  useEffect(() => {
    fetch('/api/retell/config')
      .then((res) => res.json())
      .then((data) => {
        if (data.success) {
          if (!publicKey && data.publicKey) {
            setPublicKey(data.publicKey);
            localStorage.setItem('retell_public_key', data.publicKey);
          }
          if (!agentId && data.agentId) {
            setAgentId(data.agentId);
            localStorage.setItem('retell_agent_id', data.agentId);
          }
          if (data.agentIds) {
            setLangAgentIds(data.agentIds);
          }
        }
      })
      .catch(() => {
        // ignore background fetch error
      });
  }, []);

  // Duration timer
  useEffect(() => {
    if (callStatus === 'live') {
      durationTimerRef.current = window.setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    } else {
      if (durationTimerRef.current) {
        clearInterval(durationTimerRef.current);
        durationTimerRef.current = null;
      }
    }
    return () => {
      if (durationTimerRef.current) clearInterval(durationTimerRef.current);
    };
  }, [callStatus]);

  // Auto-scroll transcript container only (never scrolls the main window / website)
  useEffect(() => {
    if (transcriptContainerRef.current) {
      transcriptContainerRef.current.scrollTop = transcriptContainerRef.current.scrollHeight;
    }
  }, [transcript]);

  // Clean format MM:SS
  const formatDuration = (secs: number) => {
    const mins = Math.floor(secs / 60);
    const remainder = secs % 60;
    return `${mins.toString().padStart(2, '0')}:${remainder.toString().padStart(2, '0')}`;
  };

  // Save Retell settings
  const handleSaveSettings = (newKey: string, newAgent: string) => {
    setPublicKey(newKey.trim());
    setAgentId(newAgent.trim());
    localStorage.setItem('retell_public_key', newKey.trim());
    localStorage.setItem('retell_agent_id', newAgent.trim());
    setShowSettings(false);
    setErrorMessage(null);
  };

  // Save finished call to chamber dossier
  const handleSaveCallToChamber = async (
    callId: string,
    finalTranscript: TranscriptItem[],
    durationSecs: number
  ) => {
    if (finalTranscript.length === 0) return;
    setIsSavingCall(true);
    try {
      const formattedText = finalTranscript
        .map((t) => `${t.role === 'agent' ? 'Advocate AI Receptionist' : customerName || 'Client'}: ${t.content}`)
        .join('\n');

      const res = await fetch('/api/retell/save-call', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          callId,
          callerName: customerName.trim() || 'Retell Web Caller',
          callerPhone: customerPhone.trim() || 'Browser Voice Call',
          legalCategory: practiceArea,
          duration: durationSecs,
          transcript: formattedText,
          dynamicVariables: {
            customer_name: customerName || 'Client',
            practice_area: practiceArea,
            preferred_language: t.langName,
            location: 'Vishrantwadi, Pune, Maharashtra',
          },
        }),
      });
      const data = await res.json();
      if (data.success && data.inquiryId) {
        setSavedInquiryId(data.inquiryId);
      }
    } catch (e) {
      console.error('Failed to auto-save Retell call to chamber:', e);
    } finally {
      setIsSavingCall(false);
    }
  };

  // Start Retell web call
  const startCall = async () => {
    setErrorMessage(null);
    setSavedInquiryId(null);

    // Validation
    const cleanKey = publicKey.trim();
    const cleanAgent = agentId.trim();

    if (!cleanKey) {
      setErrorMessage(
        'Please enter your Retell Public Key in Settings (or set VITE_RETELL_PUBLIC_KEY in .env).'
      );
      setShowSettings(true);
      return;
    }

    if (!cleanAgent) {
      setErrorMessage(
        'Please enter your Retell Agent ID in Settings (or set VITE_RETELL_AGENT_ID in .env).'
      );
      setShowSettings(true);
      return;
    }

    if (callSessionRef.current && callSessionRef.current.status !== 'ended') {
      return;
    }

    try {
      setCallStatus('connecting');
      setCallDuration(0);
      setTranscript([]);
      setIsMuted(false);

      const client = new RetellClient({ key: cleanKey });
      const activeAgentId =
        (voiceLang === 'hi' && langAgentIds.hi) ||
        (voiceLang === 'mr' && langAgentIds.mr) ||
        cleanAgent;

      const retellLanguageCode =
        voiceLang === 'mr' ? 'mr-IN' : voiceLang === 'hi' ? 'hi-IN' : 'en-IN';

      const beginMessageByLang: Record<VoiceLang, string> = {
        en: "Namaste! Welcome to Advocate Neelam Kardile's office in Pune. How may I assist you today?",
        hi: 'नमस्ते! एडवोकेट नीलम करडिले के पुणे कार्यालय में आपका स्वागत है। बताइए, मैं आपकी क्या सहायता कर सकती हूँ?',
        mr: 'नमस्कार! अ‍ॅडव्होकेट नीलम कर्डिले यांच्या पुणे कार्यालयात आपले स्वागत आहे. मी तुम्हाला कशी मदत करू शकते?',
      };

      const session = client.createWebCall({
        agent_id: activeAgentId,
        transcript: true,
        audio: {
          emitRawAudioSamples: true,
        },
        agent_override: {
          agent: {
            language: retellLanguageCode,
          },
          retell_llm: {
            begin_message: beginMessageByLang[voiceLang],
          },
        },
        retell_llm_dynamic_variables: {
          customer_name: customerName.trim() || 'Valued Client',
          practice_area: practiceArea,
          preferred_language: t.langName,
          chamber_location: 'Vishrantwadi, Pune, Maharashtra',
          advocate_name: 'Adv. Neelam Kardile',
        },
        metadata: {
          practice_area: practiceArea,
          preferred_language: retellLanguageCode,
          source: 'Website Homepage Chamber Voice Desk',
          timestamp: new Date().toISOString(),
        },
        hooks: {
          onStatus: (status) => {
            console.log('[Retell SDK] Call status changed:', status);
            setCallStatus(status);
            if (status === 'ended') {
              setIsAgentTalking(false);
              setAudioLevel(0);
            }
          },
          onTranscript: (updatedTranscript) => {
            if (Array.isArray(updatedTranscript)) {
              const formatted: TranscriptItem[] = updatedTranscript
                .filter((item: any) => typeof item.content === 'string' && item.content.trim() !== '')
                .map((item: any) => ({
                  role: item.role === 'agent' ? 'agent' : 'user',
                  content: item.content,
                  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
                }));
              setTranscript(formatted);
            }
          },
          onAgentStartTalking: () => {
            setIsAgentTalking(true);
          },
          onAgentStopTalking: () => {
            setIsAgentTalking(false);
          },
          onAudio: (samples: Float32Array) => {
            // Calculate RMS audio level for visualizer
            if (samples && samples.length > 0) {
              let sum = 0;
              for (let i = 0; i < samples.length; i += 4) {
                sum += samples[i] * samples[i];
              }
              const rms = Math.sqrt(sum / (samples.length / 4));
              const normalized = Math.min(1, rms * 5);
              setAudioLevel(normalized);
            }
          },
          onEnd: (event) => {
            console.log('[Retell SDK] Call ended event:', event);
            setCallStatus('ended');
            setIsAgentTalking(false);
            setAudioLevel(0);

            // Trigger sync to chamber
            if (session.callId) {
              handleSaveCallToChamber(session.callId, session.transcript as any || [], callDuration);
            }
          },
          onError: (error) => {
            console.error('[Retell SDK] Call error:', error);
            setErrorMessage(
              error?.message ||
              'Connection error. Please check your microphone permissions and ensure this domain is whitelisted in Retell dashboard.'
            );
            setCallStatus('idle');
          },
        },
      });

      callSessionRef.current = session;
    } catch (err: any) {
      console.error('Failed to initiate Retell call:', err);
      setErrorMessage(
        err?.message || 'Could not connect to Retell Voice Agent. Please check credentials.'
      );
      setCallStatus('idle');
    }
  };

  // End active call
  const endCall = async () => {
    if (callSessionRef.current) {
      try {
        await callSessionRef.current.end();
      } catch (err) {
        console.error('Error ending call:', err);
      } finally {
        setCallStatus('ended');
        setIsAgentTalking(false);
        setAudioLevel(0);
      }
    }
  };

  // Toggle microphone mute
  const toggleMute = () => {
    if (!callSessionRef.current) return;
    if (isMuted) {
      callSessionRef.current.unmute();
      setIsMuted(false);
    } else {
      callSessionRef.current.mute();
      setIsMuted(true);
    }
  };

  // Resume audio playback if blocked by browser
  const resumeAudioPlayback = async () => {
    if (callSessionRef.current) {
      try {
        await callSessionRef.current.startAudioPlayback();
      } catch (err) {
        console.error('Error starting audio playback:', err);
      }
    }
  };

  const isCallActive = callStatus === 'live' || callStatus === 'listening' || callStatus === 'connecting';

  return (
    <section
      id="retell-voice-agent"
      className={`py-16 sm:py-24 relative overflow-hidden border-b transition-colors duration-300 ${isLight
        ? 'bg-gradient-to-b from-[#FAF9F6] to-slate-50 text-slate-900 border-slate-200'
        : 'bg-[#0B132B] text-white border-slate-800'
        }`}
    >
      {/* Decorative background grid and ambient glow */}
      <div className="absolute inset-0 pointer-events-none opacity-20 bg-[radial-gradient(#C5A059_1px,transparent_1px)] [background-size:24px_24px]"></div>
      <div className="absolute top-1/4 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[700px] h-[500px] bg-amber-500/[0.06] rounded-full blur-[120px] pointer-events-none"></div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 relative z-10">

        {/* Section Header */}
        <div className="text-center max-w-3xl mx-auto mb-12 sm:mb-16">
          <div
            className={`inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border text-xs font-medium mb-4 ${isLight
              ? 'bg-amber-50 border-amber-200 text-amber-800'
              : 'bg-amber-500/10 border-amber-500/20 text-amber-300'
              }`}
          >
            <Radio className={`w-3.5 h-3.5 ${isLight ? 'text-amber-700' : 'text-amber-400'}`} />
            <span>{t.badgeLeft}</span>
            <span className={isLight ? 'text-amber-300' : 'text-slate-500'}>|</span>
            <span>{t.badgeRight}</span>
          </div>

          <h2 className={`text-3xl sm:text-4xl lg:text-5xl font-serif font-bold tracking-tight ${isLight ? 'text-[#0A192F]' : 'text-white'}`}>
            {t.headingPrefix} <span className={isLight ? 'text-amber-700' : 'text-amber-400'}>{t.headingHighlight}</span>
          </h2>

          <p className={`mt-3.5 text-sm sm:text-base leading-relaxed font-light ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>
            {t.subheading}
          </p>
        </div>

        {/* Main Voice Agent Interactive Terminal */}
        <div
          className={`max-w-4xl mx-auto border rounded-2xl overflow-hidden backdrop-blur-sm transition-colors duration-300 ${isLight
            ? 'bg-white border-slate-200 shadow-xl shadow-slate-200/60'
            : 'bg-[#101B38] border-slate-700/80 shadow-2xl'
            }`}
        >

          {/* Top Bar / Status Banner */}
          <div
            className={`px-5 sm:px-7 py-4 border-b flex flex-wrap items-center justify-between gap-4 ${isLight
              ? 'bg-slate-50/90 border-slate-200'
              : 'bg-slate-900/80 border-slate-700/60'
              }`}
          >
            <div className="flex items-center gap-3">
              <div className="relative">
                <div
                  className={`w-3.5 h-3.5 rounded-full ${callStatus === 'live'
                    ? 'bg-emerald-500 animate-ping'
                    : callStatus === 'connecting'
                      ? 'bg-amber-400 animate-pulse'
                      : 'bg-slate-500'
                    }`}
                />
                <div
                  className={`absolute inset-0 w-3.5 h-3.5 rounded-full ${callStatus === 'live'
                    ? 'bg-emerald-500'
                    : callStatus === 'connecting'
                      ? 'bg-amber-400'
                      : 'bg-slate-500'
                    }`}
                />
              </div>

              <div>
                <div className="flex items-center gap-2">
                  <span className={`text-sm font-semibold ${isLight ? 'text-slate-900' : 'text-white'}`}>
                    {callStatus === 'live'
                      ? t.statusLive
                      : callStatus === 'connecting'
                        ? t.statusConnecting
                        : callStatus === 'ended'
                          ? t.statusEnded
                          : t.statusStandby}
                  </span>
                  {isCallActive && (
                    <span
                      className={`px-2 py-0.5 rounded text-[11px] font-mono ${isLight ? 'bg-amber-100 text-amber-900' : 'bg-white/10 text-amber-300'
                        }`}
                    >
                      {formatDuration(callDuration)}
                    </span>
                  )}
                </div>
                <p className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                  {callStatus === 'live'
                    ? isAgentTalking
                      ? t.agentSpeaking
                      : isMuted
                        ? t.micMuted
                        : t.listening
                    : t.directMicNote}
                </p>
              </div>
            </div>

            {/* Quick Actions (Language Switcher, Caller Info & Settings) */}
            <div className="flex items-center gap-2 flex-wrap">
              {/* Language Switcher */}
              <div
                className={`inline-flex items-center p-0.5 rounded-lg border text-[11px] font-medium ${isLight ? 'bg-white border-slate-200' : 'bg-slate-800/80 border-white/10'
                  }`}
                role="group"
                aria-label="Select voice desk language"
              >
                {(
                  [
                    { id: 'en', label: 'English' },
                    { id: 'hi', label: 'हिन्दी' },
                    { id: 'mr', label: 'मराठी' },
                  ] as { id: VoiceLang; label: string }[]
                ).map((langOpt) => (
                  <button
                    key={langOpt.id}
                    type="button"
                    onClick={() => setVoiceLang(langOpt.id)}
                    className={`px-2.5 py-1 rounded-md transition-all cursor-pointer ${voiceLang === langOpt.id
                      ? isLight
                        ? 'bg-[#0A192F] text-white font-semibold'
                        : 'bg-amber-400 text-slate-950 font-semibold'
                      : isLight
                        ? 'text-slate-600 hover:text-slate-900'
                        : 'text-slate-300 hover:text-white'
                      }`}
                  >
                    {langOpt.label}
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setShowVariables(!showVariables)}
                className={`px-3 py-1.5 text-xs font-medium rounded-lg border transition-all cursor-pointer flex items-center gap-1.5 ${showVariables
                  ? isLight
                    ? 'bg-amber-50 border-amber-300 text-amber-800'
                    : 'bg-amber-400/20 border-amber-400/40 text-amber-300'
                  : isLight
                    ? 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                title="Personalize caller details"
              >
                <User className="w-3.5 h-3.5" />
                <span>{customerName ? customerName : t.callerInfo}</span>
                {showVariables ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
              </button>

              <button
                type="button"
                onClick={() => setShowSettings(!showSettings)}
                className={`p-2 rounded-lg border transition-all cursor-pointer ${showSettings
                  ? 'bg-amber-400 text-slate-950 border-amber-400'
                  : isLight
                    ? 'bg-white border-slate-200 text-slate-500 hover:bg-slate-50 hover:text-slate-900'
                    : 'bg-white/5 border-white/10 text-slate-300 hover:bg-white/10 hover:text-white'
                  }`}
                title="Voice Desk Configuration"
              >
                <Settings className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Caller Details Drawer (Dynamic Variables) */}
          {showVariables && (
            <div className="p-5 bg-slate-900/60 border-b border-slate-700/60 animate-in fade-in slide-in-from-top-2 duration-200">
              <div className="max-w-3xl mx-auto">
                <div className="flex items-center justify-between mb-3">
                  <h4 className="text-xs font-semibold text-amber-300 uppercase tracking-wider flex items-center gap-1.5">
                    <User className="w-3.5 h-3.5" />
                    <span>Your Consultation Details (Optional)</span>
                  </h4>
                  <span className="text-[11px] text-slate-400">Helps our desk prepare your brief</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">Your Full Name</label>
                    <input
                      type="text"
                      placeholder="e.g. Ramesh Kulkarni"
                      value={customerName}
                      onChange={(e) => setCustomerName(e.target.value)}
                      disabled={isCallActive}
                      className="w-full px-3 py-2 text-xs bg-slate-800/90 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">Mobile Number (Optional)</label>
                    <input
                      type="text"
                      placeholder="e.g. 9822488256"
                      value={customerPhone}
                      onChange={(e) => setCustomerPhone(e.target.value)}
                      disabled={isCallActive}
                      className="w-full px-3 py-2 text-xs bg-slate-800/90 border border-slate-700 rounded-lg text-white placeholder-slate-500 focus:outline-none focus:border-amber-400"
                    />
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-slate-300 mb-1">Practice Area of Concern</label>
                    <select
                      value={practiceArea}
                      onChange={(e) => setPracticeArea(e.target.value)}
                      disabled={isCallActive}
                      className="w-full px-3 py-2 text-xs bg-slate-800/90 border border-slate-700 rounded-lg text-white focus:outline-none focus:border-amber-400"
                    >
                      <option value="Property Title & Land Due Diligence">Property Title & 7/12 Search</option>
                      <option value="Sale Deed, Gift Deed, Will Drafting">Legal Drafting (Deeds, Wills)</option>
                      <option value="Online Registered Rent Agreement">Online Rent Agreement</option>
                      <option value="Civil & Commercial Litigation">Civil & Court Litigation</option>
                      <option value="Family, Succession & Legal Heirship">Family & Succession Law</option>
                      <option value="General Legal Advisory">General Legal Consultation</option>
                    </select>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Retell Credentials Configuration Drawer */}
          {showSettings && (
            <div className="p-5 bg-amber-500/[0.04] border-b border-amber-500/20">
              <div className="max-w-3xl mx-auto space-y-4">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-amber-300 font-semibold text-xs uppercase tracking-wider">
                    <Settings className="w-3.5 h-3.5" />
                    <span>Retell AI Authentication Settings</span>
                  </div>
                  <span className="text-[11px] text-slate-400">Stored locally in your browser</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Retell Public Key <span className="text-amber-400">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="key_YOUR_PUBLIC_KEY"
                      value={publicKey}
                      onChange={(e) => setPublicKey(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-900 border border-slate-700 rounded-lg text-amber-300 placeholder-slate-600 focus:outline-none focus:border-amber-400"
                    />
                    <p className="mt-1 text-[10px] text-slate-400">
                      From Retell Dashboard → API Keys → Public Key.
                    </p>
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-slate-300 mb-1">
                      Retell Agent ID <span className="text-amber-400">*</span>
                    </label>
                    <input
                      type="text"
                      placeholder="agent_YOUR_AGENT_ID"
                      value={agentId}
                      onChange={(e) => setAgentId(e.target.value)}
                      className="w-full px-3 py-2 text-xs font-mono bg-slate-900 border border-slate-700 rounded-lg text-amber-300 placeholder-slate-600 focus:outline-none focus:border-amber-400"
                    />
                    <p className="mt-1 text-[10px] text-slate-400">
                      From Retell Dashboard → Agents → Copy Agent ID.
                    </p>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-slate-900/90 border border-slate-800 text-[11px] text-slate-300 flex items-start gap-2.5">
                  <Info className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                  <div>
                    <strong>Important Retell Setup Step:</strong> In your Retell Dashboard, ensure you whitelist your domain (add <code className="text-amber-300 px-1 py-0.5 rounded bg-slate-800">localhost:3000</code> or your live URL) under <em>Allowed Domains</em> so the browser can connect securely via WebRTC.
                  </div>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => handleSaveSettings(publicKey, agentId)}
                    className="px-4 py-2 text-xs font-semibold rounded-lg bg-amber-400 text-slate-950 hover:bg-amber-300 transition-colors cursor-pointer"
                  >
                    Save Configuration
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Interactive Core: Visualizer & Controls */}
          <div className="p-6 sm:p-10 flex flex-col items-center justify-center text-center">

            {/* Visualizer Orb Container */}
            <div className="relative my-4 flex items-center justify-center">

              {/* Outer Glowing Waves */}
              <div
                className={`absolute rounded-full transition-all duration-300 pointer-events-none ${callStatus === 'live'
                  ? 'w-48 h-48 bg-amber-400/20 blur-xl'
                  : callStatus === 'connecting'
                    ? 'w-40 h-40 bg-amber-400/10 blur-lg animate-pulse'
                    : 'w-32 h-32 bg-slate-700/20 blur-md'
                  }`}
                style={{
                  transform: callStatus === 'live' ? `scale(${1 + audioLevel * 0.7})` : undefined,
                }}
              />

              {/* Middle Pulsing Ring */}
              <div
                className={`w-36 h-36 rounded-full border border-amber-400/30 flex items-center justify-center transition-all duration-200 ${callStatus === 'live' && isAgentTalking
                  ? 'border-amber-400 scale-105 shadow-[0_0_30px_rgba(251,191,36,0.3)]'
                  : 'border-slate-700'
                  }`}
                style={{
                  transform: callStatus === 'live' ? `scale(${1 + audioLevel * 0.3})` : undefined,
                }}
              >
                {/* Center Core Button / Indicator */}
                <div
                  className={`w-28 h-28 rounded-full flex flex-col items-center justify-center transition-all duration-300 shadow-inner ${callStatus === 'live'
                    ? isAgentTalking
                      ? 'bg-gradient-to-tr from-amber-500 to-amber-300 text-slate-950 shadow-amber-500/50'
                      : 'bg-gradient-to-tr from-slate-800 to-slate-900 border border-amber-400/40 text-amber-300'
                    : callStatus === 'connecting'
                      ? isLight
                        ? 'bg-amber-50 border border-amber-300 text-amber-700 animate-pulse'
                        : 'bg-slate-800 border border-amber-400/40 text-amber-300 animate-pulse'
                      : isLight
                        ? 'bg-slate-100 border border-slate-200 text-slate-600'
                        : 'bg-slate-800/90 border border-slate-700 text-slate-400'
                    }`}
                >
                  {callStatus === 'live' ? (
                    isAgentTalking ? (
                      <>
                        <Volume2 className="w-8 h-8 animate-bounce" />
                        <span className="text-[10px] font-semibold mt-1 uppercase tracking-wider">{t.orbSpeaking}</span>
                      </>
                    ) : (
                      <>
                        <Mic className="w-8 h-8 text-amber-400 animate-pulse" />
                        <span className="text-[10px] font-medium mt-1 uppercase tracking-wider text-slate-300">{t.orbListening}</span>
                      </>
                    )
                  ) : callStatus === 'connecting' ? (
                    <>
                      <RotateCcw className={`w-7 h-7 animate-spin ${isLight ? 'text-amber-700' : 'text-amber-400'}`} />
                      <span className="text-[10px] font-medium mt-1">{t.orbConnecting}</span>
                    </>
                  ) : (
                    <>
                      <Phone className={`w-8 h-8 ${isLight ? 'text-amber-700' : 'text-amber-400/90'}`} />
                      <span className={`text-[10px] font-medium mt-1 ${isLight ? 'text-slate-600' : 'text-slate-300'}`}>{t.orbReady}</span>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Live Audio Level Equalizer Bar (When connected) */}
            {callStatus === 'live' && (
              <div className="flex items-center gap-1.5 h-6 mb-4">
                {[0.2, 0.5, 0.8, 1.0, 0.7, 0.4, 0.9, 0.3, 0.6].map((multiplier, idx) => {
                  const barHeight = Math.max(4, Math.min(24, (audioLevel * multiplier + 0.1) * 24));
                  return (
                    <div
                      key={idx}
                      className="w-1 rounded-full bg-amber-400 transition-all duration-75"
                      style={{ height: `${barHeight}px` }}
                    />
                  );
                })}
              </div>
            )}

            {/* Error Message Box */}
            {errorMessage && (
              <div className="max-w-md mx-auto mb-5 p-3 rounded-xl bg-rose-500/10 border border-rose-500/30 text-rose-300 text-xs flex items-start gap-2.5 text-left">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-rose-400" />
                <div className="flex-1">
                  <p className="font-semibold">Connection Notice</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-rose-200">{errorMessage}</p>
                </div>
              </div>
            )}

            {/* Primary Action Buttons */}
            <div className="flex flex-wrap items-center justify-center gap-4">
              {!isCallActive ? (
                <button
                  type="button"
                  onClick={startCall}
                  className="inline-flex items-center gap-3 px-8 py-4 text-base font-bold text-slate-950 bg-gradient-to-r from-amber-400 via-amber-300 to-amber-400 hover:from-amber-300 hover:to-amber-200 rounded-xl shadow-lg hover:shadow-amber-400/20 transition-all transform hover:-translate-y-0.5 cursor-pointer"
                >
                  <Phone className="w-5 h-5 text-slate-950 fill-current" />
                  <span>{t.startCall}</span>
                </button>
              ) : (
                <>
                  {/* Mute Button */}
                  <button
                    type="button"
                    onClick={toggleMute}
                    className={`inline-flex items-center gap-2 px-5 py-3.5 text-sm font-semibold rounded-xl border transition-all cursor-pointer ${isMuted
                      ? 'bg-rose-500/20 border-rose-500/40 text-rose-300 hover:bg-rose-500/30'
                      : 'bg-white/10 border-white/20 text-white hover:bg-white/15'
                      }`}
                  >
                    {isMuted ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                    <span>{isMuted ? t.unmuteMic : t.muteMic}</span>
                  </button>

                  {/* Audio Playback Resume (if browser blocked sound) */}
                  <button
                    type="button"
                    onClick={resumeAudioPlayback}
                    className="p-3.5 text-sm font-semibold rounded-xl bg-white/10 hover:bg-white/15 border border-white/20 text-white transition-all cursor-pointer"
                    title="If audio is blocked by your browser, click to enable playback"
                  >
                    <Volume2 className="w-4 h-4" />
                  </button>

                  {/* End Call Button */}
                  <button
                    type="button"
                    onClick={endCall}
                    className="inline-flex items-center gap-2.5 px-7 py-3.5 text-sm font-bold text-white bg-rose-600 hover:bg-rose-500 rounded-xl shadow-lg transition-all cursor-pointer"
                  >
                    <PhoneOff className="w-4 h-4" />
                    <span>{t.endCall}</span>
                  </button>
                </>
              )}
            </div>

            {/* Quick Helper Prompts under Call Button */}
            {!isCallActive && (
              <div className={`mt-6 flex flex-wrap items-center justify-center gap-2 text-xs ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                <span className="text-slate-500">{t.sampleLabel}</span>
                {t.samples.map((tip, idx) => (
                  <span
                    key={idx}
                    className={`px-2.5 py-1 rounded-md border ${isLight
                      ? 'bg-slate-50 border-slate-200 text-slate-600'
                      : 'bg-white/[0.04] border-white/[0.06] text-slate-300'
                      }`}
                  >
                    {tip}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Real-time Live Transcript Drawer */}
          <div
            className={`border-t p-5 sm:p-6 ${isLight ? 'border-slate-200 bg-slate-50/70' : 'border-slate-700/60 bg-slate-950/60'
              }`}
          >
            <div className="flex items-center justify-between mb-3">
              <div className="flex items-center gap-2">
                <FileText className={`w-4 h-4 ${isLight ? 'text-amber-700' : 'text-amber-400'}`} />
                <h3 className={`text-xs font-semibold uppercase tracking-wider ${isLight ? 'text-slate-700' : 'text-slate-300'}`}>
                  {t.transcriptTitle}
                </h3>
              </div>
              <span className={`text-[11px] ${isLight ? 'text-slate-500' : 'text-slate-400'}`}>
                {transcript.length > 0 ? `${transcript.length} ${t.turnsSuffix}` : t.awaitingSpeech}
              </span>
            </div>

            <div
              ref={transcriptContainerRef}
              className="max-h-60 overflow-y-auto space-y-3 pr-2 scrollbar-thin scrollbar-thumb-slate-700"
            >
              {transcript.length === 0 ? (
                <div className="py-8 text-center text-xs text-slate-500 italic">
                  {t.transcriptEmpty}
                </div>
              ) : (
                transcript.map((item, index) => (
                  <div
                    key={index}
                    className={`flex flex-col ${item.role === 'agent' ? 'items-start' : 'items-end'}`}
                  >
                    <div className="flex items-center gap-1.5 mb-1 text-[11px] font-medium text-slate-400">
                      {item.role === 'agent' ? (
                        <>
                          <span className="w-1.5 h-1.5 rounded-full bg-amber-400"></span>
                          <span className="text-amber-300 font-semibold">Chamber Reception Desk</span>
                        </>
                      ) : (
                        <>
                          <span className="text-slate-300 font-semibold">{customerName || 'You (Client)'}</span>
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-400"></span>
                        </>
                      )}
                      {item.timestamp && <span className="text-[10px] text-slate-500">· {item.timestamp}</span>}
                    </div>

                    <div
                      className={`max-w-[85%] px-4 py-2.5 rounded-2xl text-xs sm:text-sm leading-relaxed ${item.role === 'agent'
                        ? 'bg-[#18264A] text-slate-100 rounded-tl-none border border-slate-700/60'
                        : 'bg-amber-400 text-slate-950 font-medium rounded-tr-none shadow-sm'
                        }`}
                    >
                      {item.content}
                    </div>
                  </div>
                ))
              )}
            </div>

            {/* Post-Call Synchronization Banner */}
            {savedInquiryId && (
              <div className="mt-4 p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 text-xs flex items-center justify-between gap-3">
                <div className="flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                  <div>
                    <span className="font-semibold">Consultation Brief Logged:</span> Reference Code{' '}
                    <code className="font-mono text-white bg-slate-900 px-1.5 py-0.5 rounded">
                      {savedInquiryId}
                    </code>
                    <span className="text-emerald-200/80 ml-2 hidden sm:inline">
                      · Submitted to Adv. Neelam Kardile’s chamber for review.
                    </span>
                  </div>
                </div>
              </div>
            )}

            {isSavingCall && (
              <div className="mt-3 text-xs text-amber-300/80 flex items-center gap-2">
                <RotateCcw className="w-3.5 h-3.5 animate-spin text-amber-400" />
                <span>Preparing legal brief &amp; logging to chamber records...</span>
              </div>
            )}
          </div>

          {/* Statutory Bar Council Compliance Footer */}
          <div
            className={`px-6 py-3 border-t text-[11px] flex flex-wrap items-center justify-between gap-2 ${isLight
              ? 'bg-slate-100/80 border-slate-200 text-slate-500'
              : 'bg-slate-900/90 border-slate-800 text-slate-400'
              }`}
          >
            <div className="flex items-center gap-2">
              <ShieldCheck className={`w-3.5 h-3.5 ${isLight ? 'text-amber-700' : 'text-amber-400/80'}`} />
              <span>{t.footerCompliance}</span>
            </div>
            <div className="text-slate-500">
              {t.footerAudio}
            </div>
          </div>
        </div>

      </div>
    </section>
  );
};
