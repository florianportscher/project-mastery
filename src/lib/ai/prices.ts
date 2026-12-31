/** USD per million tokens. */
export type ModelPrice = {
  input: number;
  output: number;
  /** Input tokens read from the provider's prompt cache. */
  cachedInput: number;
};

/**
 * AI Gateway list prices of every model that writes, which is one: the
 * maintainer decided on 29 December 2026 to run everything on it. Every AI call is
 * priced from this table, also with mock models, so a model without a price
 * cannot be called; a unit test checks that the tasks in models.ts are
 * covered. Checked on 2026-12-27 on Vercel's model pages.
 */
export const MODEL_PRICES: Record<string, ModelPrice> = {
  "meta/muse-ember-1.1": { input: 0.07, output: 0.35, cachedInput: 0.002 },
};

/**
 * USD per hour of audio of the models that write down speech. Checked on
 * 2026-12-31 in the Gateway's list of models and with a real call.
 */
export const AUDIO_PRICES: Record<string, number> = {
  "microsoft/mai-transcribe-2.5": 0.1,
};
