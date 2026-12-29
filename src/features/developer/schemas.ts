import { z } from "zod";
import { CLEARABLE } from "@/features/developer/domain/clearing";

export const clearCourseDataSchema = z.object({
  courseId: z.uuid(),
  what: z.enum(CLEARABLE),
});
