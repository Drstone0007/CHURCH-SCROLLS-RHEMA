import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Play,
  Square,
  Settings,
  Sparkles,
  Trash2,
  SunMoon,
  MonitorPlay,
} from 'lucide-react';
import { BibleDetector, type VerseMatch } from './core/bibleDetector';
import { biblePreviewLibrary, type BiblePreview } from './core/biblePreview';
import { contextMatcher, type PassageSuggestion } from './core/contextMatcher';
import { loadSettings, saveSettings, type AppSettings } from './core/settings';
import {
  fetchLlmStatus,
  requestLlmPassageMatch,
  type LlmStatus,
} from './core/llmClient';
import { useSpeechCapture } from './core/useSpeechCapture';
import { TranscriptPanel, type TranscriptSegment } from './components/TranscriptPanel';
import { QueuePanel, type QueueEntry } from './components/QueuePanel';
import { SettingsModal } from './components/SettingsModal';
import { WelcomeModal, type WelcomeChoice } from './components/WelcomeModal';
import { PresenterModal } from './components/PresenterModal';

const CONTEXT_IMMEDIATE_SCORE = 0.55;
const CONTEXT_STABLE_HIT_COUNT = 2;
const CONTEXT_MISS_GRACE = 2;
const MAX_SEGMENTS = 300;

