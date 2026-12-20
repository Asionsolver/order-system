import { NextResponse } from "next/server";
import { ZodError } from "zod";

export class AppError extends Error {
  public readonly code: string;
  public readonly statusCode: number;
  public readonly details?: Record<string, unknown>;
  public readonly headers?: Record<string, string>;

  constructor(
    code: string,
    statusCode: number,
    message: string,
    details?: Record<string, unknown>,
    headers?: Record<string, string>,
  ) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = statusCode;
    this.details = details;
    this.headers = headers;
  }
}

export function jsonSuccess<T>(
  data: T,
  options?: {
    status?: number;
    meta?: Record<string, unknown>;
    headers?: Record<string, string>;
  },
) {
  return NextResponse.json(
    {
      success: true,
      data,
      ...(options?.meta ? { meta: options.meta } : {}),
    },
    {
      status: options?.status ?? 200,
      headers: {
        "Cache-Control": "no-store",
        ...(options?.headers ?? {}),
      },
    },
  );
}

export function jsonError(
  error: unknown,
  extraHeaders?: Record<string, string>,
) {
  if (error instanceof AppError) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: error.code,
          message: error.message,
          ...(error.details ? { details: error.details } : {}),
        },
      },
      {
        status: error.statusCode,
        headers: {
          "Cache-Control": "no-store",
          ...(error.headers ?? {}),
          ...(extraHeaders ?? {}),
        },
      },
    );
  }

  if (error instanceof ZodError) {
    const fieldErrors: Record<string, string> = {};
    for (const issue of error.issues) {
      const key = issue.path.join(".") || "request";
      if (!fieldErrors[key]) {
        fieldErrors[key] = issue.message;
      }
    }

    return NextResponse.json(
      {
        success: false,
        error: {
          code: "VALIDATION_ERROR",
          message:
            Object.values(fieldErrors)[0] ??
            "Request validation failed. Check your input fields.",
          details: { fieldErrors },
        },
      },
      {
        status: 400,
        headers: {
          "Cache-Control": "no-store",
          ...(extraHeaders ?? {}),
        },
      },
    );
  }

  if (
    error instanceof Error &&
    error.message.startsWith("DATABASE_NOT_CONFIGURED")
  ) {
    return NextResponse.json(
      {
        success: false,
        error: {
          code: "DATABASE_NOT_CONFIGURED",
          message:
            "Supabase PostgreSQL is not configured yet. Add DATABASE_URL to .env.local or Vercel Environment Variables.",
        },
      },
      {
        status: 503,
        headers: {
          "Cache-Control": "no-store",
          ...(extraHeaders ?? {}),
        },
      },
    );
  }

  console.error("[API Error]", error);

  return NextResponse.json(
    {
      success: false,
      error: {
        code: "INTERNAL_SERVER_ERROR",
        message:
          "An unexpected server error occurred while processing the request.",
      },
    },
    {
      status: 500,
      headers: {
        "Cache-Control": "no-store",
        ...(extraHeaders ?? {}),
      },
    },
  );
}
