import { createHash } from 'node:crypto';
import jwt from 'jsonwebtoken';
import request from 'supertest';
import {
  authResponseDataSchema,
  authTokensSchema,
  createApiResponseSchema,
  userProfileSchema,
} from '@review-agent/shared';
import { createTestApi, describeDb } from '../support/api';

jest.setTimeout(30000);

describeDb('account security and token rotation (PostgreSQL)', () => {
  let api: ReturnType<typeof createTestApi>;
  beforeAll(() => {
    api = createTestApi();
  });
  afterAll(async () => api.close());

  const account = (label: string) => ({
    email: api.email(label),
    password: 'ThirtyDays1',
    displayName: '  Test User  ',
  });
  const post = (route: string) => request(api.app).post('/api/v1/auth/' + route);
  const who = (token: string) =>
    request(api.app)
      .get('/api/v1/me')
      .set('Authorization', 'Bearer ' + token);

  it('normalizes email & display name, issues 15m/7d tokens, stores just the digest and a bcrypt hash', async () => {
    const input = account('register');
    const response = await post('register')
      .send({ ...input, email: ' ' + input.email.toUpperCase() + ' ' })
      .expect(201);
    const { data } = createApiResponseSchema(authResponseDataSchema).parse(response.body);
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.body.data.user).not.toHaveProperty('passwordHash');
    expect(data?.user).toMatchObject({
      email: input.email,
      displayName: 'Test User',
      dailyHours: 3,
    });
    const user = await api.prisma.user.findUniqueOrThrow({
      where: { email: input.email },
      include: { refreshTokens: true },
    });
    expect(user.passwordHash).toMatch(/^\$2[ab]\$12\$/);
    expect(user.refreshTokens).toHaveLength(1);
    const tokens = authTokensSchema.parse(data);
    const access = jwt.verify(tokens.accessToken, api.keys.JWT_ACCESS_SECRET) as jwt.JwtPayload;
    const refresh = jwt.verify(tokens.refreshToken, api.keys.JWT_REFRESH_SECRET) as jwt.JwtPayload;
    expect(access.sub).toBe(user.id);
    expect(access.exp! - access.iat!).toBe(900);
    expect(refresh.exp! - refresh.iat!).toBe(604800);
    expect(user.refreshTokens[0]).toMatchObject({
      id: refresh.jti,
      tokenHash: createHash('sha256').update(tokens.refreshToken).digest('hex'),
      revokedAt: null,
      expiresAt: new Date(refresh.exp! * 1000),
    });
    const me = await who(tokens.accessToken).expect(200);
    expect(userProfileSchema.parse(me.body.data)).toEqual(data?.user);
    await who(tokens.refreshToken).expect(401);
    await post('refresh').send({ refreshToken: tokens.accessToken }).expect(401);
    const duplicate = await post('register').send(input).expect(409);
    expect(duplicate.body.error.code).toBe('EMAIL_TAKEN');
  });

  it('rejects weak passwords, malformed input and missing credentials with the correct envelopes', async () => {
    for (const password of ['abc12345', 'Ab1', 'A1'.repeat(70)]) {
      const res = await post('register')
        .send({ ...account('bad'), password })
        .expect(400);
      expect(res.body.error.code).toBe('VALIDATION_ERROR');
      expect(JSON.stringify(res.body)).not.toContain(password);
    }
    await post('login').send({ email: 'not-email', password: 'some' }).expect(400);
    await post('refresh').send({}).expect(400);
    await post('logout').send({}).expect(401);
    await request(api.app).get('/api/v1/me').expect(401);
  });

  it('checks the full password including UTF-8 bytes beyond 72, and conceals account existence', async () => {
    const user = { ...account('long'), password: 'ABCabc123' + '中'.repeat(55) + 'A' };
    await post('register').send(user).expect(201);
    const wrong = await post('login')
      .send({ ...user, password: user.password.slice(0, -1) + 'B' })
      .expect(401);
    const unknown = await post('login').send(account('missing')).expect(401);
    expect(wrong.body.error).toEqual(unknown.body.error);
    expect(wrong.body.error.code).toBe('INVALID_CREDENTIALS');
    await post('login').send(user).expect(200);
  });

  it('allows just one concurrent refresh, carries device id forward and invalidates old access', async () => {
    const user = account('rotate');
    await api.auth.register(user);
    const original = await api.auth.login({ ...user, deviceId: 'phone-A' });
    const refresh = () => post('refresh').send({ refreshToken: original.refreshToken });
    const pair = await Promise.all([refresh(), refresh()]);
    expect(pair.map((r) => r.status).sort()).toEqual([200, 401]);
    expect(pair.find((r) => r.status === 401)?.body.error.code).toBe('REFRESH_TOKEN_INVALID');
    const next = authTokensSchema.parse(pair.find((r) => r.status === 200)?.body.data);
    expect(next.accessToken).not.toBe(original.accessToken);
    expect(next.refreshToken).not.toBe(original.refreshToken);
    await refresh().expect(401);
    await who(original.accessToken).expect(401);
    await who(next.accessToken).expect(200);
    const devices = await api.prisma.refreshToken.findMany({
      where: { userId: original.user.id, deviceId: 'phone-A' },
    });
    expect(devices).toHaveLength(2);
    expect(devices.filter((t) => !t.revokedAt)).toHaveLength(1);
  });

  it('rejects foreign or mismatched refresh tokens and only logs out the current session', async () => {
    const accountA = account('logout');
    const first = await api.auth.register(accountA);
    const otherDevice = await api.auth.login(accountA);
    const foreign = await api.auth.register(account('foreign'));
    const logout = (refreshToken: string) =>
      post('logout')
        .set('Authorization', 'Bearer ' + first.accessToken)
        .send({ refreshToken });
    await logout(foreign.refreshToken).expect(401);
    await logout(otherDevice.refreshToken).expect(401);
    const loggedOut = await logout(first.refreshToken).expect(200);
    expect(loggedOut.body.data.revoked).toBe(true);
    await who(first.accessToken).expect(401);
    await post('refresh').send({ refreshToken: first.refreshToken }).expect(401);
    await who(otherDevice.accessToken).expect(200);
    await who(foreign.accessToken).expect(200);
  });

  it('rejects expired sessions even when the signed JWT has not expired yet', async () => {
    const user = await api.auth.register(account('expire'));
    await api.prisma.refreshToken.updateMany({
      where: { userId: user.user.id },
      data: { expiresAt: new Date(0) },
    });
    await who(user.accessToken).expect(401);
    await post('refresh').send({ refreshToken: user.refreshToken }).expect(401);
  });

  it('limits repeated login attempts and emits the rate limit envelope and retry header', async () => {
    // Fresh app so previous tests do not contribute to the count.
    const isolated = createTestApi();
    try {
      const login = () => request(isolated.app).post('/api/v1/auth/login').send({});
      for (let i = 0; i < 10; i++) await login().expect(400);
      const limited = await login().expect(429);
      expect(limited.body.error.code).toBe('RATE_LIMITED');
      expect(Number(limited.headers['retry-after'])).toBeGreaterThan(0);
    } finally {
      await isolated.close();
    }
  });
});
