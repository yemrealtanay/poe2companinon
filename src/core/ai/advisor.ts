import type { Build } from '../buildplanner/types';
import type { GameState } from '../clientlog/state';
import type { ParsedItem } from '../item/types';
import type { CurrencyPrice } from '../market/poeninja';

/**
 * Module boundary for the AI layer (Faz 1+).
 *
 * Faz 0 ships only the contract and a no-op implementation. The real
 * implementation will live in `src/core/ai/claude.ts`, use `@anthropic-ai/sdk`
 * with the key from SettingsStore.getApiKey() (main process only), a small
 * model for frequent item checks and a large model for deep build analysis.
 * Nothing else in the app should import the SDK directly.
 */

export interface AdvisorContext {
  state: GameState;
  /** Target build at the character's current level, if known. */
  build?: Build;
  league: string;
  prices?: CurrencyPrice[];
}

export type ItemVerdict = 'keep' | 'sell' | 'craft' | 'vendor' | 'unknown';

export interface ItemAdvice {
  verdict: ItemVerdict;
  /** Short line for the overlay. */
  summary: string;
  /** Reasoning shown on demand. */
  explanation?: string;
  fitsBuild?: boolean;
  estimatedValue?: { amount: number; currency: string };
}

export interface BuildAdvice {
  summary: string;
  suggestions: string[];
}

export interface Advisor {
  readonly available: boolean;
  evaluateItem(item: ParsedItem, ctx: AdvisorContext): Promise<ItemAdvice>;
  adviseBuild(ctx: AdvisorContext): Promise<BuildAdvice>;
}

/** Used until Faz 1 (and whenever no API key is set). Makes no network calls. */
export class NullAdvisor implements Advisor {
  readonly available = false;

  async evaluateItem(): Promise<ItemAdvice> {
    return { verdict: 'unknown', summary: 'Yapay zeka henüz etkin değil (Faz 1).' };
  }

  async adviseBuild(): Promise<BuildAdvice> {
    return { summary: 'Yapay zeka henüz etkin değil (Faz 1).', suggestions: [] };
  }
}
