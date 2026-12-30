# Muse Ember

The app uses `meta/muse-ember-1.1` through AI Gateway ($0.07 input, $0.002 cached, $0.35 output per million tokens). What follows was measured with 1.0 between 2026-11-12 and 2026-12-13 unless it names 1.1; more on 1.1 is in [agent-design.md](../agent-design.md#cheap-models-and-cost).

- **Provider:** only `meta`, with zero retention, which every call asks for (`zeroDataRetention`), and no training on prompts. The free credit serves 1.0 and answered 403 for 1.1.
- **Reasoning** takes `minimal` to `max` and can't be switched off: `"none"` still spends a few tokens. About 70% of the output tokens of real tutoring calls were reasoning. Its text comes back encrypted; the count is in `usage.outputTokenDetails.reasoningTokens`.
- **Caching** is implicit and starts with the second call that has the same beginning.
- **Rate limit:** none met on bought credits (the free credit had 5 requests a minute). A tool call with its result is two requests.
- **Output schemas are strict:** every property must be in `required`. `.optional()` and `.default()` fail before the model runs, with "'required' is required to be supplied"; use `.nullable()`. The mock checks this (`src/lib/ai/strict-schema.ts`).
- **Tool choice** is only `"auto"`. `"none"` gets a 400, and with `activeTools: []` it still calls the tool, so no step can be forced to answer in text.
- **Text before a tool call:** after writing its text first, it often stopped without the call (5 of 12 replays), whatever the instructions said. With the text as a field of the call: none of 29.
- **Long outputs:** 14,300 tokens in 27 s at `high`. A check with 14 page images (44,600 input tokens) took 20 s.
- **Reasoning counts against `maxOutputTokens`,** and grows with the input. Putting 312 topics in order at `high` took 17,200 reasoning tokens once and over 23,400 another time, which left no room for the answer under a cap of 24,000. How much it merges varies from run to run, so each part is told the most topics it may make (one run with it: 80 of 80 allowed, 75 after the join): `high` left 72 topics once and 190 another time, `medium` 214 (one run, 11,600 reasoning tokens; all 1.1).
- **Page reads:** formulas came back without broken LaTeX. Asked for boxes around figures, it found 31 of 32; add 3% of the page on each side in code, because the boxes cut labels.
- **A check that may return an empty list returns one.** Made to list claims with its own working before each verdict, it found real errors.
- **Not tested:** PDFs as input instead of page images.
- **"Leave nothing out" makes it explain.** Asked for an ability that names every method, it wrote 1,300 characters on average, with formulas and worked numbers. What such a field must not hold has to be said, with a length (1.1, one run of nine calls).
