/** Postgres error codes, by name, for `error.code` of a Supabase call. */

/** A row that is there already (unique or primary key). */
export const UNIQUE_VIOLATION = "23505";

/** A row that points at a parent that is not there, or is deleted. */
export const FOREIGN_KEY_VIOLATION = "23503";

/** Row Level Security or a grant refuses the write. */
export const INSUFFICIENT_PRIVILEGE = "42501";
