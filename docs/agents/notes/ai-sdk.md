# AI SDK 7

The installed `ai` package is version 7; most training data is version 5 or 6. Read `node_modules/ai/docs/08-migration-guides/23-migration-guide-7-0.mdx` before writing AI SDK code from memory.

- **Renames:** `system` is `instructions`, `onFinish` is `onEnd`, `experimental_onToolCallFinish` is `onToolExecutionEnd`.
- **Stopping a stream:** pass `abortSignal: request.signal` to `streamText`, and `consumeSseStream: consumeStream` to `createUIMessageStreamResponse`, so `onEnd` still runs when the client disconnects; it then reports `isAborted`. A stopped or failed call reports no usage. Worked example: `git show before-rebuild-2026-12-27:src/features/brief/server/handler.ts`.
- **Route handlers** answer `401` for a signed-out user; `requireUser` redirects, which suits pages only.
- **Errors:** a call that used up its retries throws `RetryError` with the provider's `APICallError` as `lastError`; `statusCode` and `responseBody` are on that one. The Gateway's own rate limit is a `GatewayRateLimitError` instead (`src/lib/ai/rate-limit.ts`).
- **Retries inside a workflow step:** pass `maxRetries: 0` and throw `RetryableError` or `FatalError`, or the SDK's retries multiply with the step's.
- **`timeout: { totalMs }`** aborts with a `DOMException` named `TimeoutError`; `usage` rejects with it and the SDK does not retry.
- **Several steps:** `streamText` runs one step unless `stopWhen` is set. `onEnd`'s `usage` covers only the last step: record `totalUsage`.
- **A malformed tool input** reaches the UI stream's `onError` twice, as an error and as a string.
- **Offered ids:** `z.enum(ids)` in an output schema makes one unknown id fail the whole answer. `z.string().meta({ enum: ids })` shows the model the same list, and code drops unknown ids.
- **Reasoning can leave a structured output empty** (seen on MiMo): the text is `""` and no usage is reported. Muse Ember reasons in every call, so an empty answer is asked for again instead.
- **`convertToModelMessages`** is async and drops `data-*` parts unless `convertDataPart` returns something for them. File parts in UI messages are URLs only; a hosted URL the model doesn't support is downloaded before the call.
- **Slow answers:** a non-streaming `generateText` sends no headers until the whole answer is ready, and Node gives up after 5 minutes. Stream long answers.
