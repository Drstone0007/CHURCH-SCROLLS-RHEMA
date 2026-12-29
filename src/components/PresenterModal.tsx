import React from 'react';
import { Check, Copy, X } from 'lucide-react';
import type { BiblePreview } from '../core/biblePreview';

interface PresenterModalProps {
  preview: BiblePreview;
  copied: boolean;
  onCopy: () => void;
  onClose: () => void;
}

export const PresenterModal: React.FC<PresenterModalProps> = ({
  preview,
  copied,
  onCopy,
  onClose,
}) => {
  return (
    <div
      className="vl-presenter-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Presenting ${preview.reference}`}
    >
      <div className="vl-presenter-controls">
        <button type="button" className="vl-btn" onClick={onCopy}>
          {copied ? <Check size={15} /> : <Copy size={15} />}
          {copied ? 'Copied' : 'Copy Cue'}
        </button>
        <button type="button" className="vl-btn" onClick={onClose}>
          <X size={15} />
          Close (Esc)
        </button>
      </div>

      <div className="vl-presenter-ref">{preview.reference}</div>
      <div className="vl-presenter-body">{preview.body}</div>
      <div className="vl-presenter-edition">{preview.edition}</div>
    </div>
  );
};
