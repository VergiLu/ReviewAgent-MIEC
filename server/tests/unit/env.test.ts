import { parseEnv } from '../../src/config/env';

const baseEnv = {
  DATABASE_URL: 'postgresql://user:pass@localhost:5432/reviewagent',
  JWT_ACCESS_SECRET: 'a'.repeat(32),
  JWT_REFRESH_SECRET: 'b'.repeat(32),
  PASSWORD_PEPPER: 'c'.repeat(32),
};

describe('parseEnv', () => {
  it('applies contract defaults', () => {
    const env = parseEnv(baseEnv);

    expect(env.NODE_ENV).toBe('development');
    expect(env.PORT).toBe(4000);
    expect(env.DEMO_MODE).toBe(false);
    expect(env.LLM_BASE_URL).toBe('https://api.deepseek.com/v1');
    expect(env.LLM_MODEL).toBe('deepseek-chat');
    expect(env.EMBEDDING_DIMENSIONS).toBe(1024);
    expect(env.RAG_SIMILARITY_THRESHOLD).toBe(0.35);
  });

  it('rejects missing, reused or placeholder secrets', () => {
    expect(() => parseEnv({ ...baseEnv, PASSWORD_PEPPER: undefined })).toThrow(/PASSWORD_PEPPER/);
    expect(() => parseEnv({ ...baseEnv, JWT_REFRESH_SECRET: baseEnv.JWT_ACCESS_SECRET })).toThrow(
      /independent/,
    );
    expect(() => parseEnv({ ...baseEnv, JWT_ACCESS_SECRET: 'replace-me'.repeat(4) })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
  });

  it('parses DEMO_MODE and numeric strings', () => {
    const env = parseEnv({
      ...baseEnv,
      DEMO_MODE: 'TRUE',
      PORT: '4100',
      EMBEDDING_DIMENSIONS: '1536',
      RAG_SIMILARITY_THRESHOLD: '0.4',
    });

    expect(env.DEMO_MODE).toBe(true);
    expect(env.PORT).toBe(4100);
    expect(env.EMBEDDING_DIMENSIONS).toBe(1536);
    expect(env.RAG_SIMILARITY_THRESHOLD).toBe(0.4);
  });

  it('treats empty optional AI keys as undefined', () => {
    const env = parseEnv({ ...baseEnv, LLM_API_KEY: '', EMBEDDING_API_KEY: '   ' });

    expect(env.LLM_API_KEY).toBeUndefined();
    expect(env.EMBEDDING_API_KEY).toBeUndefined();
  });

  it('rejects weak JWT secrets and missing DATABASE_URL with readable messages', () => {
    expect(() => parseEnv({ ...baseEnv, JWT_ACCESS_SECRET: 'too-short' })).toThrow(
      /JWT_ACCESS_SECRET/,
    );
    expect(() => parseEnv({ ...baseEnv, DATABASE_URL: '' })).toThrow(/DATABASE_URL/);
  });
});
