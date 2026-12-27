# Muse Ember

`meta/muse-ember` through AI Gateway, checked between 2026-11-12 and 2026-12-13. The prototype uses `meta/muse-ember-1.1` ($0.07 input, $0.002 cached, $0.35 output per million tokens); what is known about that version is in [agent-design.md](../agent-design.md#cheap-models-and-cost) and [rebuild.md](../../rebuild.md).

- **Provider:** only `meta`, with zero retention and no training on prompts. The free credit serves 1.0 and answered 403 for 1.1.
- **Reasoning** takes `minimal` to `max` and can't be switched off: `"none"` still spends a few tokens. About 70% of the output tokens of real tutoring calls were reasoning. Its text comes back encrypted; the count is in `usage.outputTokenDetails.reasoningTokens`.
- **Caching** is implicit and starts with the second call that has the same beginning.
- **Rate limit:** 5 requests a minute on the free credit. A tool call with its result is two requests.
- **Output schemas are strict:** every property must be in `required`. `.optional()` and `.default()` fail before the model runs, with "'required' is required to be supplied"; use `.nullable()`. The mock checks this (`src/lib/ai/strict-schema.ts`).
- **Tool choice** is only `"auto"`. `"none"` gets a 400, and with `activeTools: []` it still calls the tool, so no step can be forced to answer in text.
- **Text before a tool call:** after writing its text first, it often stopped without the call (5 of 12 replays), whatever the instructions said. With the text as a field of the call: none of 29.
- **Long outputs:** 14,300 tokens in 27 s at `high`. A check with 14 page images (44,600 input tokens) took 20 s.
- **Page reads:** formulas came back without broken LaTeX. Asked for boxes around figures, it found 31 of 32; add 3% of the page on each side in code, because the boxes cut labels.
- **A check that may return an empty list returns one.** Made to list claims with its own working before each verdict, it found real errors.
- **Not tested:** PDFs as input instead of page images.
