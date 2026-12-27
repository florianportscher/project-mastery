# AI cost: every call priced, recorded and limited

**Context.** AI is the main running cost, students pay nothing, and a public deployment must not be drainable by one person.

**Decision.**

- **Every call goes through the `usage` feature** (`meteredStream`), which checks the Daily limit, calls the model, prices the tokens and stores the call with its Student, task, model, tokens and cost. Only the server can write these rows.
- **The price table is ours** (`src/lib/ai/prices.ts`, USD per million input, cached and output tokens). A model without a price is an error. The Gateway's own cost number is not used, so there is one source.
- **Daily limit:** `AI_DAILY_LIMIT_USD` per Student, counted since 00:00 UTC and checked before each call. A call that has started finishes, so one call may overshoot. Unset means no limit.
- **A call that times out** reports no usage, so its cost is estimated at about four characters per token and marked as estimated. A call the provider refuses is not recorded.
- **The default model is `meta/muse-ember`** ($0.10 in, $0.50 out per million). It has one provider, with zero data retention and no training on prompts.

**Consequences.** The Gateway's free credit ($5 a month, 5 requests per minute, only some models) is shared by local development and previews. Buying credits ends the free credit for good. Prices are maintained by hand and can drift from the bill. Before real users, every task must run on a provider that neither keeps nor trains on their data ([ADR 0004](0004-eu-region.md)), and the Gateway key gets a budget, which stops spending even if our own limit has a bug.
