import Link from "next/link";
import type { ReactNode } from "react";
import { Covered } from "@/components/covered";
import { LocalTime } from "@/components/local-time";
import { Markdown } from "@/components/markdown";
import { PageFrame } from "@/components/page-frame";
import { UncoverSwitch } from "@/components/uncover-switch";
import { BackLink } from "@/features/developer/components/back-link";
import {
  CallFacts,
  callLine,
} from "@/features/developer/components/call-facts";
import { Part } from "@/features/developer/components/content-part";
import { Exact, Folded } from "@/features/developer/components/folded";
import { Section } from "@/features/developer/components/section";
import { StepFacts } from "@/features/developer/components/step-facts";
import { Value } from "@/features/developer/components/value";
import { turnsOf, type Turn } from "@/features/developer/domain/conversation";
import { title } from "@/features/developer/domain/event-text";
import { readable } from "@/features/developer/domain/prompt-text";
import { splitAnswer } from "@/features/developer/domain/split-answer";
import type { Conversation } from "@/features/developer/types";
import { OPEN_LABELS } from "@/features/ingestion";
import {
  answerParts,
  requestSettings,
  type ContentPart,
  type SentMessage,
} from "@/lib/ai/recorded-call";
import { sentHeadings } from "@/lib/ai/prompt-headings";
import {
  callAnchor,
  callRecordPath,
  DEVELOPER_PATH,
  runPath,
} from "@/lib/developer-paths";

type Names = Record<string, string>;

/** Calls that go on from each other, as one chat in which all stands once. */
export function ConversationView({
  conversation,
}: {
  conversation: Conversation;
}) {
  const { text, names } = conversation;
  const turns = turnsOf(conversation);
  const calls = turns.map(({ call }) => call);
  const first = turns[0]!;
  const { task, runId, startedAt } = first.call;
  return (
    <PageFrame
      variant="wide"
      eyebrow={
        runId ? (
          <BackLink href={runPath(runId)} label="Run" />
        ) : (
          <BackLink href={DEVELOPER_PATH} label="Developer view" />
        )
      }
      title={text?.title ?? `AI call: ${task}`}
      actions={<UncoverSwitch />}
      description={
        <>
          {calls.length > 1
            ? `A conversation of ${calls.length} AI calls`
            : "One AI call"}{" "}
          · {task} · <LocalTime at={startedAt} />
        </>
      }
    >
      {text && (
        <Section title="What this call is for" description={text.does}>
          <div className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <StepFacts {...text} />
            <p className="text-xs text-muted-foreground">
              This is how the app works now. An older call may have worked
              differently: its own instructions stand below.
            </p>
          </div>
        </Section>
      )}
      <CallFacts calls={calls} />
      <Section
        title="What was said"
        description={
          calls.length > 1
            ? "Everything stands here once. A call was sent what the call before it was sent, then the answer of that one, then what is new. Where it was otherwise, its line says so."
            : undefined
        }
      >
        <ol
          aria-label="Conversation"
          className="flex flex-col divide-y rounded-xl border bg-card"
        >
          {first.contents && (
            <li className="flex min-w-0 flex-col gap-2 p-4">
              <Instructions turn={first} title="Instructions" />
              <Folded title={startTitle(first.added)}>
                {/* Course content that nothing has labelled yet. */}
                <Covered what="The course content it was sent">
                  <Messages messages={first.added} names={names} />
                </Covered>
              </Folded>
            </li>
          )}
          {turns.map((turn, index) => (
            <li
              key={turn.call.id}
              id={callAnchor(turn.call.id)}
              aria-label={`Call ${index + 1}`}
              className="flex min-w-0 scroll-mt-4 flex-col gap-3 p-4 target:bg-muted/50"
            >
              <CallTurn
                turn={turn}
                number={index + 1}
                turns={turns}
                names={names}
              />
            </li>
          ))}
        </ol>
      </Section>
    </PageFrame>
  );
}

const textOf = (messages: readonly SentMessage[]) =>
  messages
    .flatMap(({ parts }) => parts)
    .flatMap((part) => (part.kind === "text" ? part.text : []))
    .join("\n\n");

const startTitle = (messages: readonly SentMessage[]) => {
  const headings = sentHeadings(textOf(messages)).join(" · ");
  return `What it was sent${headings && `: ${headings}`}`;
};

const settingsOf = ({ contents }: Turn) =>
  contents
    ? requestSettings(contents.request)
    : { instructions: null, structured: false };

function Instructions({ turn, title: name }: { turn: Turn; title: string }) {
  const { instructions } = settingsOf(turn);
  return (
    instructions && (
      <Folded title={name}>
        <Markdown className="text-sm">{readable(instructions)}</Markdown>
      </Folded>
    )
  );
}

function Messages({
  messages,
  names,
}: {
  messages: SentMessage[];
  names: Names;
}) {
  return (
    <ol aria-label="Messages" className="flex min-w-0 flex-col gap-4">
      {messages.map((message, index) => (
        <li key={index} className="flex min-w-0 flex-col gap-3">
          <span className="text-xs text-muted-foreground">{message.role}</span>
          {message.parts.map((part, at) => (
            <Part key={at} part={part} names={names} />
          ))}
        </li>
      ))}
    </ol>
  );
}

