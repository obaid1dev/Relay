import { describe, expect, it } from "vitest";
import {
  appendJobDetail,
  createJob,
  failJob,
  getJob,
  succeedJob,
  updateStep,
} from "../../apps/backend/src/jobs.js";

describe("jobs", () => {
  it("creates a running job with pending steps", () => {
    const job = createJob("generate", "Generating server", [
      { id: "write", label: "Write files" },
      { id: "install", label: "Install dependencies" },
    ]);

    expect(job.status).toBe("running");
    expect(job.steps.map((step) => step.status)).toEqual(["pending", "pending"]);
    expect(getJob(job.id)?.id).toBe(job.id);
  });

  it("tracks step transitions and details", () => {
    const job = createJob("analyze", "Analyzing", [{ id: "read", label: "Read document" }]);
    updateStep(job.id, "read", { status: "running" });
    appendJobDetail(job.id, "read", "Parsed JSON");
    updateStep(job.id, "read", { status: "done", detail: "Parsed JSON" });

    const updated = getJob(job.id)!;
    expect(updated.steps[0].status).toBe("done");
    expect(updated.steps[0].detail).toBe("Parsed JSON");
    expect(updated.steps[0].startedAt).toBeTruthy();
    expect(updated.steps[0].finishedAt).toBeTruthy();
  });

  it("appends multiple details on separate lines", () => {
    const job = createJob("analyze", "Analyzing", [{ id: "read", label: "Read" }]);
    appendJobDetail(job.id, "read", "first");
    appendJobDetail(job.id, "read", "second");
    expect(getJob(job.id)!.steps[0].detail).toBe("first\nsecond");
  });

  it("marks a job succeeded and completes outstanding steps", () => {
    const job = createJob("generate", "Generating", [{ id: "one", label: "One" }]);
    succeedJob(job.id, { files: 10 });

    const done = getJob(job.id)!;
    expect(done.status).toBe("succeeded");
    expect(done.result).toEqual({ files: 10 });
    expect(done.steps[0].status).toBe("done");
  });

  it("marks a job failed and flags the running step as errored", () => {
    const job = createJob("generate", "Generating", [
      { id: "one", label: "One" },
      { id: "two", label: "Two" },
    ]);
    updateStep(job.id, "one", { status: "running" });
    failJob(job.id, "npm install failed");

    const failed = getJob(job.id)!;
    expect(failed.status).toBe("failed");
    expect(failed.error).toBe("npm install failed");
    expect(failed.steps[0].status).toBe("error");
    expect(failed.steps[1].status).toBe("pending");
  });

  it("returns undefined for unknown jobs", () => {
    expect(getJob("does-not-exist")).toBeUndefined();
  });
});
