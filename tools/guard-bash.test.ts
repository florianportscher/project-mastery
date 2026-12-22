import { spawnSync } from "node:child_process";
import path from "node:path";
import { describe, expect, it } from "vitest";

const root = path.resolve(import.meta.dirname, "..");
const cwd = path.join(root, ".claude/worktrees/build-1");

const status = (command: string) =>
  spawnSync("bash", [path.join(root, ".claude/hooks/guard-bash.sh")], {
    input: JSON.stringify({ tool_input: { command }, cwd }),
    encoding: "utf8",
  }).status;

// The leak rule is tested in leak-guard/quotes.test.ts.
describe("guard-bash.sh", () => {
  it.each([
    "git reset --hard HEAD~1",
    "git -C x clean -fd",
    "git checkout .",
    "git restore .",
    "pnpm db:reset",
    "pnpm test:run && pnpm exec supabase db reset",
    "pnpm -s agent reset",
    "pnpm smoke parse",
    "pnpm replay case-1 call-1",
    "curl -s https://ai-gateway.vercel.sh/v1/models",
  ])("refuses %s", (command) => {
    expect(status(command)).toBe(2);
  });

  it.each([
    "ALLOW_LIVE_AI=1 pnpm smoke parse",
    "git restore src/a.ts",
    'grep -rn "git reset --hard" docs',
    "python3 scripts/patch.py",
    "sed -i s/a/b/ /home/someone/file",
  ])("allows %s", (command) => {
    expect(status(command)).toBe(0);
  });
});
