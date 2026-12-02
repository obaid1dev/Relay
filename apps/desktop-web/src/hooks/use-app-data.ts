import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { AppSettings } from "@relay/shared";
import { api, type BootstrapResponse } from "../lib/api";

export const queryKeys = {
  bootstrap: ["bootstrap"] as const,
  projects: ["projects"] as const,
  project: (id: string) => ["project", id] as const,
  sessions: ["sessions"] as const,
  browserStatus: ["browser-status"] as const,
  activity: (filters: Record<string, unknown>) => ["activity", filters] as const,
  stats: ["stats"] as const,
  settings: ["settings"] as const,
  clients: ["clients"] as const,
  logs: (id: string) => ["logs", id] as const,
};

export function useBootstrap() {
  return useQuery({
    queryKey: queryKeys.bootstrap,
    queryFn: api.bootstrap,
    refetchInterval: 10_000,
    staleTime: 4_000,
  });
}

export function useProjects() {
  return useQuery({
    queryKey: queryKeys.projects,
    queryFn: api.projects.list,
    refetchInterval: 6_000,
  });
}

export function useProject(id: string | undefined) {
  return useQuery({
    queryKey: queryKeys.project(id ?? "none"),
    queryFn: () => api.projects.get(id!),
    enabled: Boolean(id),
    refetchInterval: 4_000,
  });
}

export function useSessions() {
  return useQuery({
    queryKey: queryKeys.sessions,
    queryFn: api.sessions.list,
    refetchInterval: 8_000,
  });
}

export function useBrowserStatus() {
  return useQuery({
    queryKey: queryKeys.browserStatus,
    queryFn: api.sessions.status,
    refetchInterval: 15_000,
    staleTime: 5_000,
  });
}

export function useSettings() {
  return useQuery({
    queryKey: queryKeys.settings,
    queryFn: api.settings.get,
  });
}

export function useClients() {
  return useQuery({
    queryKey: queryKeys.clients,
    queryFn: api.clients,
    staleTime: 60_000,
  });
}

export function useUpdateSettings() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (patch: Partial<AppSettings>) => api.settings.update(patch),
    onSuccess: ({ settings }) => {
      queryClient.setQueryData(queryKeys.settings, { settings });
      queryClient.setQueryData<BootstrapResponse>(queryKeys.bootstrap, (current) =>
        current ? { ...current, settings } : current,
      );
    },
  });
}

export function useInvalidateAll() {
  const queryClient = useQueryClient();
  return () => {
    void queryClient.invalidateQueries();
  };
}
