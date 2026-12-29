import { createHash, createHmac, randomUUID } from 'node:crypto';
import { Prisma, type PrismaClient } from '@prisma/client';
import type {
  AuthResponseData,
  AuthTokens,
  LoginRequest,
  RegisterRequest,
  UserProfile,
} from '@review-agent/shared';
import bcrypt from 'bcrypt';
import jwt from 'jsonwebtoken';
import type { Env } from '../config/env';
import { HttpError } from '../lib/http';

export type AuthSecrets = Pick<Env, 'JWT_ACCESS_SECRET' | 'JWT_REFRESH_SECRET' | 'PASSWORD_PEPPER'>;
export interface Session {
  userId: string;
  sessionId: string;
}

const PROFILE = {
  id: true,
  email: true,
  displayName: true,
  dailyHours: true,
  reminderTime: true,
  createdAt: true,
} satisfies Prisma.UserSelect;
const COST = 12;
const ACCESS_SECONDS = 15 * 60;
const REFRESH_SECONDS = 7 * 24 * 60 * 60;
const ISSUER = 'review-agent';
const invalidRefresh = () =>
  new HttpError(401, 'REFRESH_TOKEN_INVALID', 'Invalid or expired refresh token');
const unauthorized = () => new HttpError(401, 'UNAUTHORIZED', 'Invalid or expired access token');
const digest = (token: string) => createHash('sha256').update(token).digest('hex');

function profile(row: Prisma.UserGetPayload<{ select: typeof PROFILE }>): UserProfile {
  const { id, email, displayName, dailyHours, reminderTime, createdAt } = row;
  return { id, email, displayName, dailyHours, reminderTime, createdAt: createdAt.toISOString() };
}

function verify(token: string, kind: 'access' | 'refresh', secret: string): Session {
  try {
    const claims = jwt.verify(token, secret, {
      algorithms: ['HS256'],
      issuer: ISSUER,
      audience: kind,
    });
    if (
      typeof claims !== 'string' &&
      typeof claims.sub === 'string' &&
      claims.sub &&
      typeof claims.jti === 'string' &&
      claims.jti &&
      typeof claims.exp === 'number'
    ) {
      return { userId: claims.sub, sessionId: claims.jti };
    }
  } catch {
    // Invalid signature, wrong token class and expiry have the same public error.
  }
  throw kind === 'access' ? unauthorized() : invalidRefresh();
}

export class AuthService {
  private readonly dummyHash = bcrypt.hash(randomUUID(), COST);

  constructor(
    private readonly prisma: PrismaClient,
    private readonly secrets: AuthSecrets,
  ) {}

  // Encode all 8–128 characters (including UTF-8) without bcrypt's 72-byte truncation.
  private passwordInput(password: string): string {
    return createHmac('sha384', this.secrets.PASSWORD_PEPPER).update(password).digest('base64');
  }

  private async issue(
    db: Prisma.TransactionClient,
    userId: string,
    deviceId?: string | null,
  ): Promise<AuthTokens> {
    const id = randomUUID();
    const iat = Math.floor(Date.now() / 1000);
    const options = { subject: userId, jwtid: id, issuer: ISSUER, algorithm: 'HS256' } as const;
    const accessToken = jwt.sign({ iat }, this.secrets.JWT_ACCESS_SECRET, {
      ...options,
      audience: 'access',
      expiresIn: ACCESS_SECONDS,
    });
    const refreshToken = jwt.sign({ iat }, this.secrets.JWT_REFRESH_SECRET, {
      ...options,
      audience: 'refresh',
      expiresIn: REFRESH_SECONDS,
    });
    await db.refreshToken.create({
      data: {
        id,
        userId,
        tokenHash: digest(refreshToken),
        deviceId,
        expiresAt: new Date((iat + REFRESH_SECONDS) * 1000),
      },
    });
    return { accessToken, refreshToken };
  }

  async register(input: RegisterRequest): Promise<AuthResponseData> {
    const passwordHash = await bcrypt.hash(this.passwordInput(input.password), COST);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const user = await tx.user.create({
          data: { email: input.email, displayName: input.displayName, passwordHash },
          select: PROFILE,
        });
        return { user: profile(user), ...(await this.issue(tx, user.id)) };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        throw new HttpError(409, 'EMAIL_TAKEN', 'Email address already registered');
      }
      throw error;
    }
  }

  async login(input: LoginRequest): Promise<AuthResponseData> {
    const user = await this.prisma.user.findUnique({
      where: { email: input.email },
      select: { ...PROFILE, passwordHash: true },
    });
    const match = await bcrypt.compare(
      this.passwordInput(input.password),
      user?.passwordHash ?? (await this.dummyHash),
    );
    if (!user || !match) {
      throw new HttpError(401, 'INVALID_CREDENTIALS', 'Invalid email or password');
    }
    return { user: profile(user), ...(await this.issue(this.prisma, user.id, input.deviceId)) };
  }

  async authenticate(token: string): Promise<Session> {
    const session = verify(token, 'access', this.secrets.JWT_ACCESS_SECRET);
    const active = await this.prisma.refreshToken.findFirst({
      where: {
        id: session.sessionId,
        userId: session.userId,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    });
    if (!active) throw unauthorized();
    return session;
  }

  private async revoke(db: Prisma.TransactionClient, session: Session, token: string) {
    const now = new Date();
    // One conditional UPDATE claims the session even if two refresh requests race.
    const [revoked] = await db.refreshToken.updateManyAndReturn({
      where: {
        id: session.sessionId,
        userId: session.userId,
        tokenHash: digest(token),
        revokedAt: null,
        expiresAt: { gt: now },
      },
      data: { revokedAt: now },
      select: { deviceId: true },
    });
    if (!revoked) throw invalidRefresh();
    return revoked;
  }

  async refresh(token: string): Promise<AuthTokens> {
    const session = verify(token, 'refresh', this.secrets.JWT_REFRESH_SECRET);
    return this.prisma.$transaction(async (tx) => {
      const { deviceId } = await this.revoke(tx, session, token);
      return this.issue(tx, session.userId, deviceId);
    });
  }

  async logout(session: Session, token: string): Promise<void> {
    const presented = verify(token, 'refresh', this.secrets.JWT_REFRESH_SECRET);
    if (presented.userId !== session.userId || presented.sessionId !== session.sessionId) {
      throw invalidRefresh();
    }
    await this.revoke(this.prisma, session, token);
  }

  async me(userId: string): Promise<UserProfile> {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: PROFILE });
    if (!user) throw unauthorized();
    return profile(user);
  }
}
