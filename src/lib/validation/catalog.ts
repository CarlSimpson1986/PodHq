import { z } from "zod";
import { GYM_NAMES } from "@/lib/data/types";

export const createCatalogItemSchema = z
  .object({
    gym: z.enum(GYM_NAMES).optional(),
    type: z.enum(["credit_pack", "membership"]),
    name: z.string().min(1).max(100),
    label: z.string().min(1).max(100),
    credits: z.number().int().positive().max(1000),
    // Not a closed enum yet — see CatalogItem's own comment
    // (src/lib/data/catalog.ts). Defaults to 'pod' server-side if omitted.
    creditType: z.string().min(1).max(40).optional(),
    priceGBP: z.number().positive().max(10000),
    foundingPriceGBP: z.number().min(0).max(10000).nullable().optional(),
    oneTimePerMember: z.boolean().optional(),
    trainerOnly: z.boolean().optional(),
  })
  .strict()
  .refine((d) => d.foundingPriceGBP == null || d.foundingPriceGBP <= d.priceGBP, {
    message: "The founding price can't be higher than the price.",
    path: ["foundingPriceGBP"],
  });

export const updateCatalogItemSchema = z
  .object({
    gym: z.enum(GYM_NAMES).optional(),
    name: z.string().min(1).max(100),
    label: z.string().min(1).max(100),
    credits: z.number().int().positive().max(1000),
    priceGBP: z.number().positive().max(10000),
    foundingPriceGBP: z.number().min(0).max(10000).nullable(),
    oneTimePerMember: z.boolean(),
    trainerOnly: z.boolean().optional(),
  })
  .strict()
  .refine((d) => d.foundingPriceGBP === null || d.foundingPriceGBP <= d.priceGBP, {
    message: "The founding price can't be higher than the price.",
    path: ["foundingPriceGBP"],
  });

export const setCatalogItemEnabledSchema = z.object({ gym: z.enum(GYM_NAMES).optional(), enabled: z.boolean() }).strict();
