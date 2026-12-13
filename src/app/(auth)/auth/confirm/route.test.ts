// @vitest-environment node
import { NextRequest } from "next/server";
import { expect, test, vi } from "vitest";

const confirmEmailLink = vi.fn();
const emailLinkPage = vi.fn();
vi.mock("@/features/auth/server", () => ({ confirmEmailLink, emailLinkPage }));

const { GET, POST } = await import("./route");

test("GET shows the page with Continue and POST confirms the link", async () => {
  const request = new NextRequest(
    "http://localhost:3000/auth/confirm?token_hash=abc&type=email",
  );
  const page = new Response("page");
  const signedIn = new Response(null, { status: 303 });
  emailLinkPage.mockReturnValue(page);
  confirmEmailLink.mockResolvedValue(signedIn);

  expect(GET(request)).toBe(page);
  await expect(POST(request)).resolves.toBe(signedIn);
  expect(emailLinkPage).toHaveBeenCalledWith(request);
  expect(confirmEmailLink).toHaveBeenCalledWith(request);
});
