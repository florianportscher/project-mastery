import "server-only";
import { z } from "zod";
import { getCourse } from "@/features/courses/server";
import {
  MAX_DICTATION_BYTES,
  MAX_DICTATION_SECONDS,
} from "@/features/dictation/domain/limits";
import { toOgg } from "@/features/dictation/domain/to-ogg";
import { meteredTranscription } from "@/features/usage/server";
import { getUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

/** A recording may go on for a moment after the button stopped it. */
const SPARE_SECONDS = 15;

/**
 * Turns a recording, which is the request's body, into `{ text }`. Its cost
 * counts for the Course named in `?course=`. The recording is stored nowhere.
 * A refusal says why in plain text.
 */
export async function handleDictation(request: Request): Promise<Response> {
  const user = await getUser();
  if (!user) return refuse(401, "Sign in again to dictate.");

  const course = new URL(request.url).searchParams.get("course");
  const courseId = z.uuid().nullable().safeParse(course);
  if (!courseId.success || (course && !(await getCourse(course)))) {
    return refuse(404, "This course does not exist.");
  }

  const tooLong = () =>
    refuse(413, "This recording is too long. Keep it under 10 minutes.");
  if (Number(request.headers.get("content-length")) > MAX_DICTATION_BYTES) {
    return tooLong();
  }
  const body = new Uint8Array(await request.arrayBuffer());
  if (body.byteLength > MAX_DICTATION_BYTES) return tooLong();
  const recording = await toOgg(body);
  if (!recording) {
    return refuse(415, "This recording can't be read. Please type instead.");
  }
  if (recording.seconds > MAX_DICTATION_SECONDS + SPARE_SECONDS) {
    return tooLong();
  }

  try {
    const result = await meteredTranscription(
      await createClient(),
      { studentId: user.id, courseId: courseId.data ?? undefined },
      recording,
    );
    return result.ok
      ? Response.json({ text: result.text })
      : refuse(429, `${result.reason.replace(/\.$/, "")}.`);
  } catch (error) {
    console.error("Writing down a dictation failed:", error);
    return refuse(502, "Your words could not be written down.");
  }
}

const refuse = (status: number, message: string) =>
  new Response(message, {
    status,
    headers: { "content-type": "text/plain; charset=utf-8" },
  });
