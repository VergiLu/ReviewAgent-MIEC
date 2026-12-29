import assert from 'node:assert/strict';
import { test } from 'node:test';
import { QueryClient } from '@tanstack/react-query';
import { userProfileSchema, type ApiErrorCode } from '@review-agent/shared';
import { z } from 'zod';
import { ApiClient, ApiError, apiClient } from '../src/api/apiClient';
import { ContentApiError, contentClient } from '../src/api/contentClient';
import { courseApi } from '../src/api/courses';
import { bindSessionCache } from '../src/hooks/session';

const baseUrl = 'https://review.test/api/v1';
const meta = { requestId: 'req_1', timestamp: '2026-12-29T04:00:00.000Z', demoMode: false };
const login = { email: 'user@example.test', password: 'TestOnly1' };
const user = {
  id: 'u1',
  email: login.email,
  displayName: 'Alice',
  dailyHours: 3,
  reminderTime: '09:00',
  createdAt: meta.timestamp,
};
const initial = { accessToken: 'first', refreshToken: 'r1' };
const rotated = { accessToken: 'second', refreshToken: 'r2' };

function ok(data: unknown, status = 200) {
  return Response.json({ data, error: null, meta }, { status });
}

function error(code: ApiErrorCode, status = 401) {
  return Response.json({ data: null, error: { code, message: code }, meta }, { status });
}

function storage(value: string | null = null) {
  return {
    async read() {
      return value;
    },
    async write(next: string) {
      value = next;
    },
    async clear() {
      value = null;
    },
  };
}

function defer() {
  let release!: () => void;
  const waiting = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { waiting, release };
}

function authorization(options?: RequestInit) {
  return new Headers(options?.headers).get('authorization');
}

test('register normalizes fields and stores only the token pair scoped to the API', async () => {
  const saved = storage();
  let sent: RequestInit | undefined;
  const client = new ApiClient(baseUrl, saved, async (_, options) => {
    sent = options;
    return ok({ user, ...initial }, 201);
  });
  const profile = await client.register({
    ...login,
    email: '  USER@example.test ',
    displayName: ' Alice ',
  });
  assert.deepEqual(profile, user);
  assert.equal(authorization(sent), null);
  assert.deepEqual(JSON.parse(String(sent?.body)), { ...login, displayName: user.displayName });
  assert.deepEqual(JSON.parse(String(await saved.read())), { baseUrl, ...initial });
});

test('invalid login, duplicate signup and failed local validation never cause refresh', async () => {
  const calls: string[] = [];
  const client = new ApiClient(baseUrl, storage(), async (url) => {
    calls.push(String(url));
    return String(url).endsWith('/login')
      ? error('INVALID_CREDENTIALS')
      : error('EMAIL_TAKEN', 409);
  });
  await assert.rejects(client.login(login), { code: 'INVALID_CREDENTIALS', status: 401 });
  await assert.rejects(client.register({ ...login, displayName: 'Alice' }), {
    code: 'EMAIL_TAKEN',
    status: 409,
  });
  await assert.rejects(client.register({ ...login, displayName: 'Alice', password: 'abc12345' }), {
    code: 'VALIDATION_ERROR',
    status: 400,
  });
  await assert.rejects(client.request('/me', userProfileSchema), { code: 'UNAUTHORIZED' });
  assert.deepEqual(calls, [baseUrl + '/auth/login', baseUrl + '/auth/register']);
});

test('a cold start loads /me and persists both rotated tokens for the next restart', async () => {
  const saved = storage(JSON.stringify({ baseUrl, ...initial }));
  const calls: unknown[] = [];
  const fetcher: typeof fetch = async (url, opts) => {
    const auth = authorization(opts);
    calls.push([String(url).slice(baseUrl.length), auth, opts?.body]);
    if (String(url).endsWith('/auth/refresh')) return ok(rotated);
    return auth === 'Bearer first' ? error('UNAUTHORIZED') : ok(user);
  };
  assert.deepEqual(await new ApiClient(baseUrl, saved, fetcher).restore(), user);
  assert.deepEqual(JSON.parse(String(await saved.read())), { baseUrl, ...rotated });
  assert.deepEqual(await new ApiClient(baseUrl, saved, fetcher).restore(), user);
  assert.deepEqual(calls, [
    ['/me', 'Bearer first', undefined],
    ['/auth/refresh', null, '{"refreshToken":"r1"}'],
    ['/me', 'Bearer second', undefined],
    ['/me', 'Bearer second', undefined],
  ]);
});

