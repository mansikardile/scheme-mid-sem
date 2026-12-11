/**
 * Web Speech API Helper for Speech Recognition & Text-to-Speech
 * Supporting English (en-IN), Hindi (hi-IN), and Marathi (mr-IN)
 */

export type CallLanguage = 'en' | 'hi' | 'mr';

// Type definitions for Web Speech API
interface IWindowSpeechRecognition extends Window {
  SpeechRecognition?: any;
  webkitSpeechRecognition?: any;
}

/**
 * Text-to-speech announcement
 */
export function speakAnnouncement(
  text: string,
  lang: CallLanguage,
  onEnd?: () => void
): { cancel: () => void } {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    if (onEnd) setTimeout(onEnd, 1500);
    return { cancel: () => {} };
  }

  // Cancel any ongoing utterance
  window.speechSynthesis.cancel();

  const utterance = new SpeechSynthesisUtterance(text);
  const locale = lang === 'mr' ? 'mr-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
  utterance.lang = locale;
  utterance.rate = 0.95; // slightly slower for maximum legal clarity
  utterance.pitch = 1.0;

  // Try to pick the most natural voice for this locale
  const voices = window.speechSynthesis.getVoices();
  const matchedVoice = voices.find(
    (v) => v.lang.toLowerCase() === locale.toLowerCase() || v.lang.toLowerCase().startsWith(locale.slice(0, 2))
  );

  if (matchedVoice) {
    utterance.voice = matchedVoice;
  }

  utterance.onend = () => {
    if (onEnd) onEnd();
  };

  utterance.onerror = (e) => {
    // Only log if not intentional cancel
    if (e.error !== 'interrupted' && e.error !== 'canceled') {
      console.warn('SpeechSynthesis error:', e.error);
    }
    if (onEnd) onEnd();
  };

  window.speechSynthesis.speak(utterance);

  return {
    cancel: () => {
      window.speechSynthesis.cancel();
    },
  };
}

export function stopSpeaking() {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

/**
 * Speech-to-Text Recognition instance builder
 */
export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as IWindowSpeechRecognition;
  return !!(win.SpeechRecognition || win.webkitSpeechRecognition);
}

export interface SpeechRecognizerHandle {
  start: () => void;
  stop: () => void;
  abort: () => void;
  isSupported: boolean;
}

export function createSpeechRecognizer(
  lang: CallLanguage,
  onTranscriptChange: (transcript: string, isFinal: boolean) => void,
  onError?: (errorMessage: string) => void
): SpeechRecognizerHandle {
  const win = typeof window !== 'undefined' ? (window as unknown as IWindowSpeechRecognition) : null;
  const SpeechRecognitionClass = win?.SpeechRecognition || win?.webkitSpeechRecognition;

  if (!SpeechRecognitionClass) {
    return {
      start: () => {
        if (onError) onError('Speech recognition is not supported in this browser. Please type your query.');
      },
      stop: () => {},
      abort: () => {},
      isSupported: false,
    };
  }

  const recognition = new SpeechRecognitionClass();
  const locale = lang === 'mr' ? 'mr-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
  recognition.lang = locale;
  recognition.continuous = true;
  recognition.interimResults = true;
  recognition.maxAlternatives = 1;

  let fullTranscript = '';

  recognition.onresult = (event: any) => {
    let interim = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const piece = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        fullTranscript += (fullTranscript ? ' ' : '') + piece;
      } else {
        interim += piece;
      }
    }
    const combined = fullTranscript + (interim ? ' ' + interim : '');
    onTranscriptChange(combined.trim(), false);
  };

  recognition.onerror = (event: any) => {
    if (event.error === 'no-speech') {
      return; // Ignore silence
    }
    if (onError) onError(`Voice input error: ${event.error}`);
  };

  return {
    start: () => {
      try {
        fullTranscript = '';
        recognition.start();
      } catch (err) {
        console.warn('Recognition start caught error:', err);
      }
    },
    stop: () => {
      try {
        recognition.stop();
      } catch (err) {
        // Ignored
      }
    },
    abort: () => {
      try {
        recognition.abort();
      } catch (err) {
        // Ignored
      }
    },
    isSupported: true,
  };
}
