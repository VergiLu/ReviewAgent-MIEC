import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import {
  asyncHandler,
  errorHandler,
  requestIdMiddleware,
  sendSuccess,
} from '../../../src/lib/http';
import { createRequireAuth, getAuthUserId } from '../../../src/middleware/auth';

const SECRET = 'test-access-secret-0123456789abcdef0123456789abcdef';

function buildApp() {
  const app = express();
  app.use(requestIdMiddleware);
  app.get(
    '/me-test',
    createRequireAuth(SECRET),
    asyncHandler(async (req, res) => {
      sendSuccess(res, { userId: getAuthUserId(req) });
    }),
  );
  app.use(errorHandler);
  return app;
}

describe('createRequireAuth', () => {
  it('accepts a valid HS256 bearer token and exposes the user id', async () => {
    const token = jwt.sign({ sub: 'usr_123' }, SECRET, { expiresIn: '15m' });

    const response = await request(buildApp())
      .get('/me-test')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);

    expect(response.body.data).toEqual({ userId: 'usr_123' });
  });

  it('returns the 401 envelope when the token is missing or invalid', async () => {
    const missing = await request(buildApp()).get('/me-test').expect(401);
    expect(missing.body.error).toMatchObject({ code: 'UNAUTHORIZED' });

    const invalid = await request(buildApp())
      .get('/me-test')
      .set('Authorization', 'Bearer not-a-token')
      .expect(401);
    expect(invalid.body.error).toMatchObject({ code: 'UNAUTHORIZED' });
  });
});
