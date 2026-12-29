import { z } from 'zod';

const booleanString = (defaultValue: boolean) =>
  z
    .preprocess(
      (value) => (typeof value === 'string' ? value.trim().toLowerCase() : value),
      z.union([z.boolean(), z.enum(['true', 'false', '1', '0'])]).optional(),
    )
    .transform((value) => {
      if (value === undefined) {
        return defaultValue;
      }
      if (typeof value === 'boolean') {
        return value;
      }
      return value === 'true' || value === '1';
    });

const optionalString = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
  z.string().optional(),
);

/**
 * Runtime environment contract (Sprint 0.1 contract §6.2).
 * `LLM_*` and `EMBEDDING_*` are deliberately separate because DeepSeek has no embeddings API.
 */
const secret = z
  .string()
  .trim()
  .min(32)
  .refine((s) => !s.startsWith('replace'), 'Replace the example secret');

export const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    CORS_ORIGIN: z
      .string()
      .min(1)
      .default('http://localhost:8081,http://localhost:19006,http://localhost:3000'),

    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),

    JWT_ACCESS_SECRET: secret,
    JWT_REFRESH_SECRET: secret,
    PASSWORD_PEPPER: secret,

    DEMO_MODE: booleanString(false),

    LLM_API_KEY: optionalString,
    LLM_BASE_URL: z.string().url().default('https://api.deepseek.com/v1'),
    LLM_MODEL: z.string().min(1).default('deepseek-chat'),
    LLM_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),

    EMBEDDING_API_KEY: optionalString,
    EMBEDDING_BASE_URL: z
      .string()
      .url()
      .default('https://dashscope.aliyuncs.com/compatible-mode/v1'),
    EMBEDDING_MODEL: z.string().min(1).default('text-embedding-v3'),
    EMBEDDING_DIMENSIONS: z.coerce.number().int().min(1).max(8192).default(1024),
    EMBEDDING_TIMEOUT_MS: z.coerce.number().int().min(1000).max(120000).default(30000),

    RAG_SIMILARITY_THRESHOLD: z.coerce.number().min(0).max(1).default(0.35),
    DEMO_FIXTURES_PATH: optionalString,
    /** Local directory for uploaded PDFs (default: `<server>/uploads`). */
    UPLOAD_DIR: optionalString,
  })
  .refine(
    ({ JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, PASSWORD_PEPPER }) =>
      new Set([JWT_ACCESS_SECRET, JWT_REFRESH_SECRET, PASSWORD_PEPPER]).size === 3,
    'Use independent JWT keys and PASSWORD_PEPPER',
  );

export type Env = z.infer<typeof envSchema>;

export function parseEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const result = envSchema.safeParse({
    ...source,
    CORS_ORIGIN: source.CORS_ORIGIN ?? source.CORS_ORIGINS,
  });
  if (!result.success) {
    const details = result.error.issues
      .map((issue) => `  - ${issue.path.join('.') || '(root)'}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${details}`);
  }
  return result.data;
}
