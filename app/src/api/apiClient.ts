import {
  authResponseDataSchema,
  authTokensSchema,
  loginRequestSchema,
  logoutResponseDataSchema,
  registerRequestSchema,
  userProfileSchema,
  type AuthTokens,
  type LoginRequest,
  type RegisterRequest,
  type UserProfile,
} from '@review-agent/shared';
import { z } from 'zod';
import { API_BASE_URL } from '../config/env';
import { tokenStorage } from '../store/tokenStorage';
import { ApiError, transport, type RequestOptions } from './transport';

export { ApiError };

interface Session {
  tokens: AuthTokens;
  rotating?: Promise<void>;
}

type SessionListener = (user: UserProfile | null) => void;

const storedPair = authTokensSchema.extend({ baseUrl: z.string() });
const unauthorized = () => new ApiError(401, 'UNAUTHORIZED', 'Sign in again to continue');
const isUnauthorized = (error: unknown) => error instanceof ApiError && error.status === 401;

export function validateInput<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiError(400, 'VALIDATION_ERROR', 'Invalid request data');
  return result.data;
}

/** Tokens never enter query data, mutation results, or the UI store. */
export class ApiClient {
  private readonly send;
  private current: Session | null = null;
  private revision = 0;
  private storageWrites = Promise.resolve();
  private readonly listeners = new Set<SessionListener>();

  constructor(
    private readonly baseUrl = API_BASE_URL,
    private readonly storage = tokenStorage,
    fetcher: typeof fetch = (...args) => fetch(...args),
  ) {
    this.send = transport(baseUrl, fetcher);
  }

  onSessionChange(listener: SessionListener) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  private assertCurrent(session: Session) {
    if (session !== this.current) throw unauthorized();
  }

  // Serialize writes and deletes: an old, slow SecureStore write must not undo logout.
  private write(tokens: AuthTokens | null) {
    const next = this.storageWrites.then(() =>
      tokens
        ? this.storage.write(JSON.stringify({ baseUrl: this.baseUrl, ...tokens }))
        : this.storage.clear(),
    );
    this.storageWrites = next.catch(() => undefined);
    return next;
  }

  private clear() {
    this.revision++;
    this.current = null;
    const cleared = this.write(null);
    this.listeners.forEach((listener) => listener(null));
    return cleared;
  }

  private async persist(session: Session, tokens: AuthTokens) {
    this.assertCurrent(session);
    try {
      await this.write(tokens);
    } catch {
      if (session === this.current) await this.clear();
      throw new ApiError(0, 'INTERNAL_ERROR', 'Could not save session');
    }
    this.assertCurrent(session);
    session.tokens = tokens;
  }

  /** A transient network failure must not discard a valid saved session. */
  async restore(): Promise<UserProfile | null> {
    if (!this.current) {
      const revision = this.revision;
      await this.storageWrites;
      const raw = await this.storage.read();
      if (revision !== this.revision || !raw) return null;
      let saved: unknown;
      try {
        saved = JSON.parse(raw);
      } catch {
        saved = null;
      }
      const parsed = storedPair.safeParse(saved);
      if (!parsed.success || parsed.data.baseUrl !== this.baseUrl) {
        await this.clear();
        return null;
      }
      this.current ??= { tokens: authTokensSchema.parse(parsed.data) };
    }
    try {
      return await this.request('/me', userProfileSchema);
    } catch (error) {
      if (isUnauthorized(error)) return null;
      throw error;
    }
  }

  private async signIn(path: string, body: LoginRequest | RegisterRequest): Promise<UserProfile> {
    const revision = ++this.revision;
    const { user, ...tokens } = await this.send(path, authResponseDataSchema, {
      method: 'POST',
      body,
    });
    if (revision !== this.revision) throw unauthorized();
    const session = { tokens };
    this.current = session;
    await this.persist(session, tokens);
    this.listeners.forEach((listener) => listener(user));
    return user;
  }

  async login(input: LoginRequest) {
    return this.signIn('/auth/login', validateInput(loginRequestSchema, input));
  }

  async register(input: RegisterRequest) {
    return this.signIn('/auth/register', validateInput(registerRequestSchema, input));
  }

  private async rotate(session: Session): Promise<void> {
    try {
      const tokens = await this.send('/auth/refresh', authTokensSchema, {
        method: 'POST',
        body: { refreshToken: session.tokens.refreshToken },
      });
      await this.persist(session, tokens);
    } catch (error) {
      if (isUnauthorized(error) && session === this.current) {
        await this.clear();
        throw unauthorized();
      }
      throw error;
    } finally {
      session.rotating = undefined;
    }
  }

  private async authenticated<T>(run: (tokens: AuthTokens) => Promise<T>): Promise<T> {
    const session = this.current;
    if (!session) throw unauthorized();
    // Join an in-flight rotation before sending any new request.
    if (session.rotating) await session.rotating;
    this.assertCurrent(session);
    const original = session.tokens;
    try {
      const value = await run(original);
      this.assertCurrent(session);
      return value;
    } catch (error) {
      if (!isUnauthorized(error)) throw error;
      this.assertCurrent(session);
      // A slow 401 may arrive after a different request already rotated this exact pair.
      if (original === session.tokens) {
        session.rotating ??= this.rotate(session);
        await session.rotating;
      }
    }

    this.assertCurrent(session);
    const replacement = session.tokens;
    try {
      const value = await run(replacement);
      this.assertCurrent(session);
      return value;
    } catch (error) {
      if (isUnauthorized(error) && this.current === session && session.tokens === replacement) {
        await this.clear();
      }
      throw error;
    }
  }

  request<T>(path: string, schema: z.ZodType<T>, options: RequestOptions = {}): Promise<T> {
    return this.authenticated(({ accessToken }) => this.send(path, schema, options, accessToken));
  }

  /** Even when the server is unreachable, sign out on this device. */
  async logout(): Promise<void> {
    const session = this.current;
    try {
      if (session) {
        await this.authenticated(({ accessToken, refreshToken }) =>
          this.send(
            '/auth/logout',
            logoutResponseDataSchema,
            {
              method: 'POST',
              body: { refreshToken },
            },
            accessToken,
          ),
        );
      }
    } finally {
      if (session === this.current) await this.clear();
    }
  }
}

export const apiClient = new ApiClient();
