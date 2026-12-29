import {
  createManualTopicRequestSchema,
  generatePlanResponseDataSchema,
  jobStatusDataSchema,
  materialListDataSchema,
  retryJobResponseDataSchema,
  topicItemSchema,
  topicListDataSchema,
  uploadMaterialResponseDataSchema,
  type CourseDetailData,
  type CreateManualTopicRequest,
  type JobStatusData,
  type MaterialItem,
  type TopicItem,
  type UploadMaterialResponseData,
} from '@review-agent/shared';
import { apiClient, validateInput } from './apiClient';
import { courseApi } from './courses';

export { ApiError as ContentApiError } from './apiClient';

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

export const contentClient: ContentClient = {
  getCourse: courseApi.get,

  async listMaterials(courseId) {
    const data = await apiClient.request(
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
    return apiClient.request(
      `/courses/${encodeURIComponent(courseId)}/materials`,
      uploadMaterialResponseDataSchema,
      { method: 'POST', formData },
    );
  },

  async getJob(jobId) {
    return apiClient.request(`/jobs/${encodeURIComponent(jobId)}`, jobStatusDataSchema);
  },

  async retryJob(jobId) {
    return apiClient.request(
      `/jobs/${encodeURIComponent(jobId)}/retry`,
      retryJobResponseDataSchema,
      {
        method: 'POST',
      },
    );
  },

  async listTopics(courseId) {
    const data = await apiClient.request(
      `/courses/${encodeURIComponent(courseId)}/topics`,
      topicListDataSchema,
    );
    return data.topics;
  },

  async createManualTopic(courseId, input) {
    const body = validateInput(createManualTopicRequestSchema, input);
    return apiClient.request(`/courses/${encodeURIComponent(courseId)}/topics`, topicItemSchema, {
      method: 'POST',
      body,
    });
  },

  async generatePlan(courseId) {
    await apiClient.request('/plans/generate', generatePlanResponseDataSchema, {
      method: 'POST',
      body: courseId ? { courseIds: [courseId] } : {},
    });
  },
};

export function getContentClient(): ContentClient {
  return contentClient;
}
