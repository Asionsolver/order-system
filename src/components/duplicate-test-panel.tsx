"use client";

import { ArrowUpRight, Check, Loader2 } from "lucide-react";
import { useState } from "react";
import type { CheckoutDraftState } from "@/components/checkout-form";
import {
  createOrderPayloadSchema,
  type PlaceOrderResult,
} from "@/lib/validators/order";

interface RequestLogEntry {
  requestIndex: number;
  httpStatus: number;
  outcome: "CREATED" | "REPLAYED" | "IN_PROGRESS_BLOCKED" | "ERROR";
  orderNumber: string;
  durationMs: number;
}

interface DuplicateTestPanelProps {
  productSlug: string;
  databaseConnected: boolean;
  simulatedLatencyMs: number;
  onLatencyChange: (latencyMs: number) => void;
  draft: CheckoutDraftState;
  onSimulationComplete: () => Promise<void> | void;
}

function makeUuid(): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return crypto.randomUUID();
  }
  return `sim-${Date.now()}-${Math.random().toString(36).slice(2, 11)}`;
}

export function DuplicateTestPanel({
  productSlug,
  databaseConnected,
  simulatedLatencyMs,
  onLatencyChange,
  draft,
  onSimulationComplete,
}: DuplicateTestPanelProps) {
  const [runningMode, setRunningMode] = useState<
    "same_key" | "distinct_keys" | null
  >(null);
  const [logs, setLogs] = useState<RequestLogEntry[]>([]);
  const [lastModeLabel, setLastModeLabel] = useState<string | null>(null);

  async function runParallelTest(mode: "same_key" | "distinct_keys") {
    if (runningMode || !databaseConnected) return;

    setRunningMode(mode);
    setLogs([]);

    const parsedDraft = createOrderPayloadSchema.safeParse({
      productSlug,
      ...draft,
    });

    const basePayload = parsedDraft.success
      ? {
          productSlug: parsedDraft.data.productSlug,
          size: parsedDraft.data.size,
          quantity: parsedDraft.data.quantity,
          customerName: parsedDraft.data.customerName,
          customerPhone: parsedDraft.data.customerPhone,
          shippingAddress: parsedDraft.data.shippingAddress,
          confirmRepeatOrder: false,
        }
      : {
          productSlug,
          size: draft.size,
          quantity: draft.quantity,
          customerName: "Test Customer",
          customerPhone: `018${String(Math.floor(10000000 + Math.random() * 89999999))}`,
          shippingAddress: "Plot 22, Gulshan Avenue, Dhaka 1212",
          confirmRepeatOrder: false,
        };

    const testPayload =
      mode === "distinct_keys"
        ? {
            ...basePayload,
            customerPhone: `019${String(Math.floor(10000000 + Math.random() * 89999999))}`,
          }
        : basePayload;

    const sharedKey = makeUuid();
    const requestCount = 5;

    setLastModeLabel(
      mode === "same_key"
        ? "5 simultaneous requests sharing one Idempotency-Key"
        : "5 simultaneous requests with 5 distinct keys (same customer & item)",
    );

    try {
      const promises = Array.from({ length: requestCount }, async (_, idx) => {
        const key = mode === "same_key" ? sharedKey : makeUuid();
        const startedAt = performance.now();

        try {
          const headers: Record<string, string> = {
            "Content-Type": "application/json",
            "Idempotency-Key": key,
          };
          if (simulatedLatencyMs > 0) {
            headers["X-Simulate-Latency-Ms"] = String(simulatedLatencyMs);
          }

          const res = await fetch("/api/orders", {
            method: "POST",
            headers,
            body: JSON.stringify(testPayload),
          });

          const elapsed = Math.round(performance.now() - startedAt);
          const json = (await res.json()) as {
            success: boolean;
            data?: PlaceOrderResult;
            error?: { code: string; message: string };
          };

          if (res.status === 201 && json.data && !json.data.replayed) {
            return {
              requestIndex: idx + 1,
              httpStatus: res.status,
              outcome: "CREATED" as const,
              orderNumber: json.data.order.orderNumber,
              durationMs: elapsed,
            };
          }

          if (res.ok && json.data?.replayed) {
            return {
              requestIndex: idx + 1,
              httpStatus: res.status,
              outcome: "REPLAYED" as const,
              orderNumber: json.data.order.orderNumber,
              durationMs: elapsed,
            };
          }

          if (res.status === 409 && json.error?.code === "ORDER_IN_PROGRESS") {
            return {
              requestIndex: idx + 1,
              httpStatus: res.status,
              outcome: "IN_PROGRESS_BLOCKED" as const,
              orderNumber: "Locked while #1 runs",
              durationMs: elapsed,
            };
          }

          return {
            requestIndex: idx + 1,
            httpStatus: res.status,
            outcome: "ERROR" as const,
            orderNumber: json.error?.message ?? "Failed",
            durationMs: elapsed,
          };
        } catch {
          return {
            requestIndex: idx + 1,
            httpStatus: 0,
            outcome: "ERROR" as const,
            orderNumber: "Network error",
            durationMs: Math.round(performance.now() - startedAt),
          };
        }
      });

      const results = await Promise.all(promises);
      setLogs(results.sort((a, b) => a.requestIndex - b.requestIndex));
      await onSimulationComplete();
    } finally {
      setRunningMode(null);
    }
  }

  const createdCount = logs.filter((item) => item.outcome === "CREATED").length;
  const skippedCount = logs.filter(
    (item) =>
      item.outcome === "REPLAYED" || item.outcome === "IN_PROGRESS_BLOCKED",
  ).length;

  return (
    <section
      aria-labelledby="duplicate-test-heading"
      className="rounded-2xl border border-[var(--color-border)] bg-[var(--color-bg)] p-6 sm:p-7"
    >
      <div>
        <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--color-muted)]">
          Concurrency Console
        </p>
        <h3
          id="duplicate-test-heading"
          className="font-display mt-1 text-lg font-bold text-[var(--color-text)]"
        >
          Network &amp; Parallel Request Test
        </h3>
        <p className="mt-1.5 text-xs leading-relaxed text-[var(--color-muted)]">
          Throttle request latency or fire 5 concurrent{" "}
          <code className="font-mono text-[var(--color-text)]">
            POST /api/orders
          </code>{" "}
          calls directly at the server to confirm only one row is written.
        </p>
      </div>

      {/* Latency Segmented Switch */}
      <div className="mt-6">
        <span className="mb-2 block text-xs font-medium text-[var(--color-text)]">
          Simulated Network Speed
        </span>
        <div
          role="group"
          aria-label="Simulated network latency"
          className="grid grid-cols-2 gap-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-1"
        >
          <button
            type="button"
            aria-pressed={simulatedLatencyMs === 0}
            onClick={() => onLatencyChange(0)}
            className={`min-h-10 rounded-md px-3 text-xs font-semibold transition-colors duration-150 ease-out ${
              simulatedLatencyMs === 0
                ? "bg-[var(--color-primary)] text-white"
                : "text-[var(--color-muted)] hover:text-[var(--color-text)]"
            }`}
          >
            Normal (0ms)
          </button>
          <button
            type="button"
            aria-pressed={simulatedLatencyMs === 2500}
            onClick={() => onLatencyChange(2500)}
            className={`min-h-10 rounded-md px-3 text-xs font-semibold transition-colors duration-150 ease-out ${
              simulatedLatencyMs === 2500
                ? "bg-[var(--color-accent)] text-white"
                : "text-[var(--color-muted)] hover:text-[var(--color-text)]"
            }`}
          >
            Slow 3G (2.5s)
          </button>
        </div>
      </div>

      {/* Parallel Burst Triggers */}
      <div className="mt-5 space-y-2.5">
        <button
          type="button"
          disabled={!databaseConnected || runningMode !== null}
          onClick={() => runParallelTest("same_key")}
          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] px-4 py-2.5 text-left text-xs font-semibold text-[var(--color-text)] transition-colors duration-150 ease-out hover:border-[var(--color-text)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span>Send 5 Parallel Requests (Same Key)</span>
          {runningMode === "same_key" ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          ) : (
            <ArrowUpRight className="h-4 w-4 shrink-0 text-[var(--color-muted)]" />
          )}
        </button>

        <button
          type="button"
          disabled={!databaseConnected || runningMode !== null}
          onClick={() => runParallelTest("distinct_keys")}
          className="flex min-h-12 w-full items-center justify-between gap-3 rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] px-4 py-2.5 text-left text-xs font-semibold text-[var(--color-text)] transition-colors duration-150 ease-out hover:border-[var(--color-text)] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <span>Send 5 Parallel Requests (Different Keys)</span>
          {runningMode === "distinct_keys" ? (
            <Loader2 className="h-4 w-4 shrink-0 animate-spin" />
          ) : (
            <ArrowUpRight className="h-4 w-4 shrink-0 text-[var(--color-muted)]" />
          )}
        </button>
      </div>

      {/* Results */}
      {logs.length > 0 && (
        <div
          role="status"
          aria-live="polite"
          className="mt-6 space-y-4 border-t border-[var(--color-border)] pt-5"
        >
          {lastModeLabel && (
            <p className="text-xs text-[var(--color-muted)]">{lastModeLabel}</p>
          )}

          <div className="grid grid-cols-3 gap-2.5">
            <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3">
              <p className="text-[11px] text-[var(--color-muted)]">Sent</p>
              <p className="mt-0.5 font-mono text-lg font-semibold text-[var(--color-text)]">
                {logs.length}
              </p>
            </div>
            <div className="rounded-lg border border-[#bbf7d0] bg-[#f0fdf4] p-3">
              <p className="text-[11px] font-medium text-[#14532d]">Created</p>
              <p className="mt-0.5 font-mono text-lg font-semibold text-[#14532d]">
                {createdCount}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3">
              <p className="text-[11px] text-[var(--color-muted)]">Skipped</p>
              <p className="mt-0.5 font-mono text-lg font-semibold text-[var(--color-text)]">
                {skippedCount}
              </p>
            </div>
          </div>

          <div className="divide-y divide-[var(--color-border)] rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] text-xs">
            {logs.map((entry) => (
              <div
                key={entry.requestIndex}
                className="flex flex-wrap items-center justify-between gap-2 px-3.5 py-2.5"
              >
                <div className="flex items-center gap-2.5">
                  <span className="font-mono text-[var(--color-muted)]">
                    0{entry.requestIndex}
                  </span>
                  {entry.outcome === "CREATED" ? (
                    <span className="inline-flex items-center gap-1 font-semibold text-[#14532d]">
                      <Check className="h-3.5 w-3.5" />
                      201 Created
                    </span>
                  ) : entry.outcome === "REPLAYED" ? (
                    <span className="font-medium text-[var(--color-text)]">
                      200 Replayed
                    </span>
                  ) : entry.outcome === "IN_PROGRESS_BLOCKED" ? (
                    <span className="font-medium text-[var(--color-muted)]">
                      409 In Flight
                    </span>
                  ) : (
                    <span className="font-medium text-[var(--color-accent)]">
                      {entry.httpStatus || "ERR"}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3 font-mono text-[11px] text-[var(--color-muted)]">
                  <span>{entry.orderNumber}</span>
                  <span>{entry.durationMs}ms</span>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
