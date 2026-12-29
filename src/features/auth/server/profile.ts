import "server-only";
import { notFound } from "next/navigation";
import { cache } from "react";
import { getUser, requireUser } from "@/lib/auth/user";
import { createClient } from "@/lib/supabase/server";

type Profile = {
  /** The Student's name, or null when none is set. */
  displayName: string | null;
  /** Whether the account may open the developer view of its own data. */
  developer: boolean;
};

/** The signed-in account's profile. Cached per request. */
export const getProfile = cache(async (): Promise<Profile> => {
  const user = await getUser();
  const none = { displayName: null, developer: false };
  if (!user) return none;

  const supabase = await createClient();
  const { data } = await supabase
    .from("profiles")
    .select("display_name, developer")
    .eq("id", user.id)
    .maybeSingle();
  if (!data) return none;
  return { displayName: data.display_name, developer: data.developer };
});

/**
 * Guards a page of the developer view: signed out, it redirects to sign in
 * and back to `path`; for any other account the page does not exist.
 */
export async function requireDeveloper(path: string): Promise<void> {
  await requireUser(path);
  if (!(await getProfile()).developer) notFound();
}
