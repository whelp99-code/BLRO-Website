import { z } from "zod"

export const idSchema = z
  .string()
  .regex(/^[a-z0-9][a-z0-9-]{1,78}[a-z0-9]$/u)
  .brand<"AutomationId">()
export const instantSchema = z.string().datetime({ offset: false })
export const daySchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u)
export const httpsUrlSchema = z
  .string()
  .url()
  .refine((value) => {
    const url = new URL(value)
    return url.protocol === "https:" && url.username === "" && url.password === ""
  }, "https URL without credentials")
export const automationErrorBodySchema = z
  .object({
    code: z.string().min(1).max(80),
    message: z.string().min(1).max(400),
  })
  .strict()
