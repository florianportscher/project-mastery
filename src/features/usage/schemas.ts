import { z } from "zod";
import { EFFORTS } from "@/features/usage/types";
import { MODEL_PRICES } from "@/lib/ai/prices";

export const taskSettingsSchema = z.object({
  task: z.string().min(1).max(50),
  modelId: z
    .string()
    .refine((id) => Object.hasOwn(MODEL_PRICES, id), "This model has no price.")
    .nullable(),
  effort: z.enum(EFFORTS).nullable(),
  instructions: z
    .string()
    .max(50_000, "The prompt is too long: 50,000 characters at most.")
    .refine((text) => text.trim() !== "", "The prompt is empty.")
    .nullable(),
  enabled: z.boolean().nullable(),
});
