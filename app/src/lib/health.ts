import {
  createApiResponseSchema,
  healthResponseDataSchema,
  type ApiResponse,
  type HealthResponseData,
} from '@review-agent/shared';

import { API_BASE_URL } from '@/config/env';

const healthApiResponseSchema = createApiResponseSchema(healthResponseDataSchema);

export interface HealthCheckResult {
  httpStatus: number;
  payload: ApiResponse<HealthResponseData>;
}

export async function fetchApiHealth(): Promise<HealthCheckResult> {
  const response = await fetch(`${API_BASE_URL}/health`, {
    method: 'GET',
    headers: {
      Accept: 'application/json',
    },
  });

  let rawBody: unknown;
  try {
    rawBody = await response.json();
  } catch {
    throw new Error(`Health endpoint returned non-JSON response (HTTP ${response.status})`);
  }

  const parsed = healthApiResponseSchema.safeParse(rawBody);
  if (!parsed.success) {
    throw new Error(`Invalid health response payload (HTTP ${response.status})`);
  }

  return {
    httpStatus: response.status,
    payload: parsed.data,
  };
}
