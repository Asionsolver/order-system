import { createHash, randomBytes } from "node:crypto";

// Sort object keys recursively so identical payloads produce the same hash
export function canonicalStringify(value: unknown): string {
  if (value === null || typeof value !== "object") {
    return JSON.stringify(value);
  }

  if (Array.isArray(value)) {
    return `[${value.map((item) => canonicalStringify(item)).join(",")}]`;
  }

  const record = value as Record<string, unknown>;
  const sortedKeys = Object.keys(record).sort();
  const entries = sortedKeys.map(
    (key) => `${JSON.stringify(key)}:${canonicalStringify(record[key])}`,
  );
  return `{${entries.join(",")}}`;
}

export function sha256Hex(input: string): string {
  return createHash("sha256").update(input, "utf8").digest("hex");
}

export function computeRequestHash(payload: {
  productSlug: string;
  size: string;
  quantity: number;
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
}): string {
  return sha256Hex(
    canonicalStringify({
      productSlug: payload.productSlug.trim().toLowerCase(),
      size: payload.size.trim(),
      quantity: payload.quantity,
      customerName: payload.customerName.trim().replace(/\s+/g, " "),
      customerPhone: payload.customerPhone.trim(),
      shippingAddress: payload.shippingAddress.trim().replace(/\s+/g, " "),
    }),
  );
}

export function computeFingerprintHash(payload: {
  productSlug: string;
  size: string;
  quantity: number;
  customerPhone: string;
  viewerHash?: string | null;
}): string {
  return sha256Hex(
    canonicalStringify({
      productSlug: payload.productSlug.trim().toLowerCase(),
      size: payload.size.trim(),
      quantity: payload.quantity,
      customerPhone: payload.customerPhone.trim(),
      viewerScope: payload.viewerHash ?? "anonymous",
    }),
  );
}

export function generateOrderNumber(): string {
  const timestampPart = Date.now().toString(36).toUpperCase();
  const randomPart = randomBytes(3).toString("hex").toUpperCase();
  return `ORD-${timestampPart}-${randomPart}`;
}

export function maskPhoneNumber(phone: string): string {
  const trimmed = phone.trim();
  if (trimmed.length < 7) return "•••••••";
  return `${trimmed.slice(0, 3)}••••${trimmed.slice(-4)}`;
}

export function maskIdempotencyKey(key: string): string {
  const trimmed = key.trim();
  if (trimmed.length <= 14) return trimmed;
  return `${trimmed.slice(0, 8)}...${trimmed.slice(-4)}`;
}
