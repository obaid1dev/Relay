import { randomUUID } from "node:crypto";
import type { Job, JobStep } from "@relay/shared";
import { AppError } from "./errors.js";

const jobs = new Map<string, Job>();

export interface StepDefinition {
  id: string;
  label: string;
}

export function createJob(type: Job["type"], title: string, steps: StepDefinition[]): Job {
  const now = new Date().toISOString();
  const job: Job = {
    id: randomUUID(),
    type,
    title,
    status: "running",
    steps: steps.map<JobStep>((step) => ({ ...step, status: "pending" })),
    createdAt: now,
    updatedAt: now,
  };
  jobs.set(job.id, job);
  prune();
  return job;
}

export function getJob(id: string): Job | undefined {
  return jobs.get(id);
}

export function updateStep(
  jobId: string,
  stepId: string,
  patch: Partial<Pick<JobStep, "status" | "detail">>,
): void {
  const job = jobs.get(jobId);
  if (!job) throw new AppError("That operation is no longer available. Start it again.", 404, "job_not_found");
  const step = job.steps.find((item) => item.id === stepId);
  if (!step) return;
  if (patch.status === "running" && !step.startedAt) step.startedAt = new Date().toISOString();
  if ((patch.status === "done" || patch.status === "error" || patch.status === "skipped") && !step.finishedAt) {
    step.finishedAt = new Date().toISOString();
  }
  Object.assign(step, patch);
  job.updatedAt = new Date().toISOString();
}

export function succeedJob(jobId: string, result: unknown): void {
  const job = jobs.get(jobId);
  if (!job) return;
  job.status = "succeeded";
  job.result = result;
  job.updatedAt = new Date().toISOString();
  for (const step of job.steps) {
    if (step.status === "pending" || step.status === "running") {
      step.status = "done";
      step.finishedAt = new Date().toISOString();
    }
  }
}

export function failJob(jobId: string, error: string): void {
  const job = jobs.get(jobId);
  if (!job) return;
  job.status = "failed";
  job.error = error;
  job.updatedAt = new Date().toISOString();
  const running = job.steps.find((step) => step.status === "running");
  if (running) {
    running.status = "error";
    running.finishedAt = new Date().toISOString();
  }
}

export function appendJobDetail(jobId: string, stepId: string, detail: string): void {
  const job = jobs.get(jobId);
  const step = job?.steps.find((item) => item.id === stepId);
  if (!step) return;
  step.detail = (step.detail ? `${step.detail}\n` : "") + detail;
  if (step.detail.length > 4000) step.detail = step.detail.slice(-4000);
  if (job) job.updatedAt = new Date().toISOString();
}

function prune(): void {
  const all = [...jobs.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  for (const job of all.slice(60)) {
    jobs.delete(job.id);
  }
  const cutoff = Date.now() - 1000 * 60 * 60;
  for (const job of jobs.values()) {
    if (new Date(job.updatedAt).getTime() < cutoff) jobs.delete(job.id);
  }
}
