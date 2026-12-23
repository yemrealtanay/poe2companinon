import type { ReviewInput } from './context';

/**
 * Module boundary for the AI layer.
 *
 * The app never calls a model on its own: a review runs only when the user
 * presses "Companion yorumu al" on an item. Two ways to get one:
 *  - Claude Desktop (no API key): the bundled extension reads the same
 *    context through the local bridge (src/core/bridge, src/mcp).
 *  - In-overlay (user's own API key): ClaudeReviewer or OpenAIReviewer.
 * Nothing else in the app imports the SDK.
 */

export type ReviewVerdict = 'use' | 'keep' | 'sell' | 'craft' | 'vendor';

export interface ItemReview {
  verdict: ReviewVerdict;
  headline: string;
  reasons: string[];
  buildFit: string;
  priceNote: string;
  craftHint?: string;
  /** Model that produced the answer (may differ from the requested one after a server-side fallback). */
  model: string;
  usage: { inputTokens: number; outputTokens: number; usd: number };
}

export interface ReviewOptions {
  language?: 'en' | 'tr';
  model: string;
  effort: 'low' | 'medium' | 'high';
  signal?: AbortSignal;
}

export interface ItemReviewer {
  reviewItem(input: ReviewInput, options: ReviewOptions): Promise<ItemReview>;
}

/** Shown when no API key is set: points the user to Claude Desktop. */
export const NO_KEY_HINT =
  'Seçili sağlayıcı için API anahtarı yok. ChatGPT özetini kopyalayabilirsin. Claude Desktop kullanıyorsan Ayarlar → "Eklenti dosyasını hazırla" ile eklentiyi kur ve sohbette "son eşyamı yorumla" de.';