test('concurrent requests join one refresh, including 401s arriving after rotation', async () => {
  const slow = defer();
  const refresh = defer();
  const started = defer();
  let rotations = 0;
  const client = new ApiClient(baseUrl, storage(), async (url, options) => {
    if (String(url).endsWith('/login')) return ok({ user, ...initial });
    if (String(url).endsWith('/refresh')) {
      rotations++;
      started.release();
      await refresh.waiting;
      return ok(rotated);
    }
    if (authorization(options) === 'Bearer first') {
      if (String(url).endsWith('/slow')) await slow.waiting;
      return error('UNAUTHORIZED');
    }
    return ok(authorization(options));
  });
  await client.login(login);
  const fast = client.request('/fast', z.string());
  const delayed = client.request('/slow', z.string());
  const other = client.request('/other', z.string());
  await started.waiting;
  const during = client.request('/during', z.string());
  refresh.release();
  await fast;
  slow.release();
  assert.deepEqual(
    await Promise.all([fast, other, during, delayed]),
    Array(4).fill('Bearer second'),
  );
  assert.equal(rotations, 1);
});

test('an expired refresh clears tokens, current user, protected queries and mutation cache', async () => {
  const saved = storage();
  const queries = new QueryClient();
  const client = new ApiClient(baseUrl, saved, async (url) => {
    if (String(url).endsWith('/login')) return ok({ user, ...initial });
    return String(url).endsWith('/refresh')
      ? error('REFRESH_TOKEN_INVALID')
      : error('UNAUTHORIZED');
  });
  const detach = bindSessionCache(queries, client);
  await client.login(login);
  assert.deepEqual(queries.getQueryData(['session']), user);
  queries.setQueryData(['courses', user.id], [{ id: 'old' }]);
  queries.getMutationCache().build(queries, { mutationKey: ['courses'] });
  await assert.rejects(client.request('/me', userProfileSchema), { status: 401 });
  assert.equal(await saved.read(), null);
  assert.equal(queries.getQueryData(['session']), null);
  assert.equal(queries.getQueryData(['courses', user.id]), undefined);
  assert.equal(queries.getMutationCache().getAll().length, 0);
  detach();
  queries.clear();
});

test('a second 401 stops after exactly one retry and requires sign-in', async () => {
  const saved = storage(JSON.stringify({ baseUrl, ...initial }));
  const calls: string[] = [];
  const client = new ApiClient(baseUrl, saved, async (url) => {
    calls.push(String(url).slice(baseUrl.length));
    return String(url).endsWith('/refresh') ? ok(rotated) : error('UNAUTHORIZED');
  });
  assert.equal(await client.restore(), null);
  assert.deepEqual(calls, ['/me', '/auth/refresh', '/me']);
  assert.equal(await saved.read(), null);
});

test('offline restore is retryable without discarding credentials', async () => {
  const raw = JSON.stringify({ baseUrl, ...initial });
  const saved = storage(raw);
  let online = false;
  const client = new ApiClient(baseUrl, saved, async () => {
    if (!online) throw new Error('offline');
    return ok(user);
  });
  await assert.rejects(client.restore(), { status: 0 });
  assert.equal(await saved.read(), raw);
  online = true;
  assert.deepEqual(await client.restore(), user);
});

