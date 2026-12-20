import type { NextRequest } from "next/server";
import { jsonError, jsonSuccess } from "@/lib/api-response";
import { getOrderAttemptStatus } from "@/lib/services/order.service";
import { idempotencyKeyHeaderSchema } from "@/lib/validators/order";

export const dynamic = "force-dynamic";

export async function GET(request: NextRequest) {
  try {
    const rawKey =
      request.nextUrl.searchParams.get("key") ??
      request.headers.get("idempotency-key") ??
      undefined;

    const idempotencyKey = idempotencyKeyHeaderSchema.parse(rawKey);
    const status = await getOrderAttemptStatus(idempotencyKey);

    return jsonSuccess(status, {
      headers: {
        "X-Idempotency-Key": idempotencyKey,
      },
    });
  } catch (error) {
    return jsonError(error);
  }
}
