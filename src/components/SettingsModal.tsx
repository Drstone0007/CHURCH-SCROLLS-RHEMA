import React, { useState } from 'react';
import { X } from 'lucide-react';
import type { AppSettings } from '../core/settings';
import {
  LLM_PROVIDER_PRESETS,
  type LlmProviderId,
  type LlmStatus,
} from '../core/llmClient';

type TabKey = 'speech' | 'llm' | 'easyworship' | 'interface';

interface SettingsModalProps {
  settings: AppSettings;
  availableEditions: string[];
  llmStatus: LlmStatus | null;
  onSave: (next: AppSettings) => void;
  onClose: () => void;
  onReopenWelcome: () => void;
}

export const SettingsModal: React.FC<SettingsModalProps> = ({
  settings,
  availableEditions,
  llmStatus,
  onSave,
  onClose,
  onReopenWelcome,
}) => {
  const [tab, setTab] = useState<TabKey>('llm');
  const [draft, setDraft] = useState<AppSettings>({ ...settings });

  const update = <K extends keyof AppSettings>(key: K, value: AppSettings[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
  };

  const activePreset =
    LLM_PROVIDER_PRESETS.find((p) => p.id === draft.llmProvider) ?? LLM_PROVIDER_PRESETS[0];

  const handleSelectProvider = (providerId: LlmProviderId) => {
    const preset = LLM_PROVIDER_PRESETS.find((p) => p.id === providerId);
    setDraft((prev) => ({
      ...prev,
      llmProvider: providerId,
      llmModel: preset?.defaultModel ?? prev.llmModel,
    }));
  };

  const handleSave = (e: React.FormEvent) => {
    e.preventDefault();
    onSave({
      ...draft,
      llmModel: draft.llmModel.trim(),
      ewWindowTitle: draft.ewWindowTitle.trim() || 'EasyWorship',
      ewTranslation: draft.ewTranslation.trim() || 'KJV',
      previewTranslation: draft.previewTranslation.trim() || 'KJV',
      previewGradientStart: draft.previewGradientStart.trim() || '#1d4ed8',
      previewGradientEnd: draft.previewGradientEnd.trim() || '#0f172a',
    });
  };

  const isSelectedConfigured =
    llmStatus?.configuredProviders?.[draft.llmProvider] ?? false;

  return (
    <div className="vl-modal-backdrop" role="dialog" aria-modal="true" aria-label="Settings">
      <form className="vl-modal" onSubmit={handleSave}>
        <div className="vl-modal-header">
          <span>VerseListener – Settings</span>
          <button type="button" className="vl-tool-btn" onClick={onClose} aria-label="Close">
            <X size={16} />
          </button>
        </div>

        <div className="vl-modal-body">
          <div className="vl-tabs">
            <button
              type="button"
              className={`vl-tab ${tab === 'llm' ? 'active' : ''}`}
              onClick={() => setTab('llm')}
            >
              LLM Router
            </button>
            <button
              type="button"
              className={`vl-tab ${tab === 'speech' ? 'active' : ''}`}
              onClick={() => setTab('speech')}
            >
              Speech &amp; Context
            </button>
            <button
              type="button"
              className={`vl-tab ${tab === 'easyworship' ? 'active' : ''}`}
              onClick={() => setTab('easyworship')}
            >
              Presentation Cue
            </button>
            <button
              type="button"
              className={`vl-tab ${tab === 'interface' ? 'active' : ''}`}
              onClick={() => setTab('interface')}
            >
              Interface
            </button>
          </div>

          {tab === 'llm' && (
            <>
              <div className="vl-group">
                <div className="vl-group-title">Provider-Agnostic LLM Backend</div>
                <div className="vl-form-row">
                  <span />
                  <label className="vl-checkbox-label">
                    <input
                      type="checkbox"
                      checked={draft.llmEnabled}
                      onChange={(e) => update('llmEnabled', e.target.checked)}
                    />
                    Enable LLM-assisted passage lookup (falls back to offline KJV matcher)
                  </label>
                </div>

                <div className="vl-provider-grid">
                  {LLM_PROVIDER_PRESETS.map((preset) => {
                    const selected = draft.llmProvider === preset.id;
                    const configured = llmStatus?.configuredProviders?.[preset.id] ?? false;
                    return (
                      <button
                        key={preset.id}
                        type="button"
                        className={`vl-provider-card ${selected ? 'selected' : ''}`}
                        onClick={() => handleSelectProvider(preset.id)}
                      >
                        <div className="vl-provider-title-row">
                          <span>{preset.label}</span>
                          <span
                            className={configured ? 'vl-dot-ready' : 'vl-dot-off'}
                            title={configured ? 'Ready on server' : 'Not configured in .env'}
                          />
                        </div>
                        <span className="vl-provider-desc">{preset.description}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="vl-form-row">
                  <label htmlFor="llm-model">Model Identifier:</label>
                  <input
                    id="llm-model"
                    type="text"
                    className="vl-input"
                    list="llm-model-suggestions"
                    placeholder={activePreset.defaultModel || 'Enter model slug…'}
                    value={draft.llmModel}
                    onChange={(e) => update('llmModel', e.target.value)}
                  />
                  <datalist id="llm-model-suggestions">
                    {activePreset.suggestedModels.map((m) => (
                      <option key={m} value={m} />
                    ))}
                  </datalist>
                </div>

                <div className="vl-env-callout">
                  <strong>Server-side credentials:</strong> API keys are kept strictly in server
                  environment variables (never in browser UI or storage). For{' '}
                  <strong>{activePreset.label}</strong>, configure{' '}
                  <code>{activePreset.envHint}</code> in <code>.env</code>.{' '}
                  {isSelectedConfigured
                    ? 'This provider is ready on the server.'
                    : 'Local offline KJV matching stays active until configured.'}
                </div>

                <div className="vl-form-note">
                  Packaged with an OpenAI-compatible proxy route (<code>/api/llm/match</code>) and
                  an Electron desktop wrapper (<code>electron/main.cjs</code>) so the same backend
                  runs on web or future desktop installs with OpenRouter, AgentRouter, or local
                  Ollama.
                </div>
              </div>
            </>
          )}

          {tab === 'speech' && (
            <>
              <div className="vl-group">
                <div className="vl-group-title">Browser Speech Recognition</div>
                <div className="vl-form-row">
                  <label htmlFor="speech-lang">Recognition Language:</label>
                  <select
                    id="speech-lang"
                    className="vl-input"
                    value={draft.speechLanguage}
                    onChange={(e) => update('speechLanguage', e.target.value)}
                  >
                    <option value="en-US">English (US)</option>
                    <option value="en-GB">English (UK)</option>
                    <option value="en-AU">English (Australia)</option>
                    <option value="en-CA">English (Canada)</option>
                    <option value="en-NG">English (Nigeria)</option>
                    <option value="en-ZA">English (South Africa)</option>
                  </select>
                </div>
                <div className="vl-form-note">
                  Uses the browser Web Speech API and Web Audio API microphone monitor. You can also
                  type or paste sermon text directly into the transcript panel.
                </div>
              </div>

              <div className="vl-group">
                <div className="vl-group-title">Contextual Passage Guessing</div>
                <div className="vl-form-row">
                  <span />
                  <label className="vl-checkbox-label">
                    <input
                      type="checkbox"
                      checked={draft.contextDetectionEnabled}
                      onChange={(e) => update('contextDetectionEnabled', e.target.checked)}
                    />
                    Suggest likely passage from recent transcript context
                  </label>
                </div>
                <div className="vl-form-row">
                  <label htmlFor="context-window">Context Window (seconds):</label>
                  <input
                    id="context-window"
                    type="number"
                    min={5}
                    max={60}
                    className="vl-input"
                    value={draft.contextWindowSeconds}
                    onChange={(e) =>
                      update(
                        'contextWindowSeconds',
                        Math.max(5, Math.min(60, Number(e.target.value) || 8))
                      )
                    }
                  />
                </div>
                <div className="vl-form-note">
                  Uses TF-IDF keyword retrieval over the local KJV canon when no explicit verse
                  reference is spoken.
                </div>
              </div>
            </>
          )}

          {tab === 'easyworship' && (
            <div className="vl-group">
              <div className="vl-group-title">Cue Export &amp; Presenter</div>
              <div className="vl-form-row">
                <label htmlFor="ew-title">Target Software Label:</label>
                <input
                  id="ew-title"
                  type="text"
                  className="vl-input"
                  value={draft.ewWindowTitle}
                  onChange={(e) => update('ewWindowTitle', e.target.value)}
                />
              </div>
              <div className="vl-form-row">
                <label htmlFor="ew-trans">Preferred Translation:</label>
                <input
                  id="ew-trans"
                  type="text"
                  className="vl-input"
                  value={draft.ewTranslation}
                  onChange={(e) => update('ewTranslation', e.target.value)}
                />
              </div>
              <div className="vl-form-row">
                <span />
                <label className="vl-checkbox-label">
                  <input
                    type="checkbox"
                    checked={draft.ewCopyWithText}
                    onChange={(e) => update('ewCopyWithText', e.target.checked)}
                  />
                  Include verse text when copying cue to clipboard
                </label>
              </div>
              <div className="vl-form-note">
                Sending a verse copies the cue to your clipboard and opens the full-screen in-app
                Presenter view. When wrapped with Electron later, this same interface can connect
                directly to local desktop integrations.
              </div>
            </div>
          )}

          {tab === 'interface' && (
            <>
              <div className="vl-group">
                <div className="vl-group-title">Appearance</div>
                <div className="vl-form-row">
                  <label htmlFor="ui-theme">Theme:</label>
                  <select
                    id="ui-theme"
                    className="vl-input"
                    value={draft.theme}
                    onChange={(e) => update('theme', e.target.value === 'light' ? 'light' : 'dark')}
                  >
                    <option value="dark">dark</option>
                    <option value="light">light</option>
                  </select>
                </div>
                <div className="vl-form-row">
                  <label htmlFor="ui-font-size">Transcript Font Size:</label>
                  <input
                    id="ui-font-size"
                    type="number"
                    min={9}
                    max={24}
                    className="vl-input"
                    value={draft.fontSize}
                    onChange={(e) =>
                      update('fontSize', Math.max(9, Math.min(24, Number(e.target.value) || 13)))
                    }
                  />
                </div>
                <div className="vl-form-row">
                  <span>Onboarding:</span>
                  <button
                    type="button"
                    className="vl-btn"
                    style={{ justifySelf: 'start' }}
                    onClick={onReopenWelcome}
                  >
                    Reopen Welcome
                  </button>
                </div>
              </div>

              <div className="vl-group">
                <div className="vl-group-title">Verse Preview</div>
                <div className="vl-form-row">
                  <label htmlFor="preview-edition">Canon Edition:</label>
                  <select
                    id="preview-edition"
                    className="vl-input"
                    value={draft.previewTranslation}
                    onChange={(e) => update('previewTranslation', e.target.value)}
                  >
                    {availableEditions.map((ed) => (
                      <option key={ed} value={ed}>
                        {ed}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="vl-form-row">
                  <label htmlFor="preview-height">Preview Max Height (px):</label>
                  <input
                    id="preview-height"
                    type="number"
                    min={140}
                    max={500}
                    step={10}
                    className="vl-input"
                    value={draft.previewMaxHeight}
                    onChange={(e) =>
                      update(
                        'previewMaxHeight',
                        Math.max(140, Math.min(500, Number(e.target.value) || 220))
                      )
                    }
                  />
                </div>
                <div className="vl-form-row">
                  <label htmlFor="grad-start">Gradient Start:</label>
                  <input
                    id="grad-start"
                    type="text"
                    className="vl-input"
                    placeholder="#1d4ed8"
                    value={draft.previewGradientStart}
                    onChange={(e) => update('previewGradientStart', e.target.value)}
                  />
                </div>
                <div className="vl-form-row">
                  <label htmlFor="grad-end">Gradient End:</label>
                  <input
                    id="grad-end"
                    type="text"
                    className="vl-input"
                    placeholder="#0f172a"
                    value={draft.previewGradientEnd}
                    onChange={(e) => update('previewGradientEnd', e.target.value)}
                  />
                </div>
              </div>
            </>
          )}
        </div>

        <div className="vl-modal-footer">
          <button type="button" className="vl-btn" onClick={onClose}>
            Cancel
          </button>
          <button type="submit" className="vl-btn vl-btn-primary">
            Save
          </button>
        </div>
      </form>
    </div>
  );
};
