import React, { useEffect, useRef, useState } from 'react';
import { Send } from 'lucide-react';
import type { VerseMatch } from '../core/bibleDetector';

export interface TranscriptSegment {
  id: number;
  text: string;
  matches: VerseMatch[];
}

interface TranscriptPanelProps {
  listening: boolean;
  samples: number[];
  level: number;
  segments: TranscriptSegment[];
  partialText: string;
  fontSize: number;
  theme: 'dark' | 'light';
  onSubmitText: (text: string) => void;
}

const SAMPLE_SERMON_LINES = [
  'Let us turn together to Romans 8:28 through 30 this morning.',
  'As Jesus reminds us in John 3:16, God so loved the world.',
  'The Lord is my shepherd I shall not want he maketh me to lie down in green pastures.',
  'Open with me to 1 Corinthians 13:4 and also Psalm 23.',
];

export const TranscriptPanel: React.FC<TranscriptPanelProps> = ({
  listening,
  samples,
  level,
  segments,
  partialText,
  fontSize,
  theme,
  onSubmitText,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [manualText, setManualText] = useState('');

  // Auto-scroll on new transcript segment
  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [segments]);

  // Paint waveform canvas matching AudioWaveformWidget in ui/transcript_panel.py
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = window.devicePixelRatio || 1;
    const width = canvas.clientWidth || 400;
    const height = canvas.clientHeight || 58;
    if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    const bgIdle = theme === 'dark' ? '#13161d' : '#f1f5f9';
    const bgActive = theme === 'dark' ? '#121722' : '#eff6ff';
    const centerLine = theme === 'dark' ? '#253047' : '#cbd5e1';

    ctx.fillStyle = listening ? bgActive : bgIdle;
    ctx.fillRect(0, 0, width, height);

    if (listening) {
      const glowAlpha = Math.min((40 + 90 * level) / 255, 0.45);
      ctx.fillStyle = `rgba(37, 99, 235, ${glowAlpha.toFixed(3)})`;
      ctx.fillRect(0, 0, width, height);
    }

    const centerY = height / 2;
    ctx.strokeStyle = centerLine;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(10, centerY);
    ctx.lineTo(width - 10, centerY);
    ctx.stroke();

    if (!listening) return;

    const left = 10;
    const right = width - 10;
    const amp = Math.max(8, height * (0.18 + level * 0.22));
    const count = Math.max(1, samples.length - 1);

    ctx.strokeStyle = theme === 'dark' ? '#6ea8ff' : '#2563eb';
    ctx.lineWidth = 2;
    ctx.lineJoin = 'round';
    ctx.beginPath();
    for (let i = 0; i < samples.length; i++) {
      const x = left + ((right - left) * i) / count;
      const y = centerY - samples[i] * amp;
      if (i === 0) ctx.moveTo(x, y);
      else ctx.lineTo(x, y);
    }
    ctx.stroke();
  }, [listening, samples, level, theme]);

  let audioStatusText = 'IDLE';
  let audioStatusColor = theme === 'dark' ? '#4a5073' : '#64748b';
  if (listening) {
    if (level >= 0.22) {
      audioStatusText = `SIGNAL ${Math.round(level * 100)}%`;
      audioStatusColor = theme === 'dark' ? '#4ade80' : '#15803d';
    } else if (level >= 0.06) {
      audioStatusText = `LOW ${Math.round(level * 100)}%`;
      audioStatusColor = theme === 'dark' ? '#fbbf24' : '#b45309';
    } else {
      audioStatusText = 'QUIET';
      audioStatusColor = '#64748b';
    }
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = manualText.trim();
    if (!trimmed) return;
    onSubmitText(trimmed);
    setManualText('');
  };

  return (
    <section className="vl-panel" aria-label="Live Transcription">
      <div className="vl-panel-header">
        <span className="vl-panel-title">LIVE TRANSCRIPTION</span>
        <div className="vl-status-inline">
          <span className={`vl-live-dot ${listening ? 'listening' : ''}`} />
          <span style={{ color: listening ? (theme === 'dark' ? '#4ade80' : '#15803d') : audioStatusColor }}>
            {listening ? 'LISTENING' : 'NOT LISTENING'}
          </span>
        </div>
      </div>

      <div className="vl-monitor">
        <div className="vl-monitor-head">
          <span className="vl-panel-title">AUDIO MONITOR</span>
          <span style={{ color: audioStatusColor, fontSize: 10, fontWeight: 600 }}>
            {audioStatusText}
          </span>
        </div>
        <canvas ref={canvasRef} className="vl-waveform-canvas" />
      </div>

      <div
        ref={scrollRef}
        className="vl-transcript-area"
        style={{ fontSize: `${fontSize}px` }}
      >
        {segments.length === 0 ? (
          <div className="vl-transcript-empty">
            <div>
              Click <strong>Start Listening</strong> (<code>Ctrl+R</code>) to capture live microphone speech,
              or type/paste a sermon line below to detect Bible verses and match passages from the local KJV canon.
            </div>
            <div className="vl-sample-prompts">
              {SAMPLE_SERMON_LINES.map((line) => (
                <button
                  key={line}
                  type="button"
                  className="vl-sample-btn"
                  onClick={() => onSubmitText(line)}
                >
                  {line}
                </button>
              ))}
            </div>
          </div>
        ) : (
          segments.map((seg, idx) => (
            <React.Fragment key={seg.id}>
              {idx > 0 && ' '}
              <HighlightedSegment text={seg.text} matches={seg.matches} />
            </React.Fragment>
          ))
        )}
      </div>

      <form className="vl-manual-bar" onSubmit={handleSubmit}>
        <input
          type="text"
          className="vl-input"
          placeholder="Type or paste spoken sermon text (e.g. 'turn to Romans 8:28-30')…"
          value={manualText}
          onChange={(e) => setManualText(e.target.value)}
        />
        <button type="submit" className="vl-btn" disabled={!manualText.trim()}>
          <Send size={14} />
          Detect
        </button>
      </form>

      <div className="vl-partial-bar">
        <span style={{ color: 'var(--text-faint)', fontSize: 11 }}>〜</span>
        <span className="vl-partial-text">
          {partialText
            ? partialText.length > 120
              ? `…${partialText.slice(-120)}`
              : partialText
            : ''}
        </span>
      </div>
    </section>
  );
};

const HighlightedSegment: React.FC<{ text: string; matches: VerseMatch[] }> = ({ text, matches }) => {
  if (!matches || matches.length === 0) {
    return <span className="vl-segment">{text}</span>;
  }

  const sorted = [...matches].sort((a, b) => a.startPos - b.startPos);
  const parts: React.ReactNode[] = [];
  let pos = 0;

  sorted.forEach((m, i) => {
    if (m.startPos < pos) return;
    if (pos < m.startPos) {
      parts.push(text.slice(pos, m.startPos));
    }
    parts.push(
      <mark key={`${m.startPos}-${i}`} className="vl-verse-hl" title={`Detected: ${m.reference}`}>
        {text.slice(m.startPos, m.endPos)}
      </mark>
    );
    pos = m.endPos;
  });

  if (pos < text.length) {
    parts.push(text.slice(pos));
  }

  return <span className="vl-segment">{parts}</span>;
};
