# AI cost: every call priced, recorded and limited

**Context.** AI is the main running cost, students pay nothing, and a public deployment must not be drainable by one person.

**Decision.**

- **Every call goes through the `usage` feature** (`meteredStream`), which checks the limits, stores the call with an estimate of its cost, calls the model, and replaces the estimate with the priced tokens. That first estimate holds only the input, since the length of the answer is unknown: a call whose process dies counts without its output. Calls that run at the same time see each other's. Only the server can write these rows.
- **The price table is ours** (`src/lib/ai/prices.ts`, USD per million input, cached and output tokens). A model without a price is an error. The Gateway's own number is stored beside ours (`gateway_cost_usd`), so a wrong or outdated price shows; the limits use ours.
- **Daily limit:** `AI_DAILY_LIMIT_USD` per Student, counted since 00:00 UTC and checked before each call. A call that has started finishes, so one call may overshoot. Unset means no limit.
- **Course limit:** `AI_COURSE_LIMIT_USD` for all calls of one Course, ever; $5 unless set.
- **A call that times out or breaks off** reports no usage, so its cost is estimated at about four characters per token, of what was sent and what had arrived, and marked as estimated. A call the provider refuses is recorded with its error and costs nothing.
- **The only model is `meta/muse-ember-1.1`** ($0.07 in, $0.002 cached, $0.35 out per million). It has one provider, with zero data retention and no training on prompts.

**Consequences.** The Gateway's free credit ($5 a month, 5 requests per minute, only some models, not Muse Ember 1.1) is shared by local development and previews. Buying credits ends the free credit for good. Prices are maintained by hand and can drift from the bill. Before real users, every task must run on a provider that neither keeps nor trains on their data ([ADR 0004](0004-eu-region.md)), and the Gateway key gets a budget, which stops spending even if our own limit has a bug.
