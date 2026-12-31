/** The longest recording: the button stops there by itself. */
export const MAX_DICTATION_SECONDS = 600;

/** Speech stays clear at this rate, and ten minutes are 2.4 MB. */
export const DICTATION_BITS_PER_SECOND = 32_000;

/** Vercel refuses a request over 4.5 MB. */
export const MAX_DICTATION_BYTES = 4 * 1024 * 1024;
