"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  type CreateOrderInput,
  normalizeBdPhone,
  type PlaceOrderResult,
} from "@/lib/validators/order";

const STORAGE_KEY = "active_order_attempt_v1";

interface StoredAttempt {
  key: string;
  fingerprint: string;
}

export type OrderPhase =
  | "idle"
  | "submitting"
  | "awaiting_inflight"
  | "confirmed"
  | "error";

function buildDraftFingerprint(draft: {
  productSlug: string;
  size: string;
  quantity: number;
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
}): string {
  return [
    draft.productSlug.trim().toLowerCase(),
    draft.size.trim(),
    String(draft.quantity),
    draft.customerName.trim().toLowerCase().replace(/\s+/g, " "),
    normalizeBdPhone(draft.customerPhone),
    draft.shippingAddress.trim().toLowerCase().replace(/\s+/g, " "),
  ].join("|");
}

function generateUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `idem-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;
}

function readStoredAttempt(): StoredAttempt | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredAttempt>;
    if (typeof parsed.key === "string" && typeof parsed.fingerprint === "string") {
      return { key: parsed.key, fingerprint: parsed.fingerprint };
    }
    return null;
  } catch {
    return null;
  }
}

function writeStoredAttempt(attempt: StoredAttempt | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!attempt) {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(attempt));
    }
  } catch {
    // Ignore sessionStorage errors in restricted/private browsing
  }
}

export function useIdempotentOrder(params: {
  draft: Omit<CreateOrderInput, "confirmRepeatOrder">;
  simulatedLatencyMs: number;
  onOrderResolved?: (result: PlaceOrderResult) => Promise<void> | void;
}) {
  const { draft, simulatedLatencyMs, onOrderResolved } = params;

  // Synchronous ref guard prevents rapid double-clicks before React re-renders
  const inFlightRef = useRef<boolean>(false);

  const [phase, setPhase] = useState<OrderPhase>("idle");
  const [activeKey, setActiveKey] = useState<string>("");
  const [blockedClientClicks, setBlockedClientClicks] = useState<number>(0);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [lastResult, setLastResult] = useState<PlaceOrderResult | null>(null);
  const [allowImmediateRepeat, setAllowImmediateRepeat] = useState<boolean>(false);

  const draftFingerprint = useMemo(
    () => buildDraftFingerprint(draft),
    [draft],
  );

  useEffect(() => {
    if (
      phase === "submitting" ||
      phase === "awaiting_inflight" ||
      phase === "confirmed"
    ) {
      return;
    }

    const stored = readStoredAttempt();
    if (stored && stored.fingerprint === draftFingerprint) {
      setActiveKey(stored.key);
      return;
    }

    const freshKey = generateUuid();
    setActiveKey(freshKey);
    writeStoredAttempt({ key: freshKey, fingerprint: draftFingerprint });
  }, [draftFingerprint, phase]);

  const pollInFlightOrder = useCallback(
    async (keyToPoll: string): Promise<PlaceOrderResult | null> => {
      for (let attempt = 0; attempt < 8; attempt += 1) {
        await new Promise((resolve) => setTimeout(resolve, 600));
        const res = await fetch(
          `/api/orders/status?key=${encodeURIComponent(keyToPoll)}`,
          {
            method: "GET",
            headers: { Accept: "application/json" },
            cache: "no-store",
          },
        );

        if (!res.ok) continue;
        const payload = (await res.json()) as {
          success: boolean;
          data?: {
            attemptStatus: "NOT_FOUND" | "PROCESSING" | "COMPLETED";
            result?: PlaceOrderResult;
          };
        };

        if (
          payload.success &&
          payload.data?.attemptStatus === "COMPLETED" &&
          payload.data.result
        ) {
          return payload.data.result;
        }

        if (payload.success && payload.data?.attemptStatus === "NOT_FOUND") {
          return null;
        }
      }
      return null;
    },
    [],
  );

  const submitOrder = useCallback(
    async (validatedPayload: Omit<CreateOrderInput, "confirmRepeatOrder">) => {
      if (inFlightRef.current) {
        setBlockedClientClicks((prev) => prev + 1);
        return;
      }

      inFlightRef.current = true;
      setErrorMessage(null);
      setFieldErrors({});
      setPhase("submitting");

      const fingerprint = buildDraftFingerprint(validatedPayload);
      const stored = readStoredAttempt();
      const keyForRequest =
        stored && stored.fingerprint === fingerprint
          ? stored.key
          : activeKey || generateUuid();

      setActiveKey(keyForRequest);
      writeStoredAttempt({ key: keyForRequest, fingerprint });

      try {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
          "Idempotency-Key": keyForRequest,
        };

        if (simulatedLatencyMs > 0) {
          headers["X-Simulate-Latency-Ms"] = String(simulatedLatencyMs);
        }

        const response = await fetch("/api/orders", {
          method: "POST",
          headers,
          body: JSON.stringify({
            ...validatedPayload,
            confirmRepeatOrder: allowImmediateRepeat,
          }),
        });

        const json = (await response.json()) as {
          success: boolean;
          data?: PlaceOrderResult;
          error?: {
            code: string;
            message: string;
            details?: { fieldErrors?: Record<string, string> };
          };
        };

        if (response.ok && json.success && json.data) {
          writeStoredAttempt(null);
          setLastResult(json.data);
          setAllowImmediateRepeat(false);
          setPhase("confirmed");
          await onOrderResolved?.(json.data);
          return;
        }

        if (response.status === 409 && json.error?.code === "ORDER_IN_PROGRESS") {
          setPhase("awaiting_inflight");
          const polledResult = await pollInFlightOrder(keyForRequest);
          if (polledResult) {
            writeStoredAttempt(null);
            setLastResult(polledResult);
            setAllowImmediateRepeat(false);
            setPhase("confirmed");
            await onOrderResolved?.(polledResult);
            return;
          }
        }

        if (json.error?.details?.fieldErrors) {
          setFieldErrors(json.error.details.fieldErrors);
        }

        if (response.status === 422) {
          const rotated = generateUuid();
          setActiveKey(rotated);
          writeStoredAttempt({ key: rotated, fingerprint });
        }

        setErrorMessage(
          json.error?.message ??
            "Request failed. You can safely retry without creating a duplicate order.",
        );
        setPhase("error");
      } catch {
        setErrorMessage(
          "Network error. Retry is safe because your Idempotency-Key is preserved.",
        );
        setPhase("error");
      } finally {
        inFlightRef.current = false;
      }
    },
    [
      activeKey,
      allowImmediateRepeat,
      onOrderResolved,
      pollInFlightOrder,
      simulatedLatencyMs,
    ],
  );

  const startFreshOrderIntent = useCallback(() => {
    const freshKey = generateUuid();
    writeStoredAttempt({ key: freshKey, fingerprint: draftFingerprint });
    setActiveKey(freshKey);
    setLastResult(null);
    setErrorMessage(null);
    setFieldErrors({});
    setBlockedClientClicks(0);
    setAllowImmediateRepeat(true);
    setPhase("idle");
  }, [draftFingerprint]);

  const registerBlockedClick = useCallback(() => {
    setBlockedClientClicks((prev) => prev + 1);
  }, []);

  return {
    phase,
    isBusy: phase === "submitting" || phase === "awaiting_inflight",
    activeKey,
    blockedClientClicks,
    errorMessage,
    fieldErrors,
    lastResult,
    submitOrder,
    startFreshOrderIntent,
    registerBlockedClick,
  };
}
