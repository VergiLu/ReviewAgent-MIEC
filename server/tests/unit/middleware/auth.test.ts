import express from 'express';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import { PrismaClient } from '@prisma/client';
import { errorHandler, requestIdMiddleware, sendSuccess } from '../../../src/lib/http';
import { createRequireAuth, getAuthUserId } from '../../../src/middleware/auth';
import { AuthService } from '../../../src/services/auth';
import { testSecrets } from '../../support/secrets';

const keys = testSecrets();
const prisma = new PrismaClient();
const active = jest.spyOn(prisma.refreshToken, 'findFirst');
const app = express();
app.use(requestIdMiddleware);
app.get('/me-test', createRequireAuth(new AuthService(prisma, keys)), (req, res) => {
  sendSuccess(res, { userId: getAuthUserId(req) });
});
app.use(errorHandler);

const sign = (options: jwt.SignOptions = {}) =>
  jwt.sign({ sub: 'usr_123', jti: 'session' }, keys.JWT_ACCESS_SECRET, {
    issuer: 'review-agent',
    audience: 'access',
    expiresIn: '15m',
    ...options,
  });

afterAll(async () => {
  active.mockRestore();
  await prisma.$disconnect();
});

describe('createRequireAuth', () => {
  it('accepts a live access token and exposes its user id', async () => {
    active.mockResolvedValueOnce({ id: 'session' } as Awaited<
      ReturnType<typeof prisma.refreshToken.findFirst>
    >);
    const response = await request(app)
      .get('/me-test')
      .set('Authorization', `Bearer ${sign()}`)
      .expect(200);
    expect(response.body.data).toEqual({ userId: 'usr_123' });
  });

  it.each([
    '',
    'Basic abc',
    'Bearer not-a-token',
    'Bearer ' + sign({ expiresIn: -1 }),
    'Bearer ' + sign({ audience: 'refresh' }),
    'Bearer ' + sign({ algorithm: 'HS384' }),
  ])('rejects invalid credentials before reading sessions (%#)', async (header) => {
    const response = await request(app).get('/me-test').set('Authorization', header).expect(401);
    expect(response.body.error.code).toBe('UNAUTHORIZED');
    expect(active).not.toHaveBeenCalled();
  });
});
