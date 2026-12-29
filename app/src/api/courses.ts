import {
  courseDetailDataSchema,
  courseListDataSchema,
  courseSummarySchema,
  createCourseRequestSchema,
  updateCourseRequestSchema,
  type CreateCourseRequest,
  type UpdateCourseRequest,
} from '@review-agent/shared';
import { z } from 'zod';
import { apiClient, validateInput } from './apiClient';

const coursePath = (id: string) => `/courses/${encodeURIComponent(id)}`;

export const courseApi = {
  async list(signal?: AbortSignal) {
    const data = await apiClient.request('/courses', courseListDataSchema, { signal });
    return data.courses;
  },

  get(id: string, signal?: AbortSignal) {
    return apiClient.request(coursePath(id), courseDetailDataSchema, { signal });
  },

  async create(input: CreateCourseRequest) {
    return apiClient.request('/courses', courseSummarySchema, {
      method: 'POST',
      body: validateInput(createCourseRequestSchema, input),
    });
  },

  async update({ id, changes }: { id: string; changes: UpdateCourseRequest }) {
    return apiClient.request(coursePath(id), courseSummarySchema, {
      method: 'PATCH',
      body: validateInput(updateCourseRequestSchema, changes),
    });
  },

  delete(id: string) {
    return apiClient.request(coursePath(id), z.void(), { method: 'DELETE' });
  },
};
