import {
  createApiResponseSchema,
  healthResponseDataSchema,
  isoDateSchema,
} from '@review-agent/shared';
import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import { createApp } from '../src/app';
import { REDACTED_VALUE, redactForLog } from '../src/lib/logger';
import { sendSuccess } from '../src/lib/response';
import { createErrorHandler } from '../src/middleware/errorHandler';
import { getRequestId, requestIdMiddleware } from '../src/middleware/requestId';
import { validate } from '../src/middleware/validate';
import type { HealthRepository } from '../src/repositories/health.repository';
import { HealthService } from '../src/services/health.service';

const healthEnvelopeSchema = createApiResponseSchema(healthResponseDataSchema);
const nullEnvelopeSchema = createApiResponseSchema(z.null());

function createMockHealthRepository(isUp: boolean): HealthRepository {
  return {
    ping: jest.fn(async () => isUp),
  };
}

describe('HealthService (unit)', () => {
  it('returns status ok and db up when repository ping succeeds', async () => {
    const repo = createMockHealthRepository(true);
    const service = new HealthService(repo, { demoMode: false });

    const result = await service.checkHealth();

    expect(result).toEqual({
      status: 'ok',
      db: 'up',
      demoMode: false,
    });
    expect(repo.ping).toHaveBeenCalledTimes(1);
  });

  it('returns status degraded and db down when repository ping fails', async () => {
    const repo = createMockHealthRepository(false);
    const service = new HealthService(repo, { demoMode: true });

    const result = await service.checkHealth();

    expect(result).toEqual({
      status: 'degraded',
      db: 'down',
      demoMode: true,
    });
  });
});

describe('GET /api/v1/health (HTTP)', () => {
  it('returns 200 with valid envelope, X-Request-Id, and Helmet headers when db is up', async () => {
    const app = createApp({
      healthRepository: createMockHealthRepository(true),
      demoMode: false,
    });

    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(200);
    expect(response.headers['x-request-id']).toBeDefined();
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-powered-by']).toBeUndefined();

    const parsed = healthEnvelopeSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }

    expect(parsed.data.data).toEqual({
      status: 'ok',
      db: 'up',
      demoMode: false,
    });
    expect(parsed.data.error).toBeNull();
    expect(parsed.data.meta.requestId).toBe(response.headers['x-request-id']);
    expect(parsed.data.meta.demoMode).toBe(false);
  });

  it('returns 503 with status degraded and db down when db is unreachable', async () => {
    const app = createApp({
      healthRepository: createMockHealthRepository(false),
      demoMode: true,
    });

    const response = await request(app).get('/api/v1/health');

    expect(response.status).toBe(503);
    expect(response.headers['x-request-id']).toBeDefined();

    const parsed = healthEnvelopeSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }

    expect(parsed.data.data).toEqual({
      status: 'degraded',
      db: 'down',
      demoMode: true,
    });
    expect(parsed.data.error).toBeNull();
    expect(parsed.data.meta.demoMode).toBe(true);
  });
});

describe('Error handling and 404 fallback', () => {
  it('returns 404 with unified NOT_FOUND envelope for unknown routes', async () => {
    const app = createApp({
      healthRepository: createMockHealthRepository(true),
      demoMode: false,
    });

    const response = await request(app).get('/api/v1/does-not-exist');

    expect(response.status).toBe(404);
    expect(response.headers['x-request-id']).toBeDefined();

    const parsed = nullEnvelopeSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }

    expect(parsed.data.data).toBeNull();
    expect(parsed.data.error?.code).toBe('NOT_FOUND');
    expect(parsed.data.meta.requestId).toBe(response.headers['x-request-id']);
  });
});