test('a throttled refresh does not destroy the session or resend the protected write', async () => {
  const raw = JSON.stringify({ baseUrl, ...initial });
  const saved = storage(raw);
  let writes = 0;
  const client = new ApiClient(baseUrl, saved, async (url) => {
    if (String(url).endsWith('/me')) return ok(user);
    if (String(url).endsWith('/refresh')) return error('RATE_LIMITED', 429);
    writes++;
    return error('UNAUTHORIZED');
  });
  await client.restore();
  await assert.rejects(client.request('/courses', z.unknown(), { method: 'POST' }), {
    code: 'RATE_LIMITED',
    status: 429,
  });
  assert.equal(writes, 1);
  assert.equal(await saved.read(), raw);
});

test('failed secure storage cannot leave a partial authenticated session', async () => {
  const saved = storage();
  saved.write = async () => {
    throw new Error('device locked');
  };
  const client = new ApiClient(baseUrl, saved, async () => ok({ user, ...initial }));
  await assert.rejects(client.login(login), { code: 'INTERNAL_ERROR' });
  await assert.rejects(client.request('/me', userProfileSchema), { status: 401 });
  assert.equal(await saved.read(), null);
});

test('a malformed successful response is rejected before its credentials or data reach the UI', async () => {
  const saved = storage();
  const client = new ApiClient(baseUrl, saved, async () => ok({ ...initial, user: { id: 'u1' } }));
  await assert.rejects(client.login(login), { code: 'INTERNAL_ERROR' });
  assert.equal(await saved.read(), null);
});

test('corrupt storage or a changed server URL cannot send credentials to another endpoint', async () => {
  for (const raw of [
    '{',
    '{}',
    JSON.stringify({ baseUrl: 'https://elsewhere.test', ...initial }),
  ]) {
    let calls = 0;
    const saved = storage(raw);
    const client = new ApiClient(baseUrl, saved, async () => {
      calls++;
      return ok(user);
    });
    assert.equal(await client.restore(), null);
    assert.equal(calls, 0);
    assert.equal(await saved.read(), null);
  }
});

test('logout retries with the rotated refresh token, then clears storage', async () => {
  const calls: unknown[] = [];
  const saved = storage();
  const client = new ApiClient(baseUrl, saved, async (url, opts) => {
    if (String(url).endsWith('/login')) return ok({ user, ...initial });
    if (String(url).endsWith('/refresh')) return ok(rotated);
    calls.push([authorization(opts), opts?.body]);
    return calls.length === 1 ? error('UNAUTHORIZED') : ok({ revoked: true });
  });
  await client.login(login);
  await client.logout();
  assert.deepEqual(calls, [
    ['Bearer first', '{"refreshToken":"r1"}'],
    ['Bearer second', '{"refreshToken":"r2"}'],
  ]);
  assert.equal(await saved.read(), null);
});

test('logout still clears the device offline, and a late login cannot restore signed-out state', async () => {
  const saved = storage();
  const slow = defer();
  const client = new ApiClient(baseUrl, saved, async (url) => {
    if (String(url).endsWith('/logout')) throw new Error('offline');
    if (String(url).endsWith('/register')) await slow.waiting;
    return ok({ user, ...initial });
  });
  await client.login(login);
  const register = client.register({ ...login, displayName: 'Alice' });
  await assert.rejects(client.logout(), { status: 0 });
  slow.release();
  await assert.rejects(register, { status: 401 });
  assert.equal(await client.restore(), null);
  assert.equal(await saved.read(), null);
});

test('a late refresh cannot overwrite another login or replay an old request as the new user', async () => {
  const saved = storage();
  const pending = defer();
  const started = defer();
  const next = { accessToken: 'other-user', refreshToken: 'other-refresh' };
  let loads = 0;
  const client = new ApiClient(baseUrl, saved, async (url) => {
    if (String(url).endsWith('/login')) return ok({ user, ...initial });
    if (String(url).endsWith('/register')) return ok({ user: { ...user, id: 'u2' }, ...next });
    if (String(url).endsWith('/refresh')) {
      started.release();
      await pending.waiting;
      return ok(rotated);
    }
    loads++;
    return error('UNAUTHORIZED');
  });
  await client.login(login);
  const request = client.request('/courses', z.unknown());
  await started.waiting;
  await client.register({ ...login, displayName: 'Bob' });
  pending.release();
  await assert.rejects(request, { status: 401 });
  assert.equal(loads, 1);
  assert.deepEqual(JSON.parse(String(await saved.read())), { baseUrl, ...next });
});

