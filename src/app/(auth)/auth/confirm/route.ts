import type { NextRequest } from "next/server";
import { confirmEmailLink, emailLinkPage } from "@/features/auth/server";

/** Target of the links in auth emails: a page with Continue, which spends nothing. */
export function GET(request: NextRequest) {
  return emailLinkPage(request);
}

/** The Continue of that page signs the Student in. */
export async function POST(request: NextRequest) {
  return confirmEmailLink(request);
}
