/**
 * Runs one shift job as its own Claude Code session and waits for it
 * (`tools/shift/session.sh <model> "<prompt>"`, issue #488):
 *
 * `claude --bg --model <model> "<prompt>"` in the permission mode of the
 * settings, as `pnpm shift` starts `/build`; then it polls
 * `claude agents --json --all` until the session is idle and done, prints its
 * last message and removes it. A session that waits for a usage reset or for
 * its background agents stays busy or blocked, and the runner keeps polling.
 * See docs/agents/notes/claude-code.md.
 */
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export type Agent = {
  id?: string;
  sessionId: string;
  kind: string;
  status: string;
  state?: string;
};

/** States after which a session never works again without a new prompt. */
const FAILED = new Set(["failed", "crashed", "error", "killed", "stopped"]);

/** The short id that `claude --bg` prints after "backgrounded". */
export function parseBackgroundId(output: string): string | undefined {
  const plain = output.replace(/\u001b\[[0-9;]*m/g, "");
  return /backgrounded\s*·\s*([0-9a-f]{6,})/.exec(plain)?.[1];
}

export type Poll = {
  list: () => Agent[];
  sleep: (ms: number) => Promise<void>;
  log: (line: string) => void;
  intervalMs: number;
};

/**
 * Polls until the session is idle with its turn done, and returns it. Throws
 * when it is gone from the list or ended in a failed state.
 */
export async function waitForDone(id: string, poll: Poll): Promise<Agent> {
  let last = "";
  for (;;) {
    const agent = poll.list().find((a) => a.id === id);
    if (!agent) throw new Error(`Session ${id} is not in claude agents.`);
    const now = `${agent.status}/${agent.state ?? "?"}`;
    if (now !== last) poll.log(`session ${id}: ${now}`);
    last = now;
    if (agent.state && FAILED.has(agent.state)) {
      throw new Error(
        `Session ${id} ended ${agent.state}; claude attach ${id} opens it.`,
      );
    }
    if (agent.status === "idle" && agent.state === "done") return agent;
    await poll.sleep(poll.intervalMs);
  }
}

type Entry = {
  type?: string;
  isSidechain?: boolean;
  message?: { id?: string; content?: unknown };
};

/** The text of the last assistant message in a transcript (JSON lines). */
export function lastMessage(jsonl: string): string {
  const entries = jsonl
    .split("\n")
    .filter(Boolean)
    .flatMap((line): Entry[] => {
      try {
        return [JSON.parse(line) as Entry];
      } catch {
        return [];
      }
    })
    .filter((e) => e.type === "assistant" && !e.isSidechain);
  const texts = (e: Entry) =>
    Array.isArray(e.message?.content)
      ? (e.message.content as { type?: string; text?: string }[])
          .filter((c) => c.type === "text" && c.text)
          .map((c) => c.text ?? "")
      : [];
  const lastWithText = entries.findLast((e) => texts(e).length > 0);
  if (!lastWithText) return "";
  // A message's content blocks are written as one line each, sharing its id.
  const id = lastWithText.message?.id;
  const parts = id
    ? entries.filter((e) => e.message?.id === id)
    : [lastWithText];
  return parts.flatMap(texts).join("\n").trim();
}

function transcriptPath(sessionId: string): string | undefined {
  const projects = path.join(
    process.env.CLAUDE_CONFIG_DIR ?? path.join(homedir(), ".claude"),
    "projects",
  );
  if (!existsSync(projects)) return undefined;
  return readdirSync(projects)
    .map((dir) => path.join(projects, dir, `${sessionId}.jsonl`))
    .find((file) => existsSync(file));
}

function claude(args: string[]): string {
  return execFileSync("claude", args, {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  });
}

async function main(model: string, prompt: string) {
  const started = claude(["--bg", "--model", model, prompt]);
  const id = parseBackgroundId(started);
  if (!id) throw new Error(`claude --bg printed no session id:\n${started}`);
  console.error(`Started session ${id} on ${model}: ${prompt}`);
  const agent = await waitForDone(id, {
    list: () => JSON.parse(claude(["agents", "--json", "--all"])) as Agent[],
    sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    log: (line) => console.error(line),
    intervalMs: 30_000,
  });
  const file = transcriptPath(agent.sessionId);
  const message = file ? lastMessage(readFileSync(file, "utf8")) : "";
  claude(["rm", id]);
  console.log(message || `Session ${id} ended without a final message.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [model, prompt] = process.argv.slice(2);
  if (!model || !prompt) {
    console.error('usage: tools/shift/session.sh <model> "<prompt>"');
    process.exit(1);
  }
  main(model, prompt).catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  });
}