/** What one call adds: what it was told, what it answered, what it cost. */
function CallTurn({
  turn,
  number,
  turns,
  names,
}: {
  turn: Turn;
  number: number;
  turns: Turn[];
  names: Names;
}) {
  const { call, contents, added } = turn;
  const from = turns.findIndex((each) => each.call.id === turn.after);
  const before = turns[from];
  const isChanged =
    before?.contents &&
    contents &&
    settingsOf(before).instructions !== settingsOf(turn).instructions;
  const version = (of: (each: Turn) => string | null, name: string) =>
    before && of(before) !== of(turn) ? ` · ${name} ${of(turn)}` : "";
  return (
    <>
      <p className="text-sm font-medium">
        Call {number}
        <span className="font-normal text-muted-foreground">
          {before && placeText(turn, number, from + 1, before)}
        </span>
      </p>
      {isChanged && (
        <Instructions turn={turn} title="Its instructions are different now" />
      )}
      {before && added.length > 0 && (
        <div className="flex min-w-0 flex-col gap-1 border-l-4 border-sky-500 pl-3 text-sm">
          <p className="text-xs font-medium">Then it was told</p>
          <Covered what="What was added">
            <Messages messages={added} names={names} />
          </Covered>
        </div>
      )}
      {call.failure && (
        <p role="alert" className="text-sm break-words text-destructive">
          {call.failure}
        </p>
      )}
      {contents ? (
        <Answer turn={turn} names={names} />
      ) : (
        <p className="text-sm text-muted-foreground">
          What went in and came out is gone: its material or course was deleted,
          or it could not be stored.
        </p>
      )}
      <p className="text-xs text-muted-foreground tabular-nums">
        {callLine(call, turn.again ? undefined : before?.call)}
        {version((each) => each.call.effort, "effort")}
        {version((each) => each.call.promptVersion, "prompt version")}
        {" · "}
        <Link
          href={callRecordPath(call.id)}
          className="underline underline-offset-4"
        >
          Raw record
        </Link>
      </p>
    </>
  );
}

/** Where a call stands when it doesn't simply go on from the one above. */
function placeText(
  { again }: Turn,
  number: number,
  from: number,
  { call }: Turn,
): string {
  if (again) {
    const why = call.failure
      ? ", which failed"
      : call.finishedAt === null
        ? ", which has no end in the record"
        : call.finishReason === "length"
          ? ", which was cut off"
          : "";
    return ` · the messages of call ${from}${why}, sent once more without its answer`;
  }
  return from === number - 1
    ? ""
    : ` · goes on from call ${from}; what came after that was dropped`;
}

function Answer({ turn, names }: { turn: Turn; names: Names }) {
  const { call, contents, results } = turn;
  const { structured } = settingsOf(turn);
  const parts = answerParts(contents!.response, { structured });
  const reasoning = parts.flatMap((part) =>
    part.kind === "reasoning" ? part.text : [],
  );
  const answered = new Set(
    parts.flatMap((part) => (part.kind === "tool-result" ? part.id : [])),
  );
  const answer = parts.filter(({ kind }) => kind !== "reasoning");
  const isValid = call.failure === null;
  const isStructured =
    isValid && structured && answer.every(({ kind }) => kind === "value");
  const show = (part: ContentPart, index: number) => (
    <Part
      key={index}
      part={part}
      names={names}
      // The SDK has answered some itself, right behind the call.
      results={
        part.kind === "tool-call" && answered.has(part.id) ? undefined : results
      }
    />
  );
  return (
    <div className="flex min-w-0 flex-col gap-3 text-sm">
      {reasoning.length > 0 && (
        <Folded title="Reasoning">
          <Covered what="Its reasoning">
            <Exact>{reasoning.join("\n\n")}</Exact>
          </Covered>
        </Folded>
      )}
      {parts.length === 0 && (
        <p className="text-muted-foreground">
          {call.finishedAt
            ? "It answered nothing."
            : "Nothing yet: the call has not ended."}
        </p>
      )}
      {isStructured
        ? answer.map(
            (part, index) =>
              part.kind === "value" && (
                <Structured key={index} value={part.value} names={names} />
              ),
          )
        : answer.length > 0 && (
            <Covered what={coverText(answer, isValid)}>
              <div className="flex min-w-0 flex-col gap-3">
                {answer.map(show)}
              </div>
            </Covered>
          )}
    </div>
  );
}

/** What is under the cover, as far as that tells nothing. */
function coverText(answer: readonly ContentPart[], isValid: boolean): string {
  if (!isValid || answer.some(({ kind }) => kind === "broken")) {
    return "An unfinished or invalid answer";
  }
  const tools = answer.flatMap((part) =>
    part.kind === "tool-call" ? part.name : [],
  );
  return tools.length > 0
    ? `Its answer, which asks for ${[...new Set(tools)].join(" and ")},`
    : "Its answer";
}

/** A structured answer, covered as far as it can tell a solution. */
function Structured({
  value,
  names,
}: {
  value: (ContentPart & { kind: "value" })["value"];
  names: Names;
}): ReactNode {
  const { items, rest } = splitAnswer(value, OPEN_LABELS);
  return (
    <>
      {items.length > 0 && (
        <ol
          aria-label="Answer"
          className="flex min-w-0 flex-col gap-3 rounded-lg border bg-background p-4"
        >
          {items.map(({ label, value: item, covered }, index) => (
            <li key={index} className="min-w-0">
              {covered ? (
                <Covered what={title(label)}>
                  <Value value={item} names={names} />
                </Covered>
              ) : (
                <Value value={item} names={names} />
              )}
            </li>
          ))}
        </ol>
      )}
      {rest !== null && (
        <Covered
          what={items.length > 0 ? "The rest of the answer" : "Its answer"}
        >
          <Value value={rest} names={names} />
        </Covered>
      )}
    </>
  );
}
