import { execFileSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import {
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  writeFileSync,
} from "node:fs";
import { registerHooks } from "node:module";
import { homedir } from "node:os";
import path from "node:path";
import { parseArgs } from "node:util";
import {
  asSchema,
  jsonSchema,
  Output,
  streamText,
  type JSONSchema7,
  type ModelMessage,
} from "ai";
import { CALL_TIMEOUT_MS } from "@/lib/ai/call-timeout";
import { costUsd, tokenUsage } from "@/lib/ai/cost";
import { AgentError } from "./config";
import { quotedId, readerOf, usd } from "./trace";

/**
 * One real model call by itself, for an agent that changed a prompt: with the
 * settings of this checkout, on the input of a recorded call or of a file.
 *
 * Everything the maintainer pays for is kept outside the repo, because a
 * recorded input can hold real Materials. These files are also the ledger: a
 * branch may spend LIMIT_USD, and a call that was answered, on any branch, is
 * not paid for again. When it is unclear what a call cost, it counts with the
 * most it can have cost.
 */

const LIMIT_USD = 0.1;
/** What --limit can raise it to, so that a slip stays cheap too. */
const MOST_LIMIT_USD = 0.5;
const MOST_TIMES = 5;
/** Vercel's price for the tag that names the task of a call (ADR 0006). */
const FEE_USD = 0.000_075;
/** Fewer than any text we send has, so that the input is never underrated. */
const LEAST_CHARS_PER_TOKEN = 2;
/** Reading a long answer costs an agent more than Muse Ember took for it. */
const MOST_CHARS = 6_000;

type Json = Record<string, unknown>;

/** A paid call as it is stored. It is on its way until it has a result. */
type Try = {
  at: string;
  branch: string;
  task: string;
  source: string;
  /** Of everything that was sent. */
  key: string;
  modelId: string;
  effort: string;
  costUsd: number;
  summary?: string;
  answer?: string;
  failure?: string;
  sent: Json;
};

const isObject = (value: unknown): value is Json =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export async function tryCall(args: string[]): Promise<string> {
  const { values, positionals } = parseArgs({
    args,
    allowPositionals: true,
    options: {
      staging: { type: "boolean" },
      input: { type: "string" },
      effort: { type: "string" },
      times: { type: "string", default: "1" },
      limit: { type: "string", default: String(LIMIT_USD) },
      dry: { type: "boolean" },
    },
  });
  const times = Number(values.times);
  const limit = Number(values.limit);
  if (!Number.isInteger(times) || times < 1 || times > MOST_TIMES) {
    throw new AgentError(`--times takes 1 to ${MOST_TIMES}.`);
  }
  if (!(limit > 0 && limit <= MOST_LIMIT_USD)) {
    throw new AgentError(`--limit takes up to ${MOST_LIMIT_USD} (USD).`);
  }

  const call = await callFor(positionals[0], values);
  const { model, instructions, maxOutputTokens, tools } = call.settings;
  const effort = values.effort ?? call.settings.reasoning;
  const sent = {
    model,
    effort,
    maxOutputTokens,
    instructions,
    schema: call.schema,
    tools: await Promise.all(
      Object.entries(tools ?? {}).map(
        async ([name, { description, inputSchema }]) => ({
          name,
          description,
          input: await asSchema(inputSchema).jsonSchema,
        }),
      ),
    ),
    messages: call.messages,
  };
  const content = JSON.stringify(sent);
  const key = createHash("sha256").update(content).digest("hex");
  const inputTokens = Math.ceil(content.length / LEAST_CHARS_PER_TOKEN);
  const most =
    costUsd(model, {
      inputTokens,
      cachedInputTokens: 0,
      outputTokens: maxOutputTokens,
    }) + FEE_USD;
  const about = `${call.task} with the settings of this checkout, on ${call.source}`;
  if (values.dry) {
    return [
      `${about}\n${model} · effort ${effort} · up to ${inputTokens} tokens in · at most ${usd(most)}`,
      `## Instructions\n\n${instructions}`,
      ...(call.schema
        ? [`## Form of the answer\n\n${JSON.stringify(call.schema)}`]
        : []),
      `## What goes in\n\n${call.messages.map(messageText).join("\n\n")}`,
    ].join("\n\n");
  }

  const folder = triesFolder();
  mkdirSync(folder, { recursive: true });
  const earlier = readTries(folder);
  const same = earlier.filter((each) => each.key === key);
  const kept = same.filter(isAnswered).slice(0, times);
  const missing = times - kept.length;
  const running = same.find(isRunning);
  if (missing > 0 && running) {
    throw new AgentError(
      `Not sent: the same call is on its way since ${running.at}. Ask again when it has ended, at the latest after ${CALL_TIMEOUT_MS / 1000} seconds.`,
    );
  }
  const ownBranch = branch();
  const spent = earlier
    .filter((each) => each.branch === ownBranch)
    .reduce((total, each) => total + each.costUsd, 0);
  if (missing > 0 && spent + missing * most > limit) {
    throw new AgentError(
      `Not sent: this branch has spent ${usd(spent)}, and ${missing} more could cost up to ${usd(missing * most)}, over the limit of $${limit.toFixed(2)}. Say what is still open and ask the maintainer; with their yes, pass --limit <usd>.`,
    );
  }

  const pay = async (): Promise<Stored> => {
    const at = new Date().toISOString();
    const file = path.join(
      folder,
      `${at.replace(/[:.]/g, "-")}-${randomUUID().slice(0, 4)}.json`,
    );
    const save = (result: Partial<Try>) => {
      const stored: Try = {
        at,
        branch: ownBranch,
        task: call.task,
        source: call.source,
        key,
        modelId: model,
        effort,
        costUsd: most,
        ...result,
        sent,
      };
      writeFileSync(file, JSON.stringify(stored, null, 1));
      return { ...stored, file };
    };
    save({});
    return save(await send(call, effort));
  };
  const made = await Promise.all(Array.from({ length: missing }, pay));
  const shown = [
    ...kept.map((each) => ({ ...each, isKept: true })),
    ...made.map((each) => ({ ...each, isKept: false })),
  ];
  const paid = made.reduce((total, each) => total + each.costUsd, 0);
  return [
    about,
    ...shown.map((each) => resultText(each, MOST_CHARS / shown.length)),
    `This branch has spent ${usd(spent + paid)} of $${limit.toFixed(2)}.`,
  ].join("\n\n");
}

type Stored = Try & { file: string };

const isAnswered = ({ answer }: Try) => answer !== undefined;

const isRunning = ({ at, answer, failure }: Try) =>
  answer === undefined &&
  failure === undefined &&
  Date.now() - Date.parse(at) < CALL_TIMEOUT_MS;

const resultText = (
  { file, summary, failure, answer, isKept }: Stored & { isKept: boolean },
  most: number,
) =>
  [
    `--- ${isKept ? "asked before, nothing paid · " : ""}${summary ?? ""}`,
    file,
    ...(failure ? [`FAILED: ${failure}`] : []),
    ...(answer === undefined ? [] : [shortened(answer, most)]),
  ].join("\n");

const shortened = (text: string, most: number) =>
  text.length <= most
    ? text
    : `${text.slice(0, most)}\n… ${text.length - Math.floor(most)} more characters in the file`;

/** What to send: a recorded call again, or a task on the text of a file. */
async function callFor(
  what: string | undefined,
  { staging, input }: { staging?: boolean; input?: string },
) {
  const settingsOf = await taskSettings();
  if (what && Object.hasOwn(settingsOf, what)) {
    const task = what as keyof typeof settingsOf;
    if (!input || !existsSync(input)) {
      throw new AgentError(
        input
          ? `There is no file ${input}.`
          : `Give the text for ${task} with --input <file>, or the id of a recorded call.`,
      );
    }
    const settings = settingsOf[task]();
    const content = readFileSync(input, "utf8").trim();
    return {
      task: String(task),
      source: input,
      settings,
      schema: await answerSchema(settings),
      messages: [{ role: "user", content }] as ModelMessage[],
    };
  }
  if (input) {
    throw new AgentError(
      `--input goes with a task: ${Object.keys(settingsOf).join(", ")}.`,
    );
  }
  const read = readerOf(staging);
  const [row] = await read(
    `select u.task, c.request from public.ai_usage u join public.ai_call_contents c on c.call_id = u.id where u.id = ${quotedId(what)}`,
  );
  if (!row) throw new AgentError(`Nothing is recorded of a call ${what}.`);
  const task = String(row.task);
  if (!Object.hasOwn(settingsOf, task) || !isObject(row.request)) {
    throw new AgentError(`The app has no task "${task}" any more.`);
  }
  const settings = settingsOf[task as keyof typeof settingsOf]();
  const { messages, lacksReasoning } = recordedMessages(row.request);
  return {
    task,
    source: `the input of ${what}${staging ? " from staging" : ""}${lacksReasoning ? ", without the model's earlier reasoning, which the app does send" : ""}`,
    settings,
    schema: withOfferedIds(
      await answerSchema(settings),
      row.request.outputSchema,
    ),
    messages,
  };
}

/** The settings of every task, from the app's own table. */
async function taskSettings() {
  // The table is server code: this lets it load outside of Next.js, as Next.js
  // itself does for server code.
  registerHooks({
    resolve: (name, context, next) =>
      next(
        name,
        name === "server-only"
          ? { ...context, conditions: [...context.conditions, "react-server"] }
          : context,
      ),
  });
  process.env.AI_PROVIDER = "gateway";
  const { CALL_SETTINGS } =
    await import("@/features/developer/server/task-defaults");
  return CALL_SETTINGS;
}

type Settings = ReturnType<
  Awaited<ReturnType<typeof taskSettings>>[keyof Awaited<
    ReturnType<typeof taskSettings>
  >]
>;

async function answerSchema({ output }: Settings) {
  const format = await output?.responseFormat;
  return format?.type === "json" ? format.schema : undefined;
}

const ID = /^[A-Za-z]+\d+(\.\d+)*$/;

/**
 * `schema` with the ids that the recorded call could choose from, such as S12
 * or t3. The app adds them for each call, so the task's settings lack them.
 */
function withOfferedIds<Schema>(schema: Schema, recorded: unknown): Schema {
  if (!isObject(schema) || !isObject(recorded)) return schema;
  const own = Object.fromEntries(
    Object.entries(schema).map(([key, value]) => [
      key,
      withOfferedIds(value, recorded[key]),
    ]),
  );
  const offered = Array.isArray(recorded.enum) ? recorded.enum.map(String) : [];
  const areIds =
    offered.some((value) => ID.test(value)) &&
    offered.every((value) => ID.test(value) || value === "none");
  return (areIds ? { ...own, enum: offered } : own) as Schema;
}

/**
 * The recorded messages, as far as they can be sent again. Reasoning is
 * recorded without the provider's copy that it would need, and the options
 * name answers by ids that the provider has forgotten.
 */
function recordedMessages(request: Json) {
  const messages = [
    ...(typeof request.prompt === "string"
      ? [{ role: "user", content: request.prompt }]
      : ((request.prompt as Json[] | undefined) ?? [])),
    ...((request.messages as Json[] | undefined) ?? []),
  ];
  const parts = messages.flatMap(({ content }) =>
    Array.isArray(content) ? (content as Json[]) : [],
  );
  if (parts.some(({ type }) => type === "file" || type === "image")) {
    throw new AgentError(
      "The record keeps no pictures, so this call can't be sent again. Upload one page in the app with `up --live` instead.",
    );
  }
  return {
    lacksReasoning: parts.some(({ type }) => type === "reasoning"),
    messages: messages.map(({ role, content }) => ({
      role,
      content: Array.isArray(content)
        ? (content as Json[])
            .filter(({ type }) => type !== "reasoning")
            .map((part) => ({ ...part, providerOptions: undefined }))
        : content,
    })) as ModelMessage[],
  };
}

const messageText = ({ role, content }: ModelMessage) =>
  `[${role}]\n${typeof content === "string" ? content : JSON.stringify(content, null, 1)}`;

/**
 * Makes the call and reads it to its end. It never throws. A failure leaves
 * the cost at the most it can be, unless the provider refused the call before
 * it began: most of what a call costs is reasoning that we never see.
 */
async function send(
  { settings, schema, messages }: Awaited<ReturnType<typeof callFor>>,
  effort: string,
): Promise<Partial<Try>> {
  const startedAt = Date.now();
  let hasBegun = false;
  let streamError: unknown;
  try {
    const stream = streamText({
      ...settings,
      ...(schema && {
        output: Output.object({ schema: jsonSchema(schema as JSONSchema7) }),
      }),
      reasoning: effort as Settings["reasoning"],
      messages,
      // A second attempt would be paid without being counted.
      maxRetries: 0,
      timeout: { totalMs: CALL_TIMEOUT_MS },
      onChunk: ({ chunk }) => {
        // These two also come of a call that never reached the model.
        hasBegun ||= chunk.type !== "start" && chunk.type !== "error";
      },
      onError: ({ error }) => {
        streamError ??= error;
      },
    });
    const step = (await stream.steps).at(-1);
    if (streamError || !step) {
      throw streamError ?? new Error("No answer came.");
    }
    // A connection that closes early is no error to the AI SDK.
    const { inputTokens, outputTokens } = step.usage;
    if (inputTokens === undefined || outputTokens === undefined) {
      throw new Error("The answer ended early, without its usage.");
    }
    const usage = tokenUsage(step.usage);
    const cost = costUsd(settings.model, usage) + FEE_USD;
    return {
      costUsd: cost,
      summary: `${((Date.now() - startedAt) / 1000).toFixed(1)} s · ${usage.inputTokens} tokens in, ${usage.outputTokens} out, ${usage.reasoningTokens} of them reasoning · ${usd(cost)} · ended with ${step.finishReason}`,
      answer: [
        step.text,
        ...step.toolCalls.map(
          ({ toolName, input }) => `→ ${toolName} ${JSON.stringify(input)}`,
        ),
      ]
        .filter(Boolean)
        .join("\n"),
    };
  } catch (caught) {
    const error = streamError ?? caught;
    const { name, statusCode, responseBody } = isObject(error) ? error : {};
    const isRefused =
      !hasBegun &&
      // The AI SDK takes the status off the error for a wrong key.
      (name === "GatewayAuthenticationError" ||
        (typeof statusCode === "number" &&
          statusCode >= 400 &&
          statusCode < 500));
    return {
      ...(isRefused && { costUsd: 0 }),
      failure: [String(error), responseBody]
        .filter(Boolean)
        .join("\n")
        .slice(0, 1_500),
    };
  }
}

const branch = () =>
  execFileSync("git", ["rev-parse", "--abbrev-ref", "HEAD"], {
    encoding: "utf8",
  }).trim();

const triesFolder = () =>
  process.env.AGENT_TRIES_DIR ?? path.join(homedir(), "project-mastery-tries");

const readTries = (folder: string): Stored[] =>
  readdirSync(folder)
    .filter((name) => name.endsWith(".json"))
    .toSorted()
    .map((name) => {
      const file = path.join(folder, name);
      return { ...(JSON.parse(readFileSync(file, "utf8")) as Try), file };
    });
