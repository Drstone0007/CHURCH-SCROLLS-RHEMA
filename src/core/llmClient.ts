// Provider-agnostic LLM client talking exclusively to the local server-side proxy (/api/llm/*).
// No API keys are ever stored in or sent from the browser.

export type LlmProviderId = 'openrouter' | 'agentrouter' | 'ollama' | 'openai' | 'custom';

export interface LlmProviderPreset {
  id: LlmProviderId;
  label: string;
  description: string;
  freeFriendly: boolean;
  defaultModel: string;
  suggestedModels: string[];
  envHint: string;
}

export const LLM_PROVIDER_PRESETS: LlmProviderPreset[] = [
  {
    id: 'openrouter',
    label: 'OpenRouter',
    description: 'Open model router with free-tier community models (Llama, Gemma, DeepSeek).',
    freeFriendly: true,
    defaultModel: 'meta-llama/llama-3.3-70b-instruct:free',
    suggestedModels: [
      'meta-llama/llama-3.3-70b-instruct:free',
      'google/gemma-2-9b-it:free',
      'mistralai/mistral-7b-instruct:free',
      'qwen/qwen-2.5-7b-instruct:free',
    ],
    envHint: 'OPENROUTER_API_KEY or LLM_API_KEY',
  },
  {
    id: 'agentrouter',
    label: 'AgentRouter',
    description: 'OpenAI-compatible routing gateway for multi-provider switching.',
    freeFriendly: true,
    defaultModel: 'gpt-4o-mini',
    suggestedModels: ['gpt-4o-mini', 'claude-3-5-haiku-latest', 'gemini-2.0-flash'],
    envHint: 'AGENTROUTER_API_KEY or LLM_API_KEY',
  },
  {
    id: 'ollama',
    label: 'Ollama (Local)',
    description: 'Fully offline local desktop runtime for privacy-first church booths.',
    freeFriendly: true,
    defaultModel: 'llama3.2:3b',
    suggestedModels: ['llama3.2:3b', 'llama3.1:8b', 'mistral:7b', 'qwen2.5:3b'],
    envHint: 'No API key required (uses local Ollama daemon)',
  },
  {
    id: 'openai',
    label: 'OpenAI',
    description: 'Direct OpenAI-compatible chat completions endpoint.',
    freeFriendly: false,
    defaultModel: 'gpt-4o-mini',
    suggestedModels: ['gpt-4o-mini', 'gpt-4.1-mini'],
    envHint: 'OPENAI_API_KEY or LLM_API_KEY',
  },
  {
    id: 'custom',
    label: 'Custom OpenAI-Compatible',
    description: 'Any self-hosted or third-party router configured via LLM_BASE_URL.',
    freeFriendly: true,
    defaultModel: '',
    suggestedModels: [],
    envHint: 'LLM_BASE_URL + LLM_API_KEY',
  },
];

export interface LlmStatus {
  provider: LlmProviderId;
  model: string;
  available: boolean;
  configuredProviders: Record<LlmProviderId, boolean>;
  note: string;
}

export interface LlmPassageMatch {
  reference: string;
  confidence: number;
  reason: string;
  provider: LlmProviderId;
  model: string;
}

export async function fetchLlmStatus(): Promise<LlmStatus | null> {
  try {
    const res = await fetch('/api/llm/status');
    if (!res.ok) return null;
    return (await res.json()) as LlmStatus;
  } catch {
    return null;
  }
}

export async function requestLlmPassageMatch(params: {
  transcript: string;
  provider: LlmProviderId;
  model: string;
}): Promise<{ ok: true; match: LlmPassageMatch } | { ok: false; error: string }> {
  try {
    const res = await fetch('/api/llm/match', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        transcript: params.transcript,
        provider: params.provider,
        model: params.model,
      }),
    });
    const data = (await res.json()) as
      | { ok: true; match: LlmPassageMatch }
      | { ok: false; error: string };
    if (!res.ok || !data.ok) {
      return {
        ok: false,
        error: 'error' in data && data.error ? data.error : `Request failed (${res.status})`,
      };
    }
    return data;
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Unable to reach LLM proxy',
    };
  }
}
