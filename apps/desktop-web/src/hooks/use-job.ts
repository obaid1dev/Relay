import { useQuery } from "@tanstack/react-query";
import type { Job } from "@relay/shared";
import { api } from "../lib/api";

export function useJob(jobId: string | null | undefined) {
  return useQuery({
    queryKey: ["job", jobId],
    queryFn: () => api.jobs.get(jobId!),
    enabled: Boolean(jobId),
    refetchInterval: (query) => {
      const job = query.state.data?.job;
      return job && job.status === "running" ? 500 : false;
    },
    staleTime: 0,
  });
}

export function jobResult<T>(job: Job | undefined): T | undefined {
  if (!job || job.status !== "succeeded") return undefined;
  return job.result as T | undefined;
}
