import { z } from "zod";
import { GYM_NAMES } from "@/lib/data/types";

export const setGymRewardsEnabledSchema = z.object({ gym: z.enum(GYM_NAMES).optional(), enabled: z.boolean() }).strict();

export const setMemberRewardsExcludedSchema = z
  .object({
    gym: z.enum(GYM_NAMES).optional(),
    memberId: z.number().int().positive(),
    excluded: z.boolean(),
  })
  .strict();
