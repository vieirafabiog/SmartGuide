import type { AiProviderType } from '../../db/schema/index.js';

export interface LlmProviderConfig {
  providerType: AiProviderType;
  model: string;
  apiKey?: string | null;
  baseUrl?: string | null;
  customHeaders?: Record<string, string> | null;
  maxTokens?: number;
  temperature?: number;
}

export interface LlmMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface LlmCompletionInput {
  systemPrompt: string;
  messages: LlmMessage[];
  maxTokens?: number;
  temperature?: number;
}

export interface LlmCompletionResult {
  content: string;
  inputTokens: number;
  outputTokens: number;
  model: string;
}

export interface LlmTestResult {
  ok: boolean;
  latencyMs: number;
  model: string;
  message: string;
}

export type FetchLike = (input: string | URL, init?: RequestInit) => Promise<Response>;

const DEFAULT_TIMEOUT_MS = 45_000;

function sanitizeErrorMessage(status: number, rawBody: string): string {
  try {
    const parsed = JSON.parse(rawBody) as {
      error?: { message?: string } | string;
      message?: string;
    };
    const msg =
      typeof parsed.error === 'string'
        ? parsed.error
        : parsed.error?.message || parsed.message;
    if (msg && msg.length > 0) {
      return `HTTP ${status}: ${msg.slice(0, 220)}`;
    }
  } catch {
    // non-JSON body
  }
  return `HTTP ${status}`;
}

function validateBaseUrl(url: string): string {
  const trimmed = url.trim().replace(/\/+$/, '');
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error('Base URL inválida.');
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error('Base URL deve começar com http:// ou https://.');
  }
  return trimmed;
}

