"use server";

import "server-only";
import {
  callDetailSchema,
  chunkMarkdownSchema,
  sendFlagSchema,
} from "@/features/dev-inspector/schemas";
import { isDeveloper } from "@/features/dev-inspector/server/access";
import { addFlag } from "@/features/dev-inspector/server/developer-flags";
import {
  getCallImages,
  getCallReading,
} from "@/features/dev-inspector/server/calls";
import type { CallReading } from "@/features/dev-inspector/domain/call-reading";
import { getChunkMarkdown } from "@/features/dev-inspector/server/snapshot";
import { getUser } from "@/lib/auth/user";
import {
  parseActionInput,
  signedOut,
  type ActionResult,
} from "@/lib/validation/action";

const NOT_FOUND = { ok: false, message: "Not found." } as const;

/**
 * One chunk's Markdown for the developer view, loaded on click. Not found
 * in production, for any account but a developer, and for another
 * Student's chunk.
 */
export async function loadChunkMarkdown(input: {
  chunkId: string;
}): Promise<ActionResult<string>> {
  if (!(await getUser())) {
    return signedOut;
  }
  const parsed = parseActionInput(chunkMarkdownSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await isDeveloper())) return NOT_FOUND;
  const markdown = await getChunkMarkdown(parsed.data.chunkId);
  return markdown === null ? NOT_FOUND : { ok: true, data: markdown };
}

/**
 * Sends the Course's map build to the developer with a note. Not found in
 * production, for any account but a developer, and for a Course that is not
 * theirs.
 */
export async function sendToDeveloper(input: {
  courseId: string;
  /** Flags this session instead of the map build. */
  sessionId?: string;
  /** The `startedAt` of the build the page showed, for a map build flag. */
  buildStartedAt?: string;
  note: string;
}): Promise<ActionResult> {
  const user = await getUser();
  if (!user) return signedOut;
  const parsed = parseActionInput(sendFlagSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await isDeveloper())) return NOT_FOUND;
  const stored = await addFlag({ owner: user.id, ...parsed.data });
  if (stored === "build-changed") {
    return {
      ok: false,
      message:
        "The build changed since this page loaded. Reload and try again.",
    };
  }
  return stored === "stored" ? { ok: true, data: undefined } : NOT_FOUND;
}

/**
 * One model call with its full input and output, loaded when the developer
 * opens it. Not found in production, for any account but a developer, and
 * for a call of another Student's Course.
 */
export async function loadCallDetail(input: {
  callId: string;
}): Promise<ActionResult<CallReading>> {
  if (!(await getUser())) {
    return signedOut;
  }
  const parsed = parseActionInput(callDetailSchema, input);
  if (!parsed.ok) return parsed;
  if (!(await isDeveloper())) return NOT_FOUND;
  return fromLangfuse(() => getCallReading(parsed.data.callId));
}

/**
 * Links to the images one model call was sent, by their id. Not found under
 * the same conditions as `loadCallDetail`.
 */
export async function loadCallImages(input: {
  callId: string;
}): Promise<ActionResult<Record<string, string>>> {
  if (!(await getUser())) {
    return signedOut;
  }
  const parsed = parseActionInput(callDetailSchema, input);
  if (!parsed.ok) return NOT_FOUND;
  if (!(await isDeveloper())) return NOT_FOUND;
  return fromLangfuse(() => getCallImages(parsed.data.callId));
}

async function fromLangfuse<T>(
  read: () => Promise<T | null>,
): Promise<ActionResult<T>> {
  try {
    const found = await read();
    return found === null ? NOT_FOUND : { ok: true, data: found };
  } catch (error) {
    console.error("Reading a call from Langfuse failed:", error);
    return { ok: false, message: "Langfuse did not answer." };
  }
}
