/**
 * Web Speech API Helper for Speech Recognition & Text-to-Speech
 * Supporting English (en-IN), Hindi (hi-IN), and Marathi (mr-IN)
 */

export type CallLanguage = 'en' | 'hi' | 'mr';

interface IWindowSpeechRecognition extends Window {
  SpeechRecognition?: any;
  webkitSpeechRecognition?: any;
}

let activeSessionToken = 0;

function getVoicesAsync(): Promise<SpeechSynthesisVoice[]> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return Promise.resolve([]);
  }
  const existing = window.speechSynthesis.getVoices();
  if (existing.length > 0) return Promise.resolve(existing);

  return new Promise((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      window.speechSynthesis.removeEventListener?.('voiceschanged', done);
      resolve(window.speechSynthesis.getVoices());
    };
    window.speechSynthesis.addEventListener?.('voiceschanged', done);
    setTimeout(done, 400);
  });
}

function pickBestVoice(voices: SpeechSynthesisVoice[], lang: CallLanguage): SpeechSynthesisVoice | undefined {
  const prefs =
    lang === 'mr'
      ? ['mr-in', 'mr', 'hi-in', 'hi'] // Fallback to Hindi Devanagari voice if mr-IN isn't installed on OS
      : lang === 'hi'
        ? ['hi-in', 'hi']
        : ['en-in', 'en-gb', 'en-us', 'en'];

  for (const tag of prefs) {
    // Prefer Google / Microsoft natural voices first
    const natural = voices.find(
      (v) =>
        (v.lang.toLowerCase() === tag || v.lang.toLowerCase().startsWith(tag)) &&
        /google|microsoft|natural/i.test(v.name)
    );
    if (natural) return natural;

    const exact = voices.find(
      (v) => v.lang.toLowerCase() === tag || v.lang.toLowerCase().startsWith(tag)
    );
    if (exact) return exact;
  }
  return voices[0];
}

function splitIntoChunks(text: string, maxLen = 160): string[] {
  const clean = text
    .replace(/#{1,6}\s*/g, '')
    .replace(/\*\*(.*?)\*\*/g, '$1')
    .replace(/`(.*?)`/g, '$1')
    .replace(/\[(.*?)\]\(.*?\)/g, '$1')
    .replace(/https?:\/\/\S+/g, '')
    .replace(/[•\-*]\s+/g, '. ')
    .replace(/[🙏🎙️💬✨🎯🌐🏛️📍🤝🏦]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 900);

  if (!clean) return [];

  const sentences = clean.split(/(?<=[.!?।])\s+/);
  const chunks: string[] = [];
  let current = '';

  for (const s of sentences) {
    if (!s) continue;
    if ((current + ' ' + s).trim().length <= maxLen) {
      current = (current + ' ' + s).trim();
    } else {
      if (current) chunks.push(current);
      if (s.length <= maxLen) {
        current = s;
      } else {
        // Split very long sentence by commas/spaces
        const words = s.split(/\s+/);
        let part = '';
        for (const w of words) {
          if ((part + ' ' + w).trim().length <= maxLen) {
            part = (part + ' ' + w).trim();
          } else {
            if (part) chunks.push(part);
            part = w;
          }
        }
        current = part;
      }
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

export function speakAnnouncement(
  text: string,
  lang: CallLanguage,
  onEnd?: () => void
): { cancel: () => void } {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    if (onEnd) setTimeout(onEnd, 300);
    return { cancel: () => {} };
  }

  const myToken = ++activeSessionToken;
  window.speechSynthesis.cancel();
  if (window.speechSynthesis.paused) {
    window.speechSynthesis.resume();
  }

  const chunks = splitIntoChunks(text);
  if (chunks.length === 0) {
    if (onEnd) onEnd();
    return { cancel: () => {} };
  }

  // Small delay after cancel() prevents Chrome from dropping the new utterance
  setTimeout(async () => {
    if (myToken !== activeSessionToken) return;
    const voices = await getVoicesAsync();
    if (myToken !== activeSessionToken) return;

    const voice = pickBestVoice(voices, lang);
    const fallbackLocale = lang === 'mr' ? 'mr-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
    let idx = 0;

    const speakNext = () => {
      if (myToken !== activeSessionToken) return;
      if (idx >= chunks.length) {
        if (onEnd) onEnd();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(chunks[idx]);
      if (voice) {
        utterance.voice = voice;
        utterance.lang = voice.lang;
      } else {
        utterance.lang = fallbackLocale;
      }
      utterance.rate = 0.98;
      utterance.pitch = 1.0;

      utterance.onend = () => {
        idx += 1;
        speakNext();
      };

      utterance.onerror = (e) => {
        if (e.error !== 'interrupted' && e.error !== 'canceled') {
          console.warn('SpeechSynthesis chunk note:', e.error);
        }
        if (myToken === activeSessionToken) {
          idx += 1;
          speakNext();
        }
      };

      window.speechSynthesis.speak(utterance);
    };

    speakNext();
  }, 60);

  return {
    cancel: () => {
      if (myToken === activeSessionToken) {
        activeSessionToken += 1;
      }
      window.speechSynthesis.cancel();
    },
  };
}

export function stopSpeaking() {
  activeSessionToken += 1;
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    window.speechSynthesis.cancel();
  }
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === 'undefined') return false;
  const win = window as unknown as IWindowSpeechRecognition;
  return !!(win.SpeechRecognition || win.webkitSpeechRecognition);
}

export function createSpeechRecognition(
  lang: CallLanguage,
  onResult: (transcript: string, isFinal: boolean) => void,
  onError: (err: string) => void,
  onEnd: () => void
) {
  const win = window as unknown as IWindowSpeechRecognition;
  const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;
  if (!SpeechRec) return null;

  const recognition = new SpeechRec();
  recognition.lang = lang === 'mr' ? 'mr-IN' : lang === 'hi' ? 'hi-IN' : 'en-IN';
  recognition.interimResults = true;
  recognition.continuous = false;
  recognition.maxAlternatives = 1;

  recognition.onresult = (event: any) => {
    let interim = '';
    let finalText = '';
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const t = event.results[i][0].transcript;
      if (event.results[i].isFinal) {
        finalText += t;
      } else {
        interim += t;
      }
    }
    if (finalText) {
      onResult(finalText.trim(), true);
    } else if (interim) {
      onResult(interim.trim(), false);
    }
  };

  recognition.onerror = (event: any) => {
    onError(event.error || 'speech_error');
  };

  recognition.onend = () => {
    onEnd();
  };

  return recognition;
}
