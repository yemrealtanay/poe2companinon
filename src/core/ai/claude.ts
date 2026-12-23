import Anthropic from '@anthropic-ai/sdk';
import type { BetaMessage, MessageCreateParamsNonStreaming } from '@anthropic-ai/sdk/resources/beta/messages/messages';
import type { ItemReview, ItemReviewer, ReviewOptions, ReviewVerdict } from './advisor';
import { REVIEW_INSTRUCTIONS, REVIEW_SCHEMA, reviewMessage, type ReviewInput } from './context';

/** USD per million tokens (Claude API list prices, December 2026). */
export const MODEL_PRICES: Record<string, { input: number; output: number; cacheRead: number }> = {
  'claude-opus-5-5': { input: 4, output: 20, cacheRead: 0.2 },
  'claude-sonnet-5-5': { input: 2, output: 10, cacheRead: 0.1 },
  'claude-haiku-5-5': { input: 0.1, output: 0.5, cacheRead: 0.01 },
  // Possible server-side fallback targets.
  'claude-opus-5': { input: 5, output: 25, cacheRead: 0.5 },
  'claude-opus-4-8': { input: 5, output: 25, cacheRead: 0.5 },
  'claude-sonnet-5': { input: 2, output: 10, cacheRead: 0.2 },
};

export interface UsageLike {
  input_tokens: number;
  output_tokens: number;
  cache_creation_input_tokens?: number | null;
  cache_read_input_tokens?: number | null;
}

/** Estimated cost of one response. Cache writes bill at 1.25x input; cache reads at the model's read price. */
export function estimateCostUsd(model: string, usage: UsageLike, fallbackModel?: string): number {
  const p = MODEL_PRICES[model] ?? (fallbackModel ? MODEL_PRICES[fallbackModel] : undefined) ?? MODEL_PRICES['claude-opus-5-5']!;
  const input = usage.input_tokens + 1.25 * (usage.cache_creation_input_tokens ?? 0);
  return (input * p.input + (usage.cache_read_input_tokens ?? 0) * p.cacheRead + usage.output_tokens * p.output) / 1_000_000;
}

export class ReviewError extends Error {
  constructor(
    message: string,
    readonly code: 'refusal' | 'truncated' | 'bad-output' | 'api',
  ) {
    super(message);
    this.name = 'ReviewError';
  }
}

/** The one SDK method we use; replaced by a fake in tests. */
export interface BetaMessagesLike {
  create(params: MessageCreateParamsNonStreaming, options?: { signal?: AbortSignal }): Promise<BetaMessage>;
}

const VERDICTS: ReviewVerdict[] = ['use', 'keep', 'sell', 'craft', 'vendor'];

export class ClaudeReviewer implements ItemReviewer {
  constructor(private readonly messages: BetaMessagesLike) {}

  static fromApiKey(apiKey: string): ClaudeReviewer {
    const client = new Anthropic({ apiKey, maxRetries: 2, timeout: 120_000 });
    return new ClaudeReviewer(client.beta.messages as unknown as BetaMessagesLike);
  }

  async reviewItem(input: ReviewInput, options: ReviewOptions): Promise<ItemReview> {
    const params: MessageCreateParamsNonStreaming = {
      model: options.model,
      max_tokens: 8000,
      system: (options.language === 'en' ? REVIEW_INSTRUCTIONS.replace('Türkçe, kısa ve net yaz', 'Write every response field in concise English') : REVIEW_INSTRUCTIONS),
      messages: [{ role: 'user', content: reviewMessage(input) }],
      output_config: { effort: options.effort, format: { type: 'json_schema', schema: REVIEW_SCHEMA as unknown as Record<string, unknown> } },
      // If the requested model declines, the API retries on its default fallback model.
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
    };
    let msg: BetaMessage;
    try {
      msg = await this.messages.create(params, options.signal ? { signal: options.signal } : undefined);
    } catch (err) {
      throw new ReviewError(apiErrorMessage(err), 'api');
    }
    const usd = estimateCostUsd(msg.model, msg.usage, options.model);
    const usage = { inputTokens: msg.usage.input_tokens, outputTokens: msg.usage.output_tokens, usd };

    if (msg.stop_reason === 'refusal') throw Object.assign(new ReviewError('Model bu isteği yanıtlamadı.', 'refusal'), { usage });
    if (msg.stop_reason === 'max_tokens') throw Object.assign(new ReviewError('Yanıt yarıda kesildi.', 'truncated'), { usage });

    const text = msg.content
      .filter((b): b is Extract<typeof b, { type: 'text' }> => b.type === 'text')
      .map((b) => b.text)
      .join('');
    let data: Record<string, unknown>;
    try {
      data = JSON.parse(text) as Record<string, unknown>;
    } catch {
      throw Object.assign(new ReviewError('Yanıt beklenen biçimde değil.', 'bad-output'), { usage });
    }
    const str = (v: unknown) => (typeof v === 'string' ? v : '');
    const verdict = VERDICTS.includes(data['verdict'] as ReviewVerdict) ? (data['verdict'] as ReviewVerdict) : 'keep';
    const review: ItemReview = {
      verdict,
      headline: str(data['headline']),
      reasons: Array.isArray(data['reasons']) ? data['reasons'].filter((r): r is string => typeof r === 'string').slice(0, 6) : [],
      buildFit: str(data['buildFit']),
      priceNote: str(data['priceNote']),
      model: msg.model,
      usage,
    };
    const craft = str(data['craftHint']).trim();
    if (craft) review.craftHint = craft;
    return review;
  }
}

function apiErrorMessage(err: unknown): string {
  if (err instanceof Anthropic.AuthenticationError) return 'API anahtarı geçersiz.';
  if (err instanceof Anthropic.PermissionDeniedError) return 'Bu API anahtarının bu modele erişimi yok.';
  if (err instanceof Anthropic.RateLimitError) return 'API hız sınırına takıldı; biraz sonra tekrar dene.';
  if (err instanceof Anthropic.APIConnectionError) return 'Claude API’ye bağlanılamadı.';
  if (err instanceof Anthropic.APIError) {
    const m = err.message ?? '';
    if (/credit balance/i.test(m)) return 'API kredisi bitmiş görünüyor.';
    return `Claude API hatası (${err.status ?? '?'}).`;
  }
  return (err as Error)?.name === 'AbortError' ? 'İptal edildi.' : `Hata: ${(err as Error)?.message ?? String(err)}`;
}