export async function generateLlmCompletion(
  config: LlmProviderConfig,
  input: LlmCompletionInput,
  fetchImpl: FetchLike = fetch,
): Promise<LlmCompletionResult> {
  const maxTokens = input.maxTokens ?? config.maxTokens ?? 1024;
  const temperature = input.temperature ?? config.temperature ?? 0.2;
  const extraHeaders: Record<string, string> = {};
  if (config.customHeaders && typeof config.customHeaders === 'object') {
    for (const [k, v] of Object.entries(config.customHeaders)) {
      if (k && typeof v === 'string') extraHeaders[k] = v;
    }
  }

  const signal = AbortSignal.timeout(DEFAULT_TIMEOUT_MS);

  if (config.providerType === 'anthropic') {
    if (!config.apiKey) throw new Error('API Key obrigatória para Anthropic.');
    const base = config.baseUrl ? validateBaseUrl(config.baseUrl) : 'https://api.anthropic.com';
    const url = base.endsWith('/v1/messages') ? base : `${base}/v1/messages`;

    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.apiKey,
        'anthropic-version': '2023-06-01',
        ...extraHeaders,
      },
      body: JSON.stringify({
        model: config.model,
        max_tokens: maxTokens,
        temperature,
        system: input.systemPrompt,
        messages: input.messages.map((m) => ({ role: m.role, content: m.content })),
      }),
      signal,
    });

    const text = await res.text();
    if (!res.ok) {
      throw new Error(sanitizeErrorMessage(res.status, text));
    }
    const data = JSON.parse(text) as {
      content?: Array<{ type?: string; text?: string }>;
      usage?: { input_tokens?: number; output_tokens?: number };
      model?: string;
    };
    const content = (data.content ?? [])
      .filter((c) => c.type === 'text' && typeof c.text === 'string')
      .map((c) => c.text)
      .join('\n')
      .trim();

    return {
      content: content || '',
      inputTokens: Number(data.usage?.input_tokens ?? 0),
      outputTokens: Number(data.usage?.output_tokens ?? 0),
      model: data.model || config.model,
    };
  }

  if (config.providerType === 'gemini') {
    if (!config.apiKey) throw new Error('API Key obrigatória para Google Gemini.');
    const base = config.baseUrl
      ? validateBaseUrl(config.baseUrl)
      : 'https://generativelanguage.googleapis.com/v1beta';
    const url = `${base}/models/${encodeURIComponent(config.model)}:generateContent?key=${encodeURIComponent(config.apiKey)}`;

    const res = await fetchImpl(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...extraHeaders,
      },
      body: JSON.stringify({
        systemInstruction: {
          parts: [{ text: input.systemPrompt }],
        },
        contents: input.messages.map((m) => ({
          role: m.role === 'assistant' ? 'model' : 'user',
          parts: [{ text: m.content }],
        })),
        generationConfig: {
          maxOutputTokens: maxTokens,
          temperature,
        },
      }),
      signal,
    });

    const text = await res.text();
    if (!res.ok) {
      throw new Error(sanitizeErrorMessage(res.status, text));
    }
    const data = JSON.parse(text) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
      usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
    };
    const parts = data.candidates?.[0]?.content?.parts ?? [];
    const content = parts
      .map((p) => p.text ?? '')
      .join('\n')
      .trim();

    return {
      content,
      inputTokens: Number(data.usageMetadata?.promptTokenCount ?? 0),
      outputTokens: Number(data.usageMetadata?.candidatesTokenCount ?? 0),
      model: config.model,
    };
  }

  // OpenAI & OpenAI-Compatible (Azure OpenAI, Ollama, vLLM, LM Studio, OpenRouter, Groq, LiteLLM)
  if (config.providerType === 'openai' && !config.apiKey) {
    throw new Error('API Key obrigatória para OpenAI.');
  }
  const base =
    config.providerType === 'openai'
      ? config.baseUrl
        ? validateBaseUrl(config.baseUrl)
        : 'https://api.openai.com/v1'
      : validateBaseUrl(config.baseUrl || '');

  const url = base.endsWith('/chat/completions') ? base : `${base}/chat/completions`;
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };
  if (config.apiKey && !headers.Authorization && !headers['api-key']) {
    headers.Authorization = `Bearer ${config.apiKey}`;
  }

  const res = await fetchImpl(url, {
    method: 'POST',
    headers,
    body: JSON.stringify({
      model: config.model,
      max_tokens: maxTokens,
      temperature,
      messages: [
        { role: 'system', content: input.systemPrompt },
        ...input.messages.map((m) => ({ role: m.role, content: m.content })),
      ],
    }),
    signal,
  });

  const text = await res.text();
  if (!res.ok) {
    throw new Error(sanitizeErrorMessage(res.status, text));
  }
  const data = JSON.parse(text) as {
    choices?: Array<{ message?: { content?: string } }>;
    usage?: { prompt_tokens?: number; completion_tokens?: number };
    model?: string;
  };
  const content = (data.choices?.[0]?.message?.content ?? '').trim();

  return {
    content,
    inputTokens: Number(data.usage?.prompt_tokens ?? 0),
    outputTokens: Number(data.usage?.completion_tokens ?? 0),
    model: data.model || config.model,
  };
}

export async function testLlmConnection(
  config: LlmProviderConfig,
  fetchImpl: FetchLike = fetch,
): Promise<LlmTestResult> {
  const started = Date.now();
  try {
    const result = await generateLlmCompletion(
      config,
      {
        systemPrompt: 'You are a connectivity healthcheck. Reply with exactly: OK',
        messages: [{ role: 'user', content: 'ping' }],
        maxTokens: 16,
        temperature: 0,
      },
      fetchImpl,
    );
    return {
      ok: true,
      latencyMs: Date.now() - started,
      model: result.model,
      message: result.content ? `Conexão estabelecida (${result.model})` : 'Conexão estabelecida',
    };
  } catch (err) {
    return {
      ok: false,
      latencyMs: Date.now() - started,
      model: config.model,
      message: err instanceof Error ? err.message : 'Falha ao conectar ao provedor de IA.',
    };
  }
}
