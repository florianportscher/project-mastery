import "server-only";
import { z } from "zod";
import { parseEnv } from "@/lib/env";

const dollars = z.coerce
  .number({ error: "expected an amount in US dollars, like 0.50" })
  .nonnegative("expected an amount in US dollars, like 0.50");

/** Empty, as copied from .env.example, counts as unset. */
const emptyAsUnset = (value: unknown) => (value === "" ? undefined : value);

const schema = z.object({
  // The Daily limit per Student in US dollars: their AI spend since 00:00
  // UTC, priced from the price table (ADR 0006). Unset means no limit.
  AI_DAILY_LIMIT_USD: z.preprocess(emptyAsUnset, dollars.optional()),
  // The Course limit: all AI spend for one Course, ever.
  AI_COURSE_LIMIT_USD: z.preprocess(emptyAsUnset, dollars.default(5)),
});

/**
 * The Daily limit per Student in US dollars, or undefined for no limit.
 * Validated at first use, so it needs no AI credentials.
 */
export function getDailyLimitUsd(): number | undefined {
  return parseEnv(schema, process.env).AI_DAILY_LIMIT_USD;
}

/** The most the AI may cost for one Course in all, in US dollars. */
export function getCourseLimitUsd(): number {
  return parseEnv(schema, process.env).AI_COURSE_LIMIT_USD;
}
