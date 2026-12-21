import type { NextRequest } from "next/server";
import { AppError, jsonError, jsonSuccess } from "@/lib/api-response";
import {
  getStorefrontSnapshot,
  placeOrderIdempotently,
} from "@/lib/services/order.service";
import {
  attachSessionCookie,
  hashViewerToken,
  isValidSessionToken,
  resolveRequestViewerSession,
  STRIDE_SESSION_COOKIE,
} from "@/lib/session";
import {
  createOrderPayloadSchema,
  idempotencyKeyHeaderSchema,
  simulateLatencyHeaderSchema,
} from "@/lib/validators/order";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get(STRIDE_SESSION_COOKIE)?.value;
    const viewerHash = isValidSessionToken(token)
      ? hashViewerToken(token)
      : null;

    const snapshot = await getStorefrontSnapshot(viewerHash);
    return jsonSuccess(snapshot);
  } catch (error) {
    return jsonError(error);
  }
}

export async function POST(request: NextRequest) {
  try {
    const contentLength = Number.parseInt(
      request.headers.get("content-length") ?? "0",
      10,
    );
    if (contentLength > 16_384) {
      throw new AppError(
        "PAYLOAD_TOO_LARGE",
        413,
        "Request payload exceeds the 16KB maximum limit.",
      );
    }

    const rawIdempotencyKey =
      request.headers.get("idempotency-key") ??
      request.headers.get("x-idempotency-key") ??
      undefined;

    const idempotencyKey = idempotencyKeyHeaderSchema.parse(rawIdempotencyKey);
    const simulateLatencyMs = simulateLatencyHeaderSchema.parse(
      request.headers.get("x-simulate-latency-ms") ?? undefined,
    );

    let rawBody: unknown;
    try {
      rawBody = await request.json();
    } catch {
      throw new AppError(
        "INVALID_JSON_BODY",
        400,
        "Request body must contain valid JSON.",
      );
    }

    const validatedInput = createOrderPayloadSchema.parse(rawBody);
    const { viewerHash, freshTokenToSet } =
      resolveRequestViewerSession(request);

    const { httpStatus, result } = await placeOrderIdempotently({
      idempotencyKey,
      input: validatedInput,
      viewerHash,
      simulateLatencyMs,
    });

    const response = jsonSuccess(result, {
      status: httpStatus,
      headers: {
        "X-Idempotency-Key": idempotencyKey,
        "X-Idempotent-Replayed": result.replayed ? "true" : "false",
        "X-Deduplication-Layer": result.deduplicationLayer,
      },
    });

    return attachSessionCookie(response, freshTokenToSet);
  } catch (error) {
    return jsonError(error);
  }
}
