import { z } from "zod";

export const emailSchema = z.string().trim().toLowerCase().email();

export const passwordSchema = z
  .string()
  .min(12, "Password must be at least 12 characters")
  .regex(/[a-z]/, "Password must include a lowercase letter")
  .regex(/[A-Z]/, "Password must include an uppercase letter")
  .regex(/[0-9]/, "Password must include a number");

export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, "Password is required"),
  captchaToken: z.string().min(1, "Captcha verification is required"),
}).strict();

export const magicLinkSchema = z.object({
  email: emailSchema,
  captchaToken: z.string().min(1, "Captcha verification is required"),
}).strict();

export const setPasswordSchema = z.object({
  password: passwordSchema,
}).strict();

export const mfaVerifySchema = z.object({
  factorId: z.string().min(1),
  code: z.string().trim().regex(/^\d{6}$/, "Enter the 6-digit code"),
  trustDevice: z.boolean().optional(),
}).strict();
