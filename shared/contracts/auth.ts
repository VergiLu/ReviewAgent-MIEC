import { z } from 'zod';
import {
  idSchema,
  isoDateTimeSchema,
  strongPasswordSchema,
  timeHHmmSchema,
} from './common';

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .email('Invalid email address')
  .max(255);

/** Request body for `POST /api/v1/auth/register`. */
export const registerRequestSchema = z.object({
  email: emailSchema,
  password: strongPasswordSchema,
  displayName: z.string().trim().min(1, 'Display name is required').max(80),
});
export type RegisterRequest = z.infer<typeof registerRequestSchema>;

/** Request body for `POST /api/v1/auth/login`. */
export const loginRequestSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Password is required').max(128),
  deviceId: z.string().trim().min(1).max(128).optional(),
});
export type LoginRequest = z.infer<typeof loginRequestSchema>;

/** Request body for `POST /api/v1/auth/refresh`. */
export const refreshRequestSchema = z.object({
  refreshToken: z.string().trim().min(1, 'Refresh token is required'),
});
export type RefreshRequest = z.infer<typeof refreshRequestSchema>;

/** Request body for `POST /api/v1/auth/logout`. */
export const logoutRequestSchema = z.object({
  refreshToken: z.string().trim().min(1, 'Refresh token is required'),
});
export type LogoutRequest = z.infer<typeof logoutRequestSchema>;

/** Response payload for `POST /api/v1/auth/logout`. */
export const logoutResponseDataSchema = z.object({
  revoked: z.literal(true),
});
export type LogoutResponseData = z.infer<typeof logoutResponseDataSchema>;

/** Public user profile returned by auth endpoints and `GET /api/v1/me`. */
export const userProfileSchema = z.object({
  id: idSchema,
  email: z.string().email(),
  displayName: z.string().min(1),
  dailyHours: z.number().min(0.5).max(16),
  reminderTime: timeHHmmSchema,
  createdAt: isoDateTimeSchema,
});
export type UserProfile = z.infer<typeof userProfileSchema>;

/** Access/refresh JWT pair returned by `POST /api/v1/auth/refresh`. */
export const authTokensSchema = z.object({
  accessToken: z.string().min(1),
  refreshToken: z.string().min(1),
});
export type AuthTokens = z.infer<typeof authTokensSchema>;

/** Response payload for `POST /api/v1/auth/register` and `POST /api/v1/auth/login`. */
export const authResponseDataSchema = authTokensSchema.extend({
  user: userProfileSchema,
});
export type AuthResponseData = z.infer<typeof authResponseDataSchema>;
