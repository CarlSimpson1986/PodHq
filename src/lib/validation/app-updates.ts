import { z } from "zod";

export const announceAppUpdateSchema = z
  .object({
    platform: z.enum(["android", "ios"]),
    version: z
      .string()
      .trim()
      .max(20)
      .regex(/^\d+(\.\d+){1,2}$/, "Enter the version as it appears in the store, for example 1.3.0."),
  })
  .strict();
