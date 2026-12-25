import request from 'supertest';
import { createApp } from '../../src/app';

describe('walking skeleton — health endpoint & response envelope', () => {
  it('returns 200 with the unified envelope when the database is up', async () => {
    const app = createApp({ demoMode: true, checkDatabase: async () => true });

    const res = await request(app).get('/api/v1/health').expect(200);

    expect(res.body).toMatchObject({
      data: { status: 'ok', db: 'up', demoMode: true },
      error: null,
    });
    expect(res.body.meta.requestId).toMatch(/^req_[0-9a-f]+$/);
    expect(res.headers['x-request-id']).toBe(res.body.meta.requestId);
    expect(new Date(res.body.meta.timestamp).toISOString()).toBe(res.body.meta.timestamp);
  });

  it('returns 503 degraded when the database check fails', async () => {
    const app = createApp({
      demoMode: false,
      checkDatabase: async () => {
        throw new Error('connection refused');
      },
    });

    const res = await request(app).get('/api/v1/health').expect(503);

    expect(res.body.data).toEqual({ status: 'degraded', db: 'down', demoMode: false });
    expect(res.body.error).toMatchObject({ code: 'INTERNAL_ERROR' });
  });

  it('returns a NOT_FOUND envelope for unknown routes', async () => {
    const app = createApp({ demoMode: false, checkDatabase: async () => true });

    const res = await request(app).get('/api/v1/unknown-route').expect(404);

    expect(res.body).toMatchObject({ data: null, error: { code: 'NOT_FOUND' } });
    expect(typeof res.body.meta.requestId).toBe('string');
  });
});
