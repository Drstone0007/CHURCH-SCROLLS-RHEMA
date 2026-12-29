import { useCallback, useEffect, useRef, useState } from 'react';

interface SpeechRecognitionAlternativeLike {
  transcript: string;
  confidence: number;
}

interface SpeechRecognitionResultLike {
  isFinal: boolean;
  length: number;
  [index: number]: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  resultIndex: number;
  results: {
    length: number;
    [index: number]: SpeechRecognitionResultLike;
  };
}

interface SpeechRecognitionErrorEventLike {
  error: string;
}

interface SpeechRecognitionLike {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: SpeechRecognitionErrorEventLike) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
}

type SpeechRecognitionCtor = new () => SpeechRecognitionLike;

function getSpeechRecognitionCtor(): SpeechRecognitionCtor | null {
  const win = window as unknown as {
    SpeechRecognition?: SpeechRecognitionCtor;
    webkitSpeechRecognition?: SpeechRecognitionCtor;
  };
  return win.SpeechRecognition || win.webkitSpeechRecognition || null;
}

export interface SpeechCaptureCallbacks {
  language: string;
  onPartial: (text: string) => void;
  onFinal: (text: string) => void;
  onStatus: (msg: string) => void;
  onAudioStatus: (msg: string) => void;
  onError: (msg: string) => void;
}

export function useSpeechCapture(callbacks: SpeechCaptureCallbacks) {
  const [listening, setListening] = useState(false);
  const [samples, setSamples] = useState<number[]>(() => new Array(96).fill(0));
  const [level, setLevel] = useState(0);

  const activeRef = useRef(false);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const rafRef = useRef<number | null>(null);
  const recRef = useRef<SpeechRecognitionLike | null>(null);
  const cbRef = useRef(callbacks);
  cbRef.current = callbacks;

  const speechSupported = typeof window !== 'undefined' && getSpeechRecognitionCtor() !== null;

  const stop = useCallback(() => {
    activeRef.current = false;
    setListening(false);

    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (recRef.current) {
      try {
        recRef.current.onend = null;
        recRef.current.stop();
      } catch {
        // ignore
      }
      recRef.current = null;
    }
    if (streamRef.current) {
      for (const track of streamRef.current.getTracks()) {
        track.stop();
      }
      streamRef.current = null;
    }
    if (audioCtxRef.current) {
      audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }

    setSamples(new Array(96).fill(0));
    setLevel(0);
    cbRef.current.onPartial('');
    cbRef.current.onAudioStatus('stopped');
  }, []);

  const start = useCallback(async () => {
    if (activeRef.current) return;
    activeRef.current = true;
    setListening(true);
    cbRef.current.onAudioStatus('starting…');

    // 1. Live microphone waveform via Web Audio API
    if (navigator.mediaDevices?.getUserMedia) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (!activeRef.current) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const ctx = new AudioCtx();
        audioCtxRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        source.connect(analyser);

        const timeData = new Float32Array(analyser.fftSize);
        const pump = () => {
          if (!activeRef.current) return;
          analyser.getFloatTimeDomainData(timeData);
          const nextSamples = new Array<number>(96);
          const step = timeData.length / 96;
          let sqSum = 0;
          for (let i = 0; i < 96; i++) {
            const v = timeData[Math.floor(i * step)] ?? 0;
            nextSamples[i] = Math.max(-1, Math.min(1, v * 2.2));
            sqSum += v * v;
          }
          const rms = Math.sqrt(sqSum / 96);
          const normLevel = Math.max(0, Math.min(1, rms * 3.5));
          setSamples(nextSamples);
          setLevel(normLevel);
          rafRef.current = requestAnimationFrame(pump);
        };
        rafRef.current = requestAnimationFrame(pump);
        cbRef.current.onAudioStatus('mic active');
      } catch (err) {
        cbRef.current.onAudioStatus('mic unavailable');
        cbRef.current.onError(
          `Microphone access unavailable (${err instanceof Error ? err.message : 'permission denied'}). You can still type or paste sermon text below.`
        );
      }
    } else {
      cbRef.current.onAudioStatus('no mic API');
    }

    // 2. Real-time Speech Recognition via Web Speech API
    const Ctor = getSpeechRecognitionCtor();
    if (!Ctor) {
      cbRef.current.onStatus('Browser Speech API unavailable — use the text input below to test live detection.');
      return;
    }

    const startRecognition = () => {
      if (!activeRef.current) return;
      const rec = new Ctor();
      rec.continuous = true;
      rec.interimResults = true;
      rec.lang = cbRef.current.language || 'en-US';

      rec.onresult = (ev) => {
        let interim = '';
        for (let i = ev.resultIndex; i < ev.results.length; i++) {
          const result = ev.results[i];
          const transcript = result[0]?.transcript ?? '';
          if (result.isFinal) {
            const trimmed = transcript.trim();
            if (trimmed) {
              cbRef.current.onFinal(trimmed);
            }
          } else {
            interim += transcript;
          }
        }
        cbRef.current.onPartial(interim.trim());
      };

      rec.onerror = (ev) => {
        if (ev.error === 'no-speech' || ev.error === 'aborted') return;
        cbRef.current.onError(`Speech recognition error: ${ev.error}`);
      };

      rec.onend = () => {
        if (activeRef.current) {
          try {
            rec.start();
          } catch {
            // ignore restart race
          }
        }
      };

      try {
        rec.start();
        recRef.current = rec;
        cbRef.current.onStatus('Listening via Web Speech API…');
      } catch (err) {
        cbRef.current.onError(`Could not start speech recognition: ${err instanceof Error ? err.message : 'unknown'}`);
      }
    };

    startRecognition();
  }, []);

  useEffect(() => stop, [stop]);

  return {
    listening,
    samples,
    level,
    speechSupported,
    start,
    stop,
  };
}
