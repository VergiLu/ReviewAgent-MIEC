import { createApiResponseSchema, isoDateSchema } from '@review-agent/shared';
import express from 'express';
import request from 'supertest';
import { z } from 'zod';
import { REDACTED_VALUE, redactForLog } from '../../../src/lib/logger';
import { requestIdMiddleware, errorHandler, sendSuccess } from '../../../src/lib/http';
import { validate } from '../../../src/middleware/validate';

const nullEnvelopeSchema = createApiResponseSchema(z.null());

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
      sendSuccess(res, req.body);
    });
    app.use(errorHandler);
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
