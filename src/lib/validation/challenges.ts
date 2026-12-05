import { z } from "zod";
import { GYM_NAMES } from "@/lib/data/types";
import { daysInclusive, isIsoDate } from "@/lib/challenges/dates";

// One counted session per UK day, so a target above the number of days
// would be impossible to finish. Three months keeps challenges short
// enough to stay motivating.
export const MAX_CHALLENGE_DAYS = 92;

const isoDate = z.string().refine(isIsoDate, { message: "Dates must be valid calendar dates." });

const challengeFields = {
  title: z.string().trim().min(3, "Give the challenge a title of at least 3 characters.").max(80),
  description: z.string().trim().max(500).optional(),
  target: z.number().int().min(1, "The target must be at least 1 session.").max(366),
  startsOn: isoDate,
  endsOn: isoDate,
};

function checkWindow(data: { startsOn: string; endsOn: string; target: number }, ctx: z.RefinementCtx) {
  if (data.endsOn < data.startsOn) {
    ctx.addIssue({ code: "custom", message: "The end date must be on or after the start date.", path: ["endsOn"] });
    return;
  }
  const days = daysInclusive(data.startsOn, data.endsOn);
  if (days > MAX_CHALLENGE_DAYS) {
    ctx.addIssue({ code: "custom", message: `A challenge can last at most ${MAX_CHALLENGE_DAYS} days.`, path: ["endsOn"] });
  }
  if (data.target > days) {
    ctx.addIssue({
      code: "custom",
      message: `Only one session a day counts, so the target can't be more than ${days} for these dates.`,
      path: ["target"],
    });
  }
}

export const createChallengeSchema = z
  .object({
    ...challengeFields,
    // null = network-wide; only admins may create one (enforced in the route).
    gym: z.enum(GYM_NAMES).nullable(),
  })
  .strict()
  .superRefine(checkWindow);

export const updateChallengeSchema = z
  .object({
    ...challengeFields,
  })
  .strict()
  .superRefine(checkWindow);

export const endChallengeSchema = z.object({ end: z.literal(true) }).strict();

export type CreateChallengeInput = z.infer<typeof createChallengeSchema>;
export type UpdateChallengeInput = z.infer<typeof updateChallengeSchema>;
