import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const DEFAULT_CORS_ORIGINS = 'http://localhost:8081,http://localhost:19006,http://localhost:3000';

const booleanEnvSchema = z
  .union([z.boolean(), z.string()])
  .optional()
  .transform((value, ctx) => {
    if (value === undefined) {
      return false;
    }
    if (typeof value === 'boolean') {
      return value;
    }

    const normalized = value.trim().toLowerCase();
    if (normalized === '' || normalized === 'false' || normalized === '0') {
      return false;
    }
    if (normalized === 'true' || normalized === '1') {
      return true;
    }

    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: `Invalid boolean environment value: "${value}"`,
    });
    return z.NEVER;
  });

const portEnvSchema = z.preprocess((value) => {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
}, z.coerce.number().int().min(1).max(65535).default(3000));

const optionalNonEmptyStringSchema = z.preprocess((value) => {
  if (typeof value === 'string' && value.trim() === '') {
    return undefined;
  }
  return value;
}, z.string().trim().min(1).optional());

const corsOriginsEnvSchema = z
  .string()
  .optional()
  .transform((value) => {
    const raw = value && value.trim().length > 0 ? value : DEFAULT_CORS_ORIGINS;
    return raw
      .split(',')
      .map((origin) => origin.trim())
      .filter((origin) => origin.length > 0);
  });

export const envSchema = z.object({
  PORT: portEnvSchema,
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  CORS_ORIGINS: corsOriginsEnvSchema,
  DATABASE_URL: optionalNonEmptyStringSchema,
  DEMO_MODE: booleanEnvSchema,
});

export type EnvConfig = z.infer<typeof envSchema>;

export function parseEnv(rawEnv: Record<string, string | undefined>): EnvConfig {
  return envSchema.parse(rawEnv);
}

export const env: EnvConfig = parseEnv(process.env);
