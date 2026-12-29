import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ApiError } from '../api/apiClient';
import { courseApi } from '../api/courses';
import { useSession } from './session';

const courseKey = (userId?: string) => ['courses', userId] as const;
// Don't leave an offline edit queued to execute after a user switch.
const writeOptions = { networkMode: 'always', retry: false } as const;

function retryRead(count: number, error: Error) {
  return count === 0 && error instanceof ApiError && (error.status === 0 || error.status >= 500);
}

export function useCourses() {
  const { user } = useSession();
  return useQuery({
    queryKey: courseKey(user?.id),
    queryFn: ({ signal }) => courseApi.list(signal),
    enabled: !!user,
    networkMode: 'always',
    retry: retryRead,
  });
}

export function useCourse(id: string) {
  const { user } = useSession();
  return useQuery({
    queryKey: [...courseKey(user?.id), id],
    queryFn: ({ signal }) => courseApi.get(id, signal),
    enabled: !!user && !!id,
    networkMode: 'always',
    retry: retryRead,
  });
}

function useCourseChanges() {
  const queries = useQueryClient();
  const { user } = useSession();
  const key = courseKey(user?.id);
  return {
    invalidate: () => queries.invalidateQueries({ queryKey: key }),
    forget: (id: string) => queries.removeQueries({ queryKey: [...key, id] }),
  };
}

export function useCreateCourse() {
  const { invalidate } = useCourseChanges();
  return useMutation({ ...writeOptions, mutationFn: courseApi.create, onSuccess: invalidate });
}

export function useUpdateCourse() {
  const { invalidate } = useCourseChanges();
  return useMutation({ ...writeOptions, mutationFn: courseApi.update, onSuccess: invalidate });
}

export function useDeleteCourse() {
  const { invalidate, forget } = useCourseChanges();
  return useMutation({
    ...writeOptions,
    mutationFn: courseApi.delete,
    onSuccess: (_, id) => {
      forget(id);
      return invalidate();
    },
  });
}
