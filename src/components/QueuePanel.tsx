import React from 'react';
import { MonitorPlay, Sparkles, X } from 'lucide-react';
import type { VerseMatch } from '../core/bibleDetector';
import type { BiblePreview } from '../core/biblePreview';
import type { PassageSuggestion } from '../core/contextMatcher';
import type { AppSettings } from '../core/settings';

export interface QueueEntry {
  id: number;
  verse: VerseMatch;
  reference: string;
  timestamp: Date;
  confidence: number;
}

interface QueuePanelProps {
  entries: QueueEntry[];
  selectedId: number | null;
  preview: BiblePreview | null;
  likelyPassage: PassageSuggestion | null;
  settings: AppSettings;
  llmMatching: boolean;
  hasTranscript: boolean;
  onSelect: (id: number) => void;
  onEditReference: (id: number, ref: string) => void;
  onSend: (ref: string) => void;
  onRemove: (id: number) => void;
  onQueueSuggestion: (suggestion: PassageSuggestion) => void;
  onAskLlm: () => void;
}

function validColor(value: string, fallback: string): string {
  const trimmed = value.trim();
  return /^#([0-9a-f]{3}|[0-9a-f]{6})$/i.test(trimmed) ? trimmed : fallback;
}

function formatTime(date: Date): string {
  return date.toLocaleTimeString([], {
    hour12: false,
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

export const QueuePanel: React.FC<QueuePanelProps> = ({
  entries,
  selectedId,
  preview,
  likelyPassage,
  settings,
  llmMatching,
  hasTranscript,
  onSelect,
  onEditReference,
  onSend,
  onRemove,
  onQueueSuggestion,
  onAskLlm,
}) => {
  const selectedEntry = entries.find((e) => e.id === selectedId) ?? null;
  const gradStart = validColor(settings.previewGradientStart, '#1d4ed8');
  const gradEnd = validColor(settings.previewGradientEnd, '#0f172a');
  const previewMaxH = Math.max(140, Math.min(500, settings.previewMaxHeight));

  const previewRef = preview?.reference || 'No verse selected';
  const previewEdition = preview?.edition || settings.previewTranslation || 'KJV';
  const previewBody =
    preview?.body || 'Select a verse from the queue to preview the local canon text here.';
  const previewNote = preview?.note || (preview ? 'Local canon preview' : 'Local preview');

  return (
    <section className="vl-panel" aria-label="Detected Verses Queue">
      <div className="vl-panel-header">
        <span className="vl-panel-title">DETECTED VERSES</span>
        <span className={`vl-count-badge ${entries.length > 0 ? 'has-items' : ''}`}>
          {entries.length}
        </span>
      </div>

      {settings.contextDetectionEnabled && (
        <div className="vl-likely-card">
          <div className="vl-likely-top">
            <span className="vl-panel-title">LIKELY PASSAGE</span>
            <div className="vl-likely-badges">
              {likelyPassage?.method === 'llm' && (
                <span className="vl-method-chip">LLM</span>
              )}
              <span className={`vl-score-badge ${likelyPassage ? 'active' : ''}`}>
                {likelyPassage ? `${likelyPassage.scorePercent}%` : '—'}
              </span>
            </div>
          </div>
          <div className="vl-likely-ref">
            {likelyPassage ? likelyPassage.reference : 'Waiting for enough sermon context…'}
          </div>
          <div className="vl-likely-summary">
            {likelyPassage
              ? likelyPassage.text.length > 170
                ? `${likelyPassage.text.slice(0, 167).trimEnd()}…`
                : likelyPassage.text
              : 'When no explicit verse is mentioned, VerseListener infers a likely passage locally or via your configured LLM router.'}
          </div>
          <div className="vl-likely-bottom">
            <span className="vl-likely-meta">
              {likelyPassage
                ? `${likelyPassage.method} match from last ${settings.contextWindowSeconds}s`
                : `Rolling context: ${settings.contextWindowSeconds}s`}
            </span>
            <div className="vl-likely-actions">
              {settings.llmEnabled && (
                <button
                  type="button"
                  className="vl-btn"
                  style={{ minHeight: 28, padding: '4px 9px', fontSize: 11 }}
                  disabled={!hasTranscript || llmMatching}
                  onClick={onAskLlm}
                  title={`Ask ${settings.llmProvider} to match the recent sermon context`}
                >
                  <Sparkles size={12} />
                  {llmMatching ? 'Matching…' : 'LLM Match'}
                </button>
              )}
              <button
                type="button"
                className="vl-btn vl-btn-primary"
                style={{ minHeight: 28, padding: '4px 10px', fontSize: 12 }}
                disabled={!likelyPassage}
                onClick={() => likelyPassage && onQueueSuggestion(likelyPassage)}
              >
                Queue Suggestion
              </button>
            </div>
          </div>
        </div>
      )}

      <div
        className="vl-preview-card"
        style={{
          background: `linear-gradient(135deg, ${gradStart} 0%, ${gradEnd} 100%)`,
          maxHeight: `${previewMaxH}px`,
        }}
      >
        <div className="vl-preview-header">
          <div>
            <div className="vl-preview-eyebrow">VERSE PREVIEW</div>
            <div className="vl-preview-ref">{previewRef}</div>
          </div>
          <span className="vl-preview-edition">{previewEdition}</span>
        </div>
        <div className="vl-preview-body-wrap">
          <div className="vl-preview-body">{previewBody}</div>
          <div className={`vl-preview-note ${preview && !preview.found ? 'warn' : ''}`}>
            {previewNote}
          </div>
        </div>
      </div>

      <div className="vl-queue-list">
        {entries.length === 0 ? (
          <div className="vl-queue-empty">
            No verses queued yet. Speak or type a reference like <strong>John 3:16</strong>.
          </div>
        ) : (
          entries.map((entry) => {
            const pct = Math.round(entry.confidence * 100);
            const isSelected = entry.id === selectedId;
            return (
              <button
                key={entry.id}
                type="button"
                className={`vl-queue-item ${isSelected ? 'selected' : ''}`}
                onClick={() => onSelect(entry.id)}
              >
                <div className="vl-queue-item-top">
                  <span className="vl-queue-ref">{entry.reference}</span>
                  <span className={`vl-conf-badge ${pct >= 80 ? 'high' : 'mid'}`}>{pct}%</span>
                </div>
                <div className="vl-queue-item-bottom">
                  <span className="vl-time-pill">{formatTime(entry.timestamp)}</span>
                  <span className="vl-raw-text" title={entry.verse.rawText}>
                    &ldquo;{entry.verse.rawText}&rdquo;
                  </span>
                </div>
              </button>
            );
          })
        )}
      </div>

      <div className="vl-action-area">
        <label className="vl-action-label" htmlFor="edit-ref-input">
          Edit reference before sending:
        </label>
        <input
          id="edit-ref-input"
          type="text"
          className="vl-input"
          placeholder="Select a verse above…"
          disabled={!selectedEntry}
          value={selectedEntry ? selectedEntry.reference : ''}
          onChange={(e) => selectedEntry && onEditReference(selectedEntry.id, e.target.value)}
        />
        <div className="vl-btn-row">
          <button
            type="button"
            className="vl-btn vl-btn-send"
            disabled={!selectedEntry || !selectedEntry.reference.trim()}
            onClick={() => selectedEntry && onSend(selectedEntry.reference.trim())}
          >
            <MonitorPlay size={15} />
            Send to Presenter / Copy
          </button>
          <button
            type="button"
            className="vl-btn vl-btn-remove"
            disabled={!selectedEntry}
            onClick={() => selectedEntry && onRemove(selectedEntry.id)}
          >
            <X size={15} />
            Remove
          </button>
        </div>
        <div className="vl-hotkey-hint">Ctrl+Shift+S → send top verse</div>
      </div>
    </section>
  );
};
