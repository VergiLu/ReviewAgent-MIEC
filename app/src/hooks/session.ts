import { useEffect } from 'react';
import { useMutation, useQuery, type QueryClient } from '@tanstack/react-query';
import type { LoginRequest, RegisterRequest } from '@review-agent/shared';
import { apiClient, type ApiClient } from '../api/apiClient';

const sessionKey = ['session'] as const;

export function bindSessionCache(queries: QueryClient, client: ApiClient = apiClient) {
  return client.onSessionChange((user) => {
    // Keep the session observer mounted, but never carry protected data across users.
    void queries.cancelQueries({ queryKey: sessionKey, exact: true });
    queries.removeQueries({ predicate: ({ queryKey }) => queryKey[0] !== sessionKey[0] });
    queries.getMutationCache().clear();
    queries.setQueryData(sessionKey, user);
  });
}

export function useSession(queries?: QueryClient) {
  const { data, isPending, isError, refetch } = useQuery(
    {
      queryKey: sessionKey,
      queryFn: () => apiClient.restore(),
      retry: false,
      retryOnMount: false,
      staleTime: Infinity,
      gcTime: Infinity,
      networkMode: 'always',
    },
    queries,
  );
  const status = isPending ? 'loading' : isError ? 'offline' : data ? 'authenticated' : 'anonymous';
  return { status, user: data ?? null, retry: () => void refetch() } as const;
}

/** Call once in the root layout after constructing the QueryClient. */
export function useSessionBootstrap(queries: QueryClient) {
  useEffect(() => bindSessionCache(queries), [queries]);
  return useSession(queries);
}

const authOptions = { retry: false, networkMode: 'always', gcTime: 0 } as const;

export function useLogin() {
  return useMutation({
    ...authOptions,
    mutationFn: (input: LoginRequest) => apiClient.login(input),
  });
}

export function useRegister() {
  return useMutation({
    ...authOptions,
    mutationFn: (input: RegisterRequest) => apiClient.register(input),
  });
}

export function useLogout() {
  return useMutation({ ...authOptions, mutationFn: () => apiClient.logout() });
}