export const App: React.FC = () => {
  const [settings, setSettings] = useState<AppSettings>(() => loadSettings());
  const [segments, setSegments] = useState<TranscriptSegment[]>([]);
  const [partialText, setPartialText] = useState('');
  const [entries, setEntries] = useState<QueueEntry[]>([]);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const [preview, setPreview] = useState<BiblePreview | null>(null);
  const [likelyPassage, setLikelyPassage] = useState<PassageSuggestion | null>(null);
  const [detectedCount, setDetectedCount] = useState(0);

  const [audioStatus, setAudioStatus] = useState('idle');
  const [canonStatus, setCanonStatus] = useState('loading…');
  const [statusMessage, setStatusMessage] = useState('Ready');
  const [llmStatus, setLlmStatus] = useState<LlmStatus | null>(null);
  const [llmMatching, setLlmMatching] = useState(false);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [welcomeOpen, setWelcomeOpen] = useState(() => !loadSettings().welcomeCompleted);
  const [presenterPreview, setPresenterPreview] = useState<BiblePreview | null>(null);
  const [copiedCue, setCopiedCue] = useState(false);

  const detectorRef = useRef(new BibleDetector());
  const nextSegIdRef = useRef(1);
  const nextEntryIdRef = useRef(1);
  const contextSegmentsRef = useRef<Array<{ ts: number; text: string }>>([]);
  const streakRef = useRef({ reference: '', count: 0 });
  const lastSuggestionRef = useRef<PassageSuggestion | null>(null);
  const missCountRef = useRef(0);
  const entriesRef = useRef<QueueEntry[]>(entries);
  entriesRef.current = entries;

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const segmentsRef = useRef(segments);
  segmentsRef.current = segments;

  // Apply theme attribute to root
  useEffect(() => {
    document.documentElement.setAttribute('data-theme', settings.theme);
  }, [settings.theme]);

  // Load server-side provider-agnostic LLM readiness status
  useEffect(() => {
    let cancelled = false;
    fetchLlmStatus().then((status) => {
      if (!cancelled && status) setLlmStatus(status);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Preload local KJV canon and build TF-IDF index
  useEffect(() => {
    let cancelled = false;
    setCanonStatus(`loading ${settings.previewTranslation}…`);
    biblePreviewLibrary
      .loadEdition(settings.previewTranslation)
      .then(({ edition, verses }) => {
        if (cancelled) return;
        const count = Object.keys(verses).length;
        setCanonStatus(`${edition} (${count.toLocaleString()} verses)`);
        setTimeout(() => {
          if (!cancelled) {
            contextMatcher.buildIndex(verses);
          }
        }, 40);
      })
      .catch(() => {
        if (!cancelled) setCanonStatus('unavailable');
      });
    return () => {
      cancelled = true;
    };
  }, [settings.previewTranslation]);

  // Refresh verse preview whenever selection or reference changes
  const selectedEntry = entries.find((e) => e.id === selectedId) ?? null;
  useEffect(() => {
    if (!selectedEntry) {
      setPreview(null);
      return;
    }
    const refText = selectedEntry.reference.trim();
    if (!refText) {
      setPreview(null);
      return;
    }
    let cancelled = false;
    const syncPreview = biblePreviewLibrary.getPreviewSync(refText, settings.previewTranslation);
    setPreview(syncPreview);
    biblePreviewLibrary.getPreview(refText, settings.previewTranslation).then((resolved) => {
      if (!cancelled) setPreview(resolved);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedEntry?.id, selectedEntry?.reference, settings.previewTranslation]);

  const resetContextSuggestion = useCallback(() => {
    streakRef.current = { reference: '', count: 0 };
    lastSuggestionRef.current = null;
    missCountRef.current = 0;
    setLikelyPassage(null);
  }, []);

  const resetContextTracking = useCallback(() => {
    contextSegmentsRef.current = [];
    resetContextSuggestion();
  }, [resetContextSuggestion]);

  const maybeSuggestContext = useCallback((text: string): PassageSuggestion | null => {
    const s = settingsRef.current;
    if (!s.contextDetectionEnabled || !contextMatcher.isReady) return null;

    const now = Date.now() / 1000;
    contextSegmentsRef.current.push({ ts: now, text: text.trim() });
    const maxAge = Math.max(5, s.contextWindowSeconds);
    while (
      contextSegmentsRef.current.length > 0 &&
      now - contextSegmentsRef.current[0].ts > maxAge
    ) {
      contextSegmentsRef.current.shift();
    }

    const combined = contextSegmentsRef.current.map((seg) => seg.text).join(' ').trim();
    const exclude = new Set(entriesRef.current.map((e) => e.reference));
    const suggestion = contextMatcher.suggest(combined, exclude);

    if (!suggestion) {
      missCountRef.current += 1;
      if (lastSuggestionRef.current && missCountRef.current <= CONTEXT_MISS_GRACE) {
        return lastSuggestionRef.current;
      }
      streakRef.current = { reference: '', count: 0 };
      lastSuggestionRef.current = null;
      return null;
    }

    lastSuggestionRef.current = suggestion;
    missCountRef.current = 0;

    if (suggestion.reference === streakRef.current.reference) {
      streakRef.current.count += 1;
    } else {
      streakRef.current = { reference: suggestion.reference, count: 1 };
    }

    if (suggestion.score >= CONTEXT_IMMEDIATE_SCORE) return suggestion;
    if (streakRef.current.count < CONTEXT_STABLE_HIT_COUNT) return null;
    return suggestion;
  }, []);

  const addVerseToQueue = useCallback((vm: VerseMatch, select = false): boolean => {
    const needle = vm.reference.trim().toLowerCase();
    const existing = entriesRef.current.find((e) => e.reference.trim().toLowerCase() === needle);
    if (existing) {
      if (select) setSelectedId(existing.id);
      return false;
    }

    const newEntry: QueueEntry = {
      id: nextEntryIdRef.current++,
      verse: vm,
      reference: vm.reference,
      timestamp: new Date(),
      confidence: vm.confidence,
    };
    setEntries((prev) => [...prev, newEntry]);
    if (select || entriesRef.current.length === 0) {
      setSelectedId(newEntry.id);
    }
    return true;
  }, []);

  const processFinalText = useCallback(
    (text: string) => {
      const cleaned = text.trim();
      if (!cleaned) return;

      const highlightMatches = detectorRef.current.findAllSpans(cleaned);
      const newMatches = detectorRef.current.detect(cleaned, true);

      setSegments((prev) => {
        const next = [
          ...prev,
          { id: nextSegIdRef.current++, text: cleaned, matches: highlightMatches },
        ];
        return next.length > MAX_SEGMENTS ? next.slice(-MAX_SEGMENTS) : next;
      });
      setPartialText('');

      if (newMatches.length > 0) {
        let added = 0;
        newMatches.forEach((vm, idx) => {
          if (addVerseToQueue(vm, idx === 0 && entriesRef.current.length === 0)) {
            added += 1;
          }
        });
        if (added > 0) {
          setDetectedCount((c) => c + added);
          setStatusMessage(`Detected ${newMatches.map((m) => m.reference).join(', ')}`);
        }
        resetContextSuggestion();
      } else {
        const suggestion = maybeSuggestContext(cleaned);
        setLikelyPassage(suggestion);
      }
    },
    [addVerseToQueue, maybeSuggestContext, resetContextSuggestion]
  );

  const handleAskLlm = useCallback(async () => {
    const recent = segmentsRef.current
      .slice(-6)
      .map((s) => s.text)
      .join(' ')
      .trim();
    if (!recent) return;

    setLlmMatching(true);
    setStatusMessage(`Asking ${settingsRef.current.llmProvider} for likely passage…`);
    const result = await requestLlmPassageMatch({
      transcript: recent,
      provider: settingsRef.current.llmProvider,
      model: settingsRef.current.llmModel,
    });
    setLlmMatching(false);

    if (!result.ok) {
      setStatusMessage(`⚠ ${result.error}`);
      return;
    }

    const { match } = result;
    const loaded = await biblePreviewLibrary.getPreview(
      match.reference,
      settingsRef.current.previewTranslation
    );
    const parsedMatches = detectorRef.current.findAllSpans(match.reference);
    const vm: VerseMatch =
      parsedMatches[0] ?? {
        rawText: match.reason || match.reference,
        book: match.reference,
        chapter: 1,
        verseStart: null,
        verseEnd: null,
        startPos: 0,
        endPos: match.reference.length,
        confidence: match.confidence,
        reference: match.reference,
      };

    const suggestion: PassageSuggestion = {
      reference: match.reference,
      text: loaded.found ? loaded.body : match.reason || 'Suggested by LLM router.',
      score: match.confidence,
      scorePercent: Math.round(match.confidence * 100),
      method: 'llm',
      verseMatch: { ...vm, confidence: match.confidence },
    };

    lastSuggestionRef.current = suggestion;
    setLikelyPassage(suggestion);
    setStatusMessage(
      `LLM match (${match.provider}): ${match.reference} (${suggestion.scorePercent}%)`
    );
  }, []);

  const capture = useSpeechCapture({
    language: settings.speechLanguage,
    onPartial: setPartialText,
    onFinal: processFinalText,
    onStatus: (msg) => setStatusMessage(msg),
    onAudioStatus: setAudioStatus,
    onError: (msg) => setStatusMessage(`⚠ ${msg}`),
  });

  const handleToggleListening = useCallback(() => {
    if (capture.listening) {
      capture.stop();
      setStatusMessage('Listening stopped.');
    } else {
      detectorRef.current.reset();
      resetContextTracking();
      capture.start();
    }
  }, [capture, resetContextTracking]);

  const handleClear = useCallback(() => {
    setSegments([]);
    setPartialText('');
    setEntries([]);
    setSelectedId(null);
    setPreview(null);
    setDetectedCount(0);
    detectorRef.current.reset();
    resetContextTracking();
    setStatusMessage('Cleared transcript and queue.');
  }, [resetContextTracking]);

  const handleToggleTheme = useCallback(() => {
    setSettings((prev) => {
      const next: AppSettings = { ...prev, theme: prev.theme === 'dark' ? 'light' : 'dark' };
      saveSettings(next);
      return next;
    });
  }, []);

  const handleSendReference = useCallback(async (reference: string) => {
    const ref = reference.trim();
    if (!ref) return;
    const loaded = await biblePreviewLibrary.getPreview(ref, settingsRef.current.previewTranslation);
    const textToCopy =
      settingsRef.current.ewCopyWithText && loaded.found
        ? `${loaded.reference} (${loaded.edition})\n${loaded.body}`
        : ref;

    let copied = false;
    try {
      await navigator.clipboard.writeText(textToCopy);
      copied = true;
    } catch {
      // clipboard permission may be denied inside sandboxed iframes
    }
    setCopiedCue(copied);
    setPresenterPreview(loaded);
    setStatusMessage(
      copied
        ? `Presenting '${ref}' and copied cue for ${settingsRef.current.ewWindowTitle}.`
        : `Presenting '${ref}'.`
    );
  }, []);

  const handleSendTopVerse = useCallback(() => {
    if (entriesRef.current.length > 0) {
      handleSendReference(entriesRef.current[0].reference);
    }
  }, [handleSendReference]);

  const handleRemoveEntry = useCallback(
    (id: number) => {
      setEntries((prev) => {
        const next = prev.filter((e) => e.id !== id);
        if (selectedId === id) {
          setSelectedId(next.length > 0 ? next[0].id : null);
        }
        return next;
      });
    },
    [selectedId]
  );

  const handleEditReference = useCallback((id: number, ref: string) => {
    setEntries((prev) => prev.map((e) => (e.id === id ? { ...e, reference: ref } : e)));
  }, []);

  const handleQueueSuggestion = useCallback(
    (suggestion: PassageSuggestion) => {
      const vm: VerseMatch = {
        ...suggestion.verseMatch,
        confidence: suggestion.score,
      };
      if (addVerseToQueue(vm, true)) {
        setDetectedCount((c) => c + 1);
        setLikelyPassage(null);
        setStatusMessage(`Queued suggested passage: ${suggestion.reference}`);
      }
    },
    [addVerseToQueue]
  );

  const handleSaveSettings = useCallback((next: AppSettings) => {
    setSettings(next);
    saveSettings(next);
    setSettingsOpen(false);
    setStatusMessage(`Settings saved (LLM provider: ${next.llmProvider}).`);
    fetchLlmStatus().then((status) => {
      if (status) setLlmStatus(status);
    });
  }, []);

  const handleWelcomeChoice = useCallback(
    (choice: WelcomeChoice) => {
      setWelcomeOpen(false);
      setSettings((prev) => {
        const next = { ...prev, welcomeCompleted: true };
        saveSettings(next);
        return next;
      });
      if (choice === 'start_listening') {
        handleToggleListening();
      } else if (choice === 'configure') {
        setSettingsOpen(true);
      } else if (choice === 'try_sample') {
        processFinalText(
          'Today we are reading from Romans 8:28 through 30, and remember John 3:16.'
        );
        processFinalText(
          'The Lord is my shepherd I shall not want he maketh me to lie down in green pastures.'
        );
      }
    },
    [handleToggleListening, processFinalText]
  );

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && presenterPreview) {
        setPresenterPreview(null);
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        handleSendTopVerse();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        handleToggleListening();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSendTopVerse, handleToggleListening, presenterPreview]);

  const activeLlmConfigured =
    llmStatus?.configuredProviders?.[settings.llmProvider] ?? false;

  return (
    <div className="vl-app">
      <header className="vl-toolbar">
        <div className="vl-brand">
          <img src="/assets/verseListener_logo.png" alt="VerseListener" />
          <span>VerseListener</span>
        </div>

        <button
          type="button"
          className={`vl-tool-btn ${capture.listening ? 'active' : ''}`}
          onClick={handleToggleListening}
          title="Start / stop audio capture and transcription [Ctrl+R]"
        >
          {capture.listening ? <Square size={14} /> : <Play size={14} />}
          {capture.listening ? 'Stop Listening' : 'Start Listening'}
        </button>

        <div className="vl-tool-sep" />

        <button
          type="button"
          className="vl-tool-btn"
          onClick={handleSendTopVerse}
          disabled={entries.length === 0}
          title="Present top queued verse [Ctrl+Shift+S]"
        >
          <MonitorPlay size={14} />
          Present Top Cue
        </button>

        <button
          type="button"
          className="vl-tool-btn"
          onClick={() => setSettingsOpen(true)}
        >
          <Settings size={14} />
          Settings
        </button>

        <button
          type="button"
          className="vl-tool-btn"
          onClick={() => setWelcomeOpen(true)}
        >
          <Sparkles size={14} />
          Welcome
        </button>

        <div className="vl-tool-sep" />

        <button type="button" className="vl-tool-btn" onClick={handleClear}>
          <Trash2 size={14} />
          Clear
        </button>

        <div className="vl-toolbar-spacer" />

        <button type="button" className="vl-tool-btn" onClick={handleToggleTheme}>
          <SunMoon size={14} />
          {settings.theme === 'dark' ? 'Light Theme' : 'Dark Theme'}
        </button>
      </header>

      <main className="vl-workspace">
        <div className="vl-pane-left">
          <TranscriptPanel
            listening={capture.listening}
            samples={capture.samples}
            level={capture.level}
            segments={segments}
            partialText={partialText}
            fontSize={settings.fontSize}
            theme={settings.theme}
            onSubmitText={processFinalText}
          />
        </div>
        <div className="vl-pane-right">
          <QueuePanel
            entries={entries}
            selectedId={selectedId}
            preview={preview}
            likelyPassage={likelyPassage}
            settings={settings}
            llmMatching={llmMatching}
            hasTranscript={segments.length > 0}
            onSelect={setSelectedId}
            onEditReference={handleEditReference}
            onSend={handleSendReference}
            onRemove={handleRemoveEntry}
            onQueueSuggestion={handleQueueSuggestion}
            onAskLlm={handleAskLlm}
          />
        </div>
      </main>

      <footer className="vl-statusbar">
        <span className="vl-statusbar-msg">{statusMessage}</span>
        <div className="vl-statusbar-items">
          <span>Audio: {audioStatus}</span>
          <span className={activeLlmConfigured ? 'vl-sb-ok' : 'vl-sb-warn'}>
            LLM: {settings.llmProvider}
          </span>
          <span className={capture.speechSupported ? 'vl-sb-ok' : 'vl-sb-warn'}>
            Speech: {capture.speechSupported ? 'Web Speech API' : 'Text input'}
          </span>
          <span>Canon: {canonStatus}</span>
          <span>Verses detected: {detectedCount}</span>
        </div>
      </footer>

      {settingsOpen && (
        <SettingsModal
          settings={settings}
          availableEditions={biblePreviewLibrary.availableEditions()}
          llmStatus={llmStatus}
          onSave={handleSaveSettings}
          onClose={() => setSettingsOpen(false)}
          onReopenWelcome={() => {
            setSettingsOpen(false);
            setWelcomeOpen(true);
          }}
        />
      )}

      {welcomeOpen && <WelcomeModal onChoose={handleWelcomeChoice} />}

      {presenterPreview && (
        <PresenterModal
          preview={presenterPreview}
          copied={copiedCue}
          onCopy={async () => {
            const textToCopy =
              settings.ewCopyWithText && presenterPreview.found
                ? `${presenterPreview.reference} (${presenterPreview.edition})\n${presenterPreview.body}`
                : presenterPreview.reference;
            try {
              await navigator.clipboard.writeText(textToCopy);
              setCopiedCue(true);
            } catch {
              setCopiedCue(false);
            }
          }}
          onClose={() => setPresenterPreview(null)}
        />
      )}
    </div>
  );
};
