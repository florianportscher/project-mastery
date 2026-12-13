import "server-only";
import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getUser } from "@/lib/auth/user";
import { confirmRedirectPath } from "@/lib/auth/redirect";
import { createClient } from "@/lib/supabase/server";

const emailOtpTypeSchema = z.enum([
  "email",
  "signup",
  "magiclink",
  "invite",
  "recovery",
  "email_change",
]) satisfies z.ZodType<EmailOtpType>;

/** The link's own fields, which the Continue form sends on. */
const FIELDS = ["token_hash", "type", "code", "next"] as const;

/** A redirect that a browser follows with GET, also after a POST. */
function goTo(path: string, origin: string) {
  return NextResponse.redirect(new URL(path, origin), 303);
}

const escapeHtml = (text: string) =>
  text.replace(
    /[&<>"']/g,
    (char) =>
      ({
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;",
      })[char]!,
  );

/**
 * The page the links in auth emails open (`GET /auth/confirm`). It spends
 * nothing: a mail scanner that opens the link would otherwise use up the
 * token before the Student does. The Student's Continue sends the same
 * fields on as a POST, which `confirmEmailLink` handles. A link without
 * fields goes to the error page.
 */
export function emailLinkPage(request: NextRequest): Response {
  const { searchParams, origin } = request.nextUrl;
  const hasLink =
    (searchParams.get("token_hash") &&
      emailOtpTypeSchema.safeParse(searchParams.get("type")).success) ||
    searchParams.get("code");
  if (!hasLink) return goTo("/auth/error", origin);
  const inputs = FIELDS.flatMap((name) => {
    const value = searchParams.get(name);
    return value === null
      ? []
      : [`<input type="hidden" name="${name}" value="${escapeHtml(value)}">`];
  }).join("");
  return new Response(
    `<!doctype html><html lang="en"><head><meta charset="utf-8">` +
      `<meta name="viewport" content="width=device-width, initial-scale=1">` +
      `<meta name="robots" content="noindex"><title>Continue to Project Mastery</title>` +
      `<style>body{font-family:system-ui,sans-serif;display:flex;min-height:100vh;` +
      `align-items:center;justify-content:center;margin:0;background:#f5f5f5}` +
      `form{background:#fff;padding:2rem;border-radius:.75rem;max-width:22rem;` +
      `text-align:center}button{font:inherit;padding:.6rem 1.5rem;border:0;` +
      `border-radius:.5rem;background:#111;color:#fff;cursor:pointer}</style></head>` +
      `<body><form method="post" action="/auth/confirm">` +
      `<h1 style="font-size:1.25rem">Continue to Project Mastery</h1>` +
      `<p>Press Continue to finish signing in.</p>${inputs}` +
      `<button type="submit">Continue</button></form></body></html>`,
    { headers: { "content-type": "text/html; charset=utf-8" } },
  );
}

/**
 * Handles the Continue of an auth email's link (`POST /auth/confirm`). Signs
 * the user in, then redirects to the `next` path. Handles both link styles:
 * - `token_hash` + `type` from the project's email templates (works in any
 *   browser),
 * - `code` from Supabase's default PKCE flow (works only in the browser that
 *   requested the email).
 * A link that fails while a Student is signed in already, as when it is
 * opened a second time, leads on to `next` all the same.
 */
export async function confirmEmailLink(
  request: NextRequest,
): Promise<Response> {
  const { origin } = request.nextUrl;
  const form = await request.formData();
  const field = (name: string) => {
    const value = form.get(name);
    return typeof value === "string" ? value : null;
  };
  const next = confirmRedirectPath(field("next"), origin);
  const tokenHash = field("token_hash");
  const type = emailOtpTypeSchema.safeParse(field("type"));
  const code = field("code");

  const supabase = await createClient();

  if (tokenHash && type.success) {
    const { error } = await supabase.auth.verifyOtp({
      type: type.data,
      token_hash: tokenHash,
    });
    if (!error) return goTo(next, origin);
  } else if (code) {
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return goTo(next, origin);
  }

  if (await getUser()) return goTo(next, origin);
  return goTo("/auth/error", origin);
}