test('course writes validate before sending, encode IDs and return typed course summaries', async (t) => {
  const summary = {
    id: 'c/1',
    name: 'Systems',
    examDate: '2028-02-29',
    credits: 2,
    color: '#3B82F6',
    daysUntilExam: 4,
    topicCount: 0,
    materialCount: 0,
    avgMastery: 0,
    createdAt: meta.timestamp,
    updatedAt: meta.timestamp,
  };
  const calls: unknown[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, init: RequestInit) => {
    if (url.endsWith('/login')) return ok({ user, ...initial });
    if (url.endsWith('/logout')) return ok({ revoked: true });
    calls.push([url.slice(url.indexOf('/courses')), init.method, authorization(init), init.body]);
    if (init.method === 'GET') return ok({ courses: [summary] });
    return ok(summary, init.method === 'POST' ? 201 : 200);
  });
  await apiClient.login(login);
  try {
    await assert.rejects(courseApi.create({ name: 'Invalid', examDate: '2027-02-29' }), {
      status: 400,
    });
    await assert.rejects(courseApi.update({ id: summary.id, changes: {} }), { status: 400 });
    assert.deepEqual(
      await courseApi.create({ name: ' Systems ', examDate: summary.examDate }),
      summary,
    );
    assert.deepEqual(await courseApi.list(), [summary]);
    assert.deepEqual(await courseApi.update({ id: summary.id, changes: { credits: 2 } }), summary);
    assert.deepEqual(calls, [
      ['/courses', 'POST', 'Bearer first', '{"name":"Systems","examDate":"2028-02-29"}'],
      ['/courses', 'GET', 'Bearer first', undefined],
      ['/courses/c%2F1', 'PATCH', 'Bearer first', '{"credits":2}'],
    ]);
  } finally {
    await apiClient.logout();
  }
});

test('content uploads, course deletion and errors all use the authenticated transport', async (t) => {
  const uploads: RequestInit[] = [];
  const upload = { materialId: 'm1', jobId: 'j1', status: 'PENDING', pageCount: null };
  const urls: string[] = [];
  t.mock.method(globalThis, 'fetch', async (url: string, options: RequestInit) => {
    urls.push(url);
    if (url.endsWith('/login')) return ok({ user, ...initial });
    if (url.endsWith('/refresh')) return ok(rotated);
    if (url.endsWith('/logout')) return ok({ revoked: true });
    if (url.endsWith('/materials')) {
      uploads.push(options);
      return uploads.length === 1 ? error('UNAUTHORIZED') : ok(upload, 201);
    }
    if (options.method === 'DELETE') return new Response(null, { status: 204 });
    return error('FORBIDDEN', 403);
  });
  await apiClient.login(login);
  try {
    const file = new Blob(['%PDF-1.5'], { type: 'application/pdf' });
    assert.deepEqual(
      await contentClient.uploadMaterial('a/b', { name: 'notes.pdf', uri: 'blob:test', file }),
      upload,
    );
    assert.equal(uploads.length, 2);
    assert.deepEqual(uploads.map(authorization), ['Bearer first', 'Bearer second']);
    for (const request of uploads) {
      assert.equal(new Headers(request.headers).has('content-type'), false);
      assert.ok(request.body instanceof FormData);
      assert.ok(request.body.get('file') instanceof Blob);
    }
    assert.ok(urls[1]?.endsWith('/courses/a%2Fb/materials'));
    assert.equal(await courseApi.delete('c1'), undefined);
    await assert.rejects(
      contentClient.getCourse('other'),
      (err) =>
        err instanceof ContentApiError && err instanceof ApiError && err.code === 'FORBIDDEN',
    );
    assert.equal(urls.filter((url) => url.endsWith('/refresh')).length, 1);
  } finally {
    await apiClient.logout();
  }
});
