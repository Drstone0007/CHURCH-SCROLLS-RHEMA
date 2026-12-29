// Port of core/settings.py — persistent application settings backed by localStorage.

import type { LlmProviderId } from './llmClient';

export interface AppSettings {
  // Audio
  speechLanguage: string;

  // EasyWorship cue preferences
  ewWindowTitle: string;
  ewTranslation: string;
  ewCopyWithText: boolean;

  // Provider-agnostic LLM (credentials live strictly server-side in .env)
  llmEnabled: boolean;
  llmProvider: LlmProviderId;
  llmModel: string;

  // UI
  theme: 'dark' | 'light';
  fontSize: number;
  previewTranslation: string;
  previewMaxHeight: number;
  previewGradientStart: string;
  previewGradientEnd: string;
  contextDetectionEnabled: boolean;
  contextWindowSeconds: number;
  developerMode: boolean;
  welcomeCompleted: boolean;
}

export const DEFAULT_SETTINGS: AppSettings = {
  speechLanguage: 'en-US',
  ewWindowTitle: 'EasyWorship',
  ewTranslation: 'KJV',
  ewCopyWithText: false,
  llmEnabled: true,
  llmProvider: 'openrouter',
  llmModel: 'meta-llama/llama-3.3-70b-instruct:free',
  theme: 'dark',
  fontSize: 13,
  previewTranslation: 'KJV',
  previewMaxHeight: 220,
  previewGradientStart: '#1d4ed8',
  previewGradientEnd: '#0f172a',
  contextDetectionEnabled: true,
  contextWindowSeconds: 8,
  developerMode: false,
  welcomeCompleted: false,
};

const STORAGE_KEY = 'verselistener.settings.v1';

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const allowedProviders = new Set(['openrouter', 'agentrouter', 'ollama', 'openai', 'custom']);
    const llmProvider =
      parsed.llmProvider && allowedProviders.has(parsed.llmProvider)
        ? parsed.llmProvider
        : DEFAULT_SETTINGS.llmProvider;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      llmProvider,
      theme: parsed.theme === 'light' ? 'light' : 'dark',
      fontSize: clampInt(parsed.fontSize, 9, 24, DEFAULT_SETTINGS.fontSize),
      previewMaxHeight: clampInt(parsed.previewMaxHeight, 140, 500, DEFAULT_SETTINGS.previewMaxHeight),
      contextWindowSeconds: clampInt(parsed.contextWindowSeconds, 5, 60, DEFAULT_SETTINGS.contextWindowSeconds),
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: AppSettings): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage quota errors
  }
}

function clampInt(val: unknown, min: number, max: number, fallback: number): number {
  const num = typeof val === 'number' ? Math.round(val) : Number(val);
  if (!Number.isFinite(num)) return fallback;
  return Math.max(min, Math.min(max, num));
}
