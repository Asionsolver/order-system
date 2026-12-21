"use client";

import { Check, RotateCcw, ShieldCheck } from "lucide-react";
import { memo } from "react";
import type { PlaceOrderResult } from "@/lib/validators/order";

const bdtFormatter = new Intl.NumberFormat("en-BD", {
  style: "currency",
  currency: "BDT",
  maximumFractionDigits: 0,
});

interface OrderConfirmationCardProps {
  result: PlaceOrderResult;
  onStartNewOrder: () => void;
}

export const OrderConfirmationCard = memo(function OrderConfirmationCard({
  result,
  onStartNewOrder,
}: OrderConfirmationCardProps) {
  return (
    <div
      role="status"
      aria-live="polite"
      className="mt-8 rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)] p-6 sm:p-8"
    >
      <div className="flex items-start gap-3.5">
        <div
          className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
            result.replayed
              ? "bg-[#fff3ed] text-[var(--color-accent)]"
              : "bg-[#ecfdf3] text-[#15803d]"
          }`}
        >
          {result.replayed ? (
            <ShieldCheck className="h-5 w-5" />
          ) : (
            <Check className="h-5 w-5" />
          )}
        </div>

        <div className="flex-1">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-xl font-bold text-[var(--color-text)]">
              {result.replayed
                ? "Duplicate Request Skipped"
                : "Order Confirmed"}
            </h2>
            <span className="rounded-md bg-[var(--color-surface)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--color-text)]">
              {result.order.orderNumber}
            </span>
          </div>

          <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-muted)]">
            {result.message}
          </p>

          <dl className="mt-6 grid grid-cols-3 gap-3 border-y border-[var(--color-border)] py-4 text-xs">
            <div>
              <dt className="text-[var(--color-muted)]">Size</dt>
              <dd className="mt-1 font-mono font-semibold text-[var(--color-text)]">
                EU {result.order.size}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Quantity</dt>
              <dd className="mt-1 font-mono font-semibold text-[var(--color-text)]">
                {result.order.quantity} pair(s)
              </dd>
            </div>
            <div>
              <dt className="text-[var(--color-muted)]">Total</dt>
              <dd className="mt-1 font-mono font-semibold text-[var(--color-text)]">
                {bdtFormatter.format(result.order.totalPriceBdt)}
              </dd>
            </div>
          </dl>

          <div className="mt-6">
            <button
              type="button"
              onClick={onStartNewOrder}
              className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-[var(--color-text)] bg-[var(--color-card)] px-5 py-2.5 text-sm font-semibold text-[var(--color-text)] transition-colors duration-150 ease-out hover:bg-[var(--color-surface)]"
            >
              <RotateCcw className="h-4 w-4" />
              Place Another Order
            </button>
          </div>
        </div>
      </div>
    </div>
  );
});
