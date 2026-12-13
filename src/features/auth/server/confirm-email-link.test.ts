// @vitest-environment node
import { NextRequest } from "next/server";
import { beforeEach, describe, expect, test, vi } from "vitest";

const auth = {
  verifyOtp: vi.fn(),
  exchangeCodeForSession: vi.fn(),
};
const getUser = vi.fn();

vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: async () => ({ auth }),
}));
vi.mock("@/lib/auth/user", () => ({ getUser }));

const { confirmEmailLink, emailLinkPage } =
  await import("./confirm-email-link");

function link(query: string) {
  return new NextRequest(`http://localhost:3000/auth/confirm?${query}`);
}

/** The Continue of the page: the link's fields as a POST. */
function post(fields: Record<string, string>) {
  return new NextRequest("http://localhost:3000/auth/confirm", {
    method: "POST",
    body: new URLSearchParams(fields),
  });
}

/** Where the response sends the browser, with its status. */
const goesTo = (response: Response) => ({
  status: response.status,
  to: new URL(response.headers.get("location") ?? "", "http://x").pathname,
});

beforeEach(() => {
  auth.verifyOtp.mockReset().mockResolvedValue({ error: null });
  auth.exchangeCodeForSession.mockReset().mockResolvedValue({ error: null });
  getUser.mockReset().mockResolvedValue(null);
});

describe("emailLinkPage", () => {
  test("shows Continue with the link's fields and verifies nothing", async () => {
    const response = emailLinkPage(
      link("token_hash=abc&type=email&next=%2Fcourses%22%3E"),
    );

    expect(response.status).toBe(200);
    const html = await response.text();
    expect(html).toContain('<form method="post" action="/auth/confirm">');
    expect(html).toContain('name="token_hash" value="abc"');
    expect(html).toContain('name="next" value="/courses&quot;&gt;"');
    expect(html).toContain("Continue</button>");
    expect(auth.verifyOtp).not.toHaveBeenCalled();
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  test("sends a link without a token or code to the error page", () => {
    expect(goesTo(emailLinkPage(link("")))).toEqual({
      status: 303,
      to: "/auth/error",
    });
    expect(goesTo(emailLinkPage(link("token_hash=abc&type=bogus")))).toEqual({
      status: 303,
      to: "/auth/error",
    });
  });
});

describe("confirmEmailLink", () => {
  test.each([
    "email",
    "signup",
    "magiclink",
    "invite",
    "recovery",
    "email_change",
  ])("verifies a %s link and redirects to its next path", async (type) => {
    const response = await confirmEmailLink(
      post({ token_hash: "abc", type, next: "/courses/42/map" }),
    );

    expect(goesTo(response)).toEqual({ status: 303, to: "/courses/42/map" });
    expect(auth.verifyOtp).toHaveBeenCalledWith({ type, token_hash: "abc" });
    expect(auth.exchangeCodeForSession).not.toHaveBeenCalled();
  });

  test("unwraps the redirect URL that email templates pass as next", async () => {
    const response = await confirmEmailLink(
      post({
        token_hash: "abc",
        type: "email",
        next: "http://localhost:3000/auth/confirm?next=%2Fcourses",
      }),
    );
    expect(goesTo(response).to).toBe("/courses");
  });

  test("exchanges a PKCE code", async () => {
    const response = await confirmEmailLink(
      post({ code: "xyz", next: "/courses" }),
    );
    expect(goesTo(response).to).toBe("/courses");
    expect(auth.exchangeCodeForSession).toHaveBeenCalledWith("xyz");
  });

  test("never redirects off-site", async () => {
    const response = await confirmEmailLink(
      post({ code: "xyz", next: "https://evil.example" }),
    );
    expect(goesTo(response).to).toBe("/courses");
  });

  test("sends a dead link to the error page when nobody is signed in", async () => {
    auth.verifyOtp.mockResolvedValue({ error: new Error("expired") });
    auth.exchangeCodeForSession.mockResolvedValue({
      error: new Error("invalid code"),
    });

    const dead: Record<string, string>[] = [
      { token_hash: "abc", type: "email" },
      { token_hash: "abc", type: "bogus" },
      { code: "xyz", next: "/courses" },
      {},
    ];
    for (const fields of dead) {
      expect(goesTo(await confirmEmailLink(post(fields)))).toEqual({
        status: 303,
        to: "/auth/error",
      });
    }
  });

  test("leads a signed-in Student on to next when the link is spent", async () => {
    auth.verifyOtp.mockResolvedValue({ error: new Error("expired") });
    getUser.mockResolvedValue({ id: "student", email: undefined });

    const response = await confirmEmailLink(
      post({ token_hash: "abc", type: "email", next: "/courses/42" }),
    );

    expect(goesTo(response)).toEqual({ status: 303, to: "/courses/42" });
  });
});
