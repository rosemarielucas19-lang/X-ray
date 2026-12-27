import { z } from 'zod';
import { extractRequirements } from './qualifications';
import { AnalyzerResponseSchema, type AnalyzerKind, type Settings } from './schemas';
import type { QualificationResult } from './types';

export interface AnalysisInput {
  fullName: string;
  country?: string;
  jobTitle: string;
  jobDescription: string;
  profileUrl: string;
  /** Profile snippets and any free-text evidence, joined. */
  evidence: string;
}

export interface QualificationAnalyzer {
  readonly name: string;
  analyze(input: AnalysisInput): Promise<QualificationResult>;
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

/** Local, offline matcher. Works with no API keys and sends nothing over the network. */
export class RuleBasedAnalyzer implements QualificationAnalyzer {
  readonly name = 'rule';

  constructor(private readonly threshold = 0.5) {}

  async analyze(input: AnalysisInput): Promise<QualificationResult> {
    const requirements = extractRequirements(input.jobDescription);
    const labels = requirements.map((r) => r.label);
    if (requirements.length === 0) {
      return {
        relevant: false,
        score: 0,
        requirements: [],
        matched: [],
        missing: [],
        method: this.name,
      };
    }
    const matched = requirements.filter((r) => r.test(input.evidence)).map((r) => r.label);
    const score = matched.length / requirements.length;
    return {
      relevant: matched.length > 0 && score >= this.threshold,
      score,
      requirements: labels,
      matched,
      missing: labels.filter((label) => !matched.includes(label)),
      method: this.name,
    };
  }
}

const SYSTEM_PROMPT =
  'You compare a job description with public professional evidence about one person. ' +
  'Count a qualification as matched only when the evidence explicitly supports it. ' +
  'Reply ONLY with JSON: {"requirements": string[], "matched": string[], "missing": string[], "score": number}. ' +
  '"score" is a number from 0 to 1: the share of the job qualifications that are matched.';

export function buildPrompt(input: AnalysisInput): string {
  return [
    `Person: ${input.fullName}${input.country ? ` (country: ${input.country})` : ''}`,
    `Job: ${input.jobTitle}`,
    `Job description:\n${input.jobDescription}`,
    `Public profile: ${input.profileUrl}`,
    `Evidence:\n${input.evidence || '(none)'}`,
  ].join('\n\n');
}

/** Extracts the first JSON object from model output, which may include prose or code fences. */
export function parseModelJson(text: string): z.infer<typeof AnalyzerResponseSchema> {
  const start = text.indexOf('{');
  const end = text.lastIndexOf('}');
  if (start === -1 || end <= start) throw new Error('Model response contained no JSON object');
  return AnalyzerResponseSchema.parse(JSON.parse(text.slice(start, end + 1)));
}

function toResult(
  response: z.infer<typeof AnalyzerResponseSchema>,
  threshold: number,
  method: string,
): QualificationResult {
  return {
    relevant: response.matched.length > 0 && response.score >= threshold,
    score: response.score,
    requirements: response.requirements,
    matched: response.matched,
    missing: response.missing,
    method,
  };
}

async function postJson(
  fetchImpl: FetchLike,
  url: string,
  headers: Record<string, string>,
  body: unknown,
): Promise<unknown> {
  const response = await fetchImpl(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  if (!response.ok) {
    const detail = await response.text().catch(() => '');
    throw new Error(`${url} returned HTTP ${response.status}: ${detail.slice(0, 200)}`);
  }
  return response.json();
}

export interface AiAnalyzerOptions {
  threshold: number;
  fetchImpl?: FetchLike;
}

/** Local model through Ollama (default http://localhost:11434). */
export class OllamaAnalyzer implements QualificationAnalyzer {
  readonly name = 'ollama';
  private readonly fetchImpl: FetchLike;

  constructor(
    private readonly baseUrl: string,
    private readonly model: string,
    private readonly options: AiAnalyzerOptions,
  ) {
    this.fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
  }

  async analyze(input: AnalysisInput): Promise<QualificationResult> {
    const json = (await postJson(
      this.fetchImpl,
      `${this.baseUrl.replace(/\/$/, '')}/api/generate`,
      {},
      {
        model: this.model,
        prompt: `${SYSTEM_PROMPT}\n\n${buildPrompt(input)}`,
        stream: false,
        format: 'json',
      },
    )) as { response?: string };
    return toResult(parseModelJson(json.response ?? ''), this.options.threshold, this.name);
  }
}

/** Anthropic Messages API. The key is sent only when this analyzer is selected. */
export class ClaudeAnalyzer implements QualificationAnalyzer {
  readonly name = 'claude';
  private readonly fetchImpl: FetchLike;

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly options: AiAnalyzerOptions,
  ) {
    this.fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
  }

  async analyze(input: AnalysisInput): Promise<QualificationResult> {
    const json = (await postJson(
      this.fetchImpl,
      'https://api.anthropic.com/v1/messages',
      {
        'x-api-key': this.apiKey,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      {
        model: this.model,
        max_tokens: 800,
        system: SYSTEM_PROMPT,
        messages: [{ role: 'user', content: buildPrompt(input) }],
      },
    )) as { content?: { type: string; text?: string }[] };
    const text = (json.content ?? [])
      .filter((block) => block.type === 'text')
      .map((block) => block.text ?? '')
      .join('');
    return toResult(parseModelJson(text), this.options.threshold, this.name);
  }
}

/** OpenAI Chat Completions API. The key is sent only when this analyzer is selected. */
export class OpenAIAnalyzer implements QualificationAnalyzer {
  readonly name = 'openai';
  private readonly fetchImpl: FetchLike;

  constructor(
    private readonly apiKey: string,
    private readonly model: string,
    private readonly options: AiAnalyzerOptions,
  ) {
    this.fetchImpl = options.fetchImpl ?? ((url, init) => fetch(url, init));
  }

  async analyze(input: AnalysisInput): Promise<QualificationResult> {
    const json = (await postJson(
      this.fetchImpl,
      'https://api.openai.com/v1/chat/completions',
      { authorization: `Bearer ${this.apiKey}` },
      {
        model: this.model,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: SYSTEM_PROMPT },
          { role: 'user', content: buildPrompt(input) },
        ],
      },
    )) as { choices?: { message?: { content?: string } }[] };
    const text = json.choices?.[0]?.message?.content ?? '';
    return toResult(parseModelJson(text), this.options.threshold, this.name);
  }
}

/** Builds the analyzer chosen in settings. Missing keys fail loudly rather than silently. */
export function createAnalyzer(settings: Settings, fetchImpl?: FetchLike): QualificationAnalyzer {
  const kind: AnalyzerKind = settings.analyzerKind;
  const options = { threshold: settings.threshold, fetchImpl };
  switch (kind) {
    case 'rule':
      return new RuleBasedAnalyzer(settings.threshold);
    case 'ollama':
      return new OllamaAnalyzer(settings.ollamaUrl, settings.ollamaModel, options);
    case 'claude':
      if (!settings.claudeApiKey) throw new Error('Claude analyzer selected but no API key is set');
      return new ClaudeAnalyzer(settings.claudeApiKey, settings.claudeModel, options);
    case 'openai':
      if (!settings.openaiApiKey) throw new Error('OpenAI analyzer selected but no API key is set');
      return new OpenAIAnalyzer(settings.openaiApiKey, settings.openaiModel, options);
  }
}
