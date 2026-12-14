import type { AdminSupabase } from "@/lib/supabase/types";

/** The gold course the smoke checks that need a built map start from. */
export const GOLD_SLUG = "linear-algebra-I";

/** Rows of `table` inserted as given, with the admin client. */
export async function insertRows(
  supabase: AdminSupabase,
  table: string,
  rows: object[],
) {
  const { error } = await supabase.from(table as "kcs").insert(rows as never);
  if (error) throw new Error(`${table}: ${error.message}`);
}
