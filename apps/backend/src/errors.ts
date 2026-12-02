import type { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { BrowserSessionError } from "@relay/website-analyzer";

export class AppError extends Error {
  status: number;
  code: string;
  details?: unknown;
  constructor(message: string, status = 400, code = "bad_request", details?: unknown) {
    super(message);
    this.name = "AppError";
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

export function asyncHandler(
  handler: (req: Request, res: Response, next: NextFunction) => Promise<unknown>,
) {
  return (req: Request, res: Response, next: NextFunction) => {
    Promise.resolve(handler(req, res, next)).catch(next);
  };
}

export function errorMiddleware(error: unknown, _req: Request, res: Response, _next: NextFunction): void {
  if (res.headersSent) return;

  if (error instanceof ZodError) {
    res.status(422).json({
      error: {
        code: "validation_failed",
        message: "Some fields need attention.",
        details: error.issues.map((issue) => ({
          path: issue.path.join("."),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (error instanceof AppError) {
    res.status(error.status).json({
      error: { code: error.code, message: error.message, details: error.details },
    });
    return;
  }

  if (error instanceof BrowserSessionError) {
    res.status(409).json({
      error: { code: error.code, message: error.message },
    });
    return;
  }

  const message = error instanceof Error ? error.message : "Something went wrong.";
  console.error("[relay] Unhandled API error:", message);
  res.status(500).json({
    error: {
      code: "internal_error",
      message: "Relay hit an unexpected error. Check the backend terminal for technical details.",
    },
  });
}
