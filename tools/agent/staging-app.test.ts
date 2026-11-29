import { describe, expect, it } from "vitest";
import { stagingAppEnv, targetUrl } from "./staging-app";

const env = {
  STAGING_APP_URL: "https://staging.example.app/",
  STAGING_AGENT_EMAIL: "agent@example.com",
  STAGING_AGENT_PASSWORD: "pw",
  VERCEL_PROTECTION_BYPASS: "secret",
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
});

describe("targetUrl", () => {
  it("joins a path and keeps a full URL", () => {
    expect(targetUrl("https://s.app", "courses")).toBe("https://s.app/courses");
    expect(targetUrl("https://s.app", "http://x.y/z")).toBe("http://x.y/z");
  });
});
