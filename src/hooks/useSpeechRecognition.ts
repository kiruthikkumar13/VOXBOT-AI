import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: ArrayLike<{
    isFinal: boolean;
    0: { transcript: string; confidence: number };
  }>;
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onstart: (() => void) | null;
  onresult: ((event: SpeechRecognitionEventLike) => void) | null;
  onerror: ((event: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechCtor = new () => SpeechRecognitionLike;

function getSpeechConstructor(): SpeechCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechCtor;
    webkitSpeechRecognition?: SpeechCtor;
  };
  return win.SpeechRecognition ?? win.webkitSpeechRecognition ?? null;
}

export interface UseSpeechOptions {
  lang: string;
  onFinalTranscript: (transcript: string) => void;
}

export function useSpeechRecognition({ lang, onFinalTranscript }: UseSpeechOptions) {
  const [supported] = useState<boolean>(() => typeof window !== 'undefined' && Boolean(getSpeechConstructor()));
  const [listening, setListening] = useState(false);
  const [interimText, setInterimText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);
  const onFinalRef = useRef(onFinalTranscript);

  useEffect(() => {
    onFinalRef.current = onFinalTranscript;
  }, [onFinalTranscript]);

  useEffect(() => {
    return () => {
      recognitionRef.current?.abort();
    };
  }, []);

  const stop = useCallback(() => {
    recognitionRef.current?.stop();
    setListening(false);
  }, []);

  const start = useCallback(() => {
    const Ctor = getSpeechConstructor();
    if (!Ctor) {
      setError('Browser Web Speech API is not supported here. Use Chrome/Edge, text input, or local Vosk.');
      return;
    }

    setError(null);
    setInterimText('');

    try {
      const recognition = new Ctor();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = lang || 'en-US';

      recognition.onstart = () => {
        setListening(true);
      };

      recognition.onresult = (event) => {
        let interim = '';
        let finalChunk = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const entry = event.results[i];
          if (entry.isFinal) {
            finalChunk += entry[0].transcript;
          } else {
            interim += entry[0].transcript;
          }
        }
        setInterimText(interim.trim());
        if (finalChunk.trim()) {
          setInterimText('');
          onFinalRef.current(finalChunk.trim());
        }
      };

      recognition.onerror = (event) => {
        if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
          setError('Microphone permission denied. Enable microphone access in your browser settings.');
        } else if (event.error === 'no-speech') {
          setError('No speech detected. Click the microphone and speak clearly.');
        } else {
          setError(`Voice recognition error: ${event.error}`);
        }
        setListening(false);
      };

      recognition.onend = () => {
        setListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch {
      setError('Unable to start microphone capture. Check browser permissions or use text fallback.');
      setListening(false);
    }
  }, [lang]);

  return {
    supported,
    listening,
    interimText,
    error,
    setError,
    start,
    stop,
  };
}
