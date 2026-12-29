import {
  courseDetailDataSchema,
  createManualTopicRequestSchema,
  jobStatusDataSchema,
  materialListDataSchema,
  retryJobResponseDataSchema,
  topicItemSchema,
  topicListDataSchema,
  uploadMaterialResponseDataSchema,
} from '../../../shared/contracts';
import type {
  ApiErrorCode,
  CourseDetailData,
  CreateManualTopicRequest,
  JobStatusData,
  MaterialItem,
  TopicItem,
  UploadMaterialResponseData,
} from '../../../shared/contracts';

const DEFAULT_API_BASE_URL = 'http://localhost:4000/api/v1';

interface SchemaLike<T> {
  safeParse(input: unknown): { success: true; data: T } | { success: false };
}

/** Error shape normalised from the frozen `{ data, error, meta }` API envelope. */
export class ContentApiError extends Error {
  readonly status: number;
  readonly code: ApiErrorCode;

  constructor(status: number, code: ApiErrorCode, message: string) {
    super(message);
    this.name = 'ContentApiError';
    this.status = status;
    this.code = code;
  }
}

/** A PDF picked by `expo-document-picker` that can be appended to `FormData`. */
export interface PickedPdfFile {
  uri: string;
  name: string;
  size?: number | null;
  mimeType?: string | null;
  file?: unknown;
}

export interface ContentClient {
  getCourse(courseId: string): Promise<CourseDetailData>;
  listMaterials(courseId: string): Promise<MaterialItem[]>;
  uploadMaterial(courseId: string, file: PickedPdfFile): Promise<UploadMaterialResponseData>;
  getJob(jobId: string): Promise<JobStatusData>;
  retryJob(jobId: string): Promise<{ jobId: string; status: 'PENDING' }>;
  listTopics(courseId: string): Promise<TopicItem[]>;
  createManualTopic(courseId: string, input: CreateManualTopicRequest): Promise<TopicItem>;
  generatePlan(courseId?: string): Promise<void>;
}

interface ContentClientConfig {
  baseUrl: string;
  getAccessToken: () => Promise<string | null> | string | null;
}

function resolveBaseUrl(): string {
  const raw = process.env.EXPO_PUBLIC_API_URL?.trim();
  if (!raw) {
    return DEFAULT_API_BASE_URL;
  }
  return raw.replace(/\/+$/, '') || DEFAULT_API_BASE_URL;
}

/**
 * Default configuration reads `EXPO_PUBLIC_API_URL` (falling back to the local server on
 * port 4000). Member B's root layout should call
 * `configureContentApi({ getAccessToken: () => apiClient.getAccessToken() })` once the
 * shared `apiClient` + SecureStore token store lands (Sprint 1.2); screens can then keep
 * using this client or be switched to TanStack Query hooks without UI changes.
 */
let config: ContentClientConfig = {
  baseUrl: resolveBaseUrl(),
  getAccessToken: () => null,
};

export function configureContentApi(next: Partial<ContentClientConfig>): void {
  config = { ...config, ...next };
}

interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH' | 'DELETE';
  body?: unknown;
  formData?: FormData;
}

interface ApiEnvelope {
  data?: unknown;
  error?: { code?: ApiErrorCode; message?: string } | null;
}

async function rawRequest(path: string, options: RequestOptions = {}): Promise<unknown> {
  const token = await config.getAccessToken();
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (token) {
    headers.Authorization = `Bearer ${token}`;
  }

  let body: BodyInit | undefined;
  if (options.formData) {
    // Never set Content-Type manually: the runtime adds the multipart boundary.
    body = options.formData;
  } else if (options.body !== undefined) {
    headers['Content-Type'] = 'application/json';
    body = JSON.stringify(options.body);
  }

  let response: Response;
  try {
    response = await fetch(`${config.baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body,
    });
  } catch {
    throw new ContentApiError(0, 'INTERNAL_ERROR', 'Network request failed');
  }

  let payload: ApiEnvelope;
  try {
    payload = (await response.json()) as ApiEnvelope;
  } catch {
    throw new ContentApiError(
      response.status,
      'INTERNAL_ERROR',
      `Unexpected response (HTTP ${response.status})`,
    );
  }

  if (!response.ok || payload.error) {
    throw new ContentApiError(
      response.status,
      payload.error?.code ?? 'INTERNAL_ERROR',
      payload.error?.message ?? `Request failed (HTTP ${response.status})`,
    );
  }

  return payload.data;
}

async function request<T>(
  path: string,
  schema: SchemaLike<T>,
  options: RequestOptions = {},
): Promise<T> {
  const data = await rawRequest(path, options);
  const parsed = schema.safeParse(data);
  if (!parsed.success) {
    throw new ContentApiError(200, 'INTERNAL_ERROR', 'Unexpected response payload');
  }
  return parsed.data;
}

export const contentClient: ContentClient = {
  async getCourse(courseId) {
    return request(`/courses/${encodeURIComponent(courseId)}`, courseDetailDataSchema);
  },

  async listMaterials(courseId) {
    const data = await request(
      `/courses/${encodeURIComponent(courseId)}/materials`,
      materialListDataSchema,
    );
    return data.materials;
  },

  async uploadMaterial(courseId, file) {
    const formData = new FormData();
    if (file.file) {
      formData.append('file', file.file as Blob, file.name);
    } else {
      // React Native FormData accepts `{ uri, name, type }` file descriptors.
      formData.append('file', {
        uri: file.uri,
        name: file.name,
        type: file.mimeType ?? 'application/pdf',
      } as unknown as Blob);
    }
    return request(
      `/courses/${encodeURIComponent(courseId)}/materials`,
      uploadMaterialResponseDataSchema,
      { method: 'POST', formData },
    );
  },

  async getJob(jobId) {
    return request(`/jobs/${encodeURIComponent(jobId)}`, jobStatusDataSchema);
  },

  async retryJob(jobId) {
    return request(`/jobs/${encodeURIComponent(jobId)}/retry`, retryJobResponseDataSchema, {
      method: 'POST',
    });
  },

  async listTopics(courseId) {
    const data = await request(
      `/courses/${encodeURIComponent(courseId)}/topics`,
      topicListDataSchema,
    );
    return data.topics;
  },

  async createManualTopic(courseId, input) {
    const body = createManualTopicRequestSchema.parse(input);
    return request(`/courses/${encodeURIComponent(courseId)}/topics`, topicItemSchema, {
      method: 'POST',
      body,
    });
  },

  async generatePlan(courseId) {
    await rawRequest('/plans/generate', {
      method: 'POST',
      body: courseId ? { courseIds: [courseId] } : {},
    });
  },
};

export function getContentClient(): ContentClient {
  return contentClient;
}
