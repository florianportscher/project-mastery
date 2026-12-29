/** USD per million tokens. */
export type ModelPrice = {
  input: number;
  output: number;
  /** Input tokens read from the provider's prompt cache. */
  cachedInput: number;
};

/**
 * AI Gateway list prices of every model a task may call. Every AI call is
 * priced from this table, also with mock models, so a model without a price
 * cannot be called; a unit test checks that the tasks in models.ts are
 * covered. Checked on 2026-12-27 on Vercel's model pages.
 */
export const MODEL_PRICES: Record<string, ModelPrice> = {
  "meta/muse-ember": { input: 0.1, output: 0.5, cachedInput: 0.004 },
  "meta/muse-ember-1.1": { input: 0.07, output: 0.35, cachedInput: 0.002 },
  "openai/gpt-6.2-sol": { input: 2, output: 10, cachedInput: 0.1 },
};
