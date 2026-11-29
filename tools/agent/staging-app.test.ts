import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { listExamples, stagingAppEnv, targetUrl } from "./staging-app";

const env = {
  STAGING_APP_URL: "https://staging.example.app/",
  STAGING_AGENT_EMAIL: "agent@example.com",
  STAGING_AGENT_PASSWORD: "pw",
  VERCEL_PROTECTION_BYPASS: "secret",
  STAGING_MAINTAINER_EMAIL: "me@example.com",
};

describe("stagingAppEnv", () => {
  it("gives the address, the agent's login and the bypass headers", () => {
    const staging = stagingAppEnv(env);
    expect(staging.url).toBe("https://staging.example.app");
    expect(staging.email).toBe("agent@example.com");
    expect(JSON.parse(staging.bypassHeaders)).toEqual({
      "x-vercel-protection-bypass": "secret",
      "x-vercel-set-bypass-cookie": "true",
    });
  });

  it("names what is missing", () => {
    expect(() => stagingAppEnv({ ...env, STAGING_AGENT_PASSWORD: "" })).toThrow(
      /STAGING_AGENT_PASSWORD/,
    );
  });

  it("refuses the maintainer's account", () => {
    expect(() =>
      stagingAppEnv({ ...env, STAGING_AGENT_EMAIL: "me@example.com" }),
    ).toThrow(/maintainer/);
  });
});

describe("targetUrl", () => {
  it("joins a path and keeps a full URL", () => {
    expect(targetUrl("https://s.app", "courses")).toBe("https://s.app/courses");
    expect(targetUrl("https://s.app", "http://x.y/z")).toBe("http://x.y/z");
  });
});

describe("listExamples", () => {
  it("lists each Course folder with its files", () => {
    const dir = mkdtempSync(path.join(os.tmpdir(), "examples-"));
    mkdirSync(path.join(dir, "slides-finance"));
    writeFileSync(path.join(dir, "slides-finance", "week1.pdf"), "x");
    writeFileSync(path.join(dir, "stray.txt"), "x");
    expect(listExamples(dir)).toBe(
      `${dir}\nslides-finance/\n  week1.pdf  1 KB`,
    );
  });
});
