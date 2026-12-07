import { z } from "zod";

const emailSchema = z
  .string({ error: "Enter your email address." })
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: "Enter a valid email address." }).max(254));

export const signInSchema = z.object({
  email: emailSchema,
  // Only the sign-up rules are enforced on new passwords; any stored password
  // may sign in.
  password: z.string({ error: "Enter your password." }).min(1).max(72),
});

export const signUpSchema = z.object({
  email: emailSchema,
  // 8 matches `minimum_password_length` in supabase/config.toml; Supabase
  // refuses more than 72 bytes (bcrypt's limit), which letters outside ASCII
  // reach in fewer characters.
  password: z
    .string({ error: "Choose a password." })
    .min(8, { error: "Use at least 8 characters." })
    .max(72, { error: "Use at most 72 characters." })
    .refine(
      (password) =>
        password.length > 72 || new TextEncoder().encode(password).length <= 72,
      { error: "This password is too long: letters like ü or é count twice." },
    ),
});

/**
 * The Student's name: trimmed, at most 100 characters (the column's check).
 * Empty means no name, stored as null.
 */
export const displayNameSchema = z.object({
  displayName: z
    .string()
    .trim()
    .max(100, { error: "Use at most 100 characters." })
    .optional()
    .transform((name) => name || null),
});

export const magicLinkSchema = z.object({ email: emailSchema });