describe('validate middleware', () => {
  function createValidationTestApp() {
    const bodySchema = z.object({
      name: z.string().trim().min(1),
      examDate: isoDateSchema,
    });

    const app = express();
    app.use(requestIdMiddleware);
    app.use(express.json());
    app.post('/echo', validate({ body: bodySchema }), (req, res) => {
      sendSuccess(res, req.body, {
        statusCode: 200,
        requestId: getRequestId(req),
        demoMode: false,
      });
    });
    app.use(createErrorHandler(false));
    return app;
  }

  it('rejects invalid request body with 400 VALIDATION_ERROR', async () => {
    const app = createValidationTestApp();

    const response = await request(app).post('/echo').send({
      name: '',
      examDate: '2026-13-40',
    });

    expect(response.status).toBe(400);

    const parsed = nullEnvelopeSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }

    expect(parsed.data.data).toBeNull();
    expect(parsed.data.error?.code).toBe('VALIDATION_ERROR');
  });

  it('passes valid request body through to route handler', async () => {
    const app = createValidationTestApp();

    const response = await request(app).post('/echo').send({
      name: '  Algorithms  ',
      examDate: '2027-01-12',
    });

    expect(response.status).toBe(200);
    expect(response.body.data).toEqual({
      name: 'Algorithms',
      examDate: '2027-01-12',
    });
    expect(response.body.error).toBeNull();
  });

  it('returns 400 VALIDATION_ERROR for malformed JSON payloads', async () => {
    const app = createValidationTestApp();

    const response = await request(app)
      .post('/echo')
      .set('Content-Type', 'application/json')
      .send('{"name": "broken');

    expect(response.status).toBe(400);

    const parsed = nullEnvelopeSchema.safeParse(response.body);
    expect(parsed.success).toBe(true);
    if (!parsed.success) {
      return;
    }

    expect(parsed.data.data).toBeNull();
    expect(parsed.data.error?.code).toBe('VALIDATION_ERROR');
  });
});

describe('redactForLog', () => {
  it('recursively redacts sensitive credentials and user document/question content', () => {
    const payload: Record<string, unknown> = {
      requestId: 'req-123',
      method: 'POST',
      path: '/api/v1/courses/1/ask',
      statusCode: 200,
      durationMs: 14.2,
      context: 'course-qa',
      password: 'ValidPass1',
      passwordHash: '$2b$12$hashvalue',
      token: 'jwt-raw-token',
      accessToken: 'jwt-access-token',
      refreshToken: 'jwt-refresh-token',
      headers: {
        Authorization: 'Bearer super-secret-jwt',
        cookie: 'session=abc123',
        'x-api-key': 'sk-live-secret',
      },
      apiKey: 'sk-12345',
      secret: 'top-secret',
      body: {
        text: 'Raw extracted PDF lecture notes paragraph',
        question: 'What is the time complexity of Dijkstra?',
        content: 'Full course slide contents',
        file: Buffer.from('%PDF-1.7 binary content'),
      },
      nestedList: [{ token: 'nested-token', safeLabel: 'ok' }, 'Bearer inline-bearer-token'],
    };

    payload.self = payload;

    const redacted = redactForLog(payload) as Record<string, unknown>;

    expect(redacted.requestId).toBe('req-123');
    expect(redacted.method).toBe('POST');
    expect(redacted.path).toBe('/api/v1/courses/1/ask');
    expect(redacted.statusCode).toBe(200);
    expect(redacted.durationMs).toBe(14.2);
    expect(redacted.context).toBe('course-qa');

    expect(redacted.password).toBe(REDACTED_VALUE);
    expect(redacted.passwordHash).toBe(REDACTED_VALUE);
    expect(redacted.token).toBe(REDACTED_VALUE);
    expect(redacted.accessToken).toBe(REDACTED_VALUE);
    expect(redacted.refreshToken).toBe(REDACTED_VALUE);
    expect(redacted.apiKey).toBe(REDACTED_VALUE);
    expect(redacted.secret).toBe(REDACTED_VALUE);
    expect(redacted.self).toBe('[Circular]');

    const headers = redacted.headers as Record<string, unknown>;
    expect(headers.Authorization).toBe(REDACTED_VALUE);
    expect(headers.cookie).toBe(REDACTED_VALUE);
    expect(headers['x-api-key']).toBe(REDACTED_VALUE);

    const body = redacted.body as Record<string, unknown>;
    expect(body.text).toBe(REDACTED_VALUE);
    expect(body.question).toBe(REDACTED_VALUE);
    expect(body.content).toBe(REDACTED_VALUE);
    expect(body.file).toBe(REDACTED_VALUE);

    const nestedList = redacted.nestedList as unknown[];
    expect(nestedList[0]).toEqual({
      token: REDACTED_VALUE,
      safeLabel: 'ok',
    });
    expect(nestedList[1]).toBe(REDACTED_VALUE);
  });
});
