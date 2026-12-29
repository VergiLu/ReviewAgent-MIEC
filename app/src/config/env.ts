const DEFAULT_API_BASE_URL = 'http://localhost:3000/api/v1';

function resolveApiBaseUrl(): string {
  const rawUrl = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!rawUrl) {
    return DEFAULT_API_BASE_URL;
  }

  const normalized = rawUrl.replace(/\/+$/, '');
  return normalized.length > 0 ? normalized : DEFAULT_API_BASE_URL;
}

export const API_BASE_URL: string = resolveApiBaseUrl();
