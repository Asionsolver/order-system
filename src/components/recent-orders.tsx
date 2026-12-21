"use client";

import { ArrowUp, Loader2, RefreshCw, RotateCcw } from "lucide-react";
import { useState } from "react";
import type { OrderSummary } from "@/lib/validators/order";

const bdtFormatter = new Intl.NumberFormat("en-BD", {
  style: "currency",
  currency: "BDT",
  maximumFractionDigits: 0,
});

const timeFormatter = new Intl.DateTimeFormat("en-BD", {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  day: "2-digit",
  month: "short",
});

interface RecentOrdersProps {
  orders: OrderSummary[];
  totalOrdersCount: number;
  stockRemaining: number;
  databaseConnected: boolean;
  isRefreshing: boolean;
  onRefresh: () => Promise<void> | void;
  onRestockSuccess: () => Promise<void> | void;
}

export function RecentOrders({
  orders,
  totalOrdersCount,
  stockRemaining,
  databaseConnected,
  isRefreshing,
  onRefresh,
  onRestockSuccess,
}: RecentOrdersProps) {
  const [isRestocking, setIsRestocking] = useState(false);

  async function handleResetStock() {
    if (isRestocking || !databaseConnected) return;
    setIsRestocking(true);
    try {
      const res = await fetch("/api/demo/reset-stock", { method: "POST" });
      if (res.ok) {
        await onRestockSuccess();
      }
    } finally {
      setIsRestocking(false);
    }
  }

  function scrollToCheckout() {
    document
      .getElementById("product-heading")
      ?.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  return (
    <section
      aria-labelledby="recent-orders-heading"
      className="flex h-full flex-col rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)] p-6 sm:p-7"
    >
      <div className="flex flex-wrap items-start justify-between gap-4 border-b border-[var(--color-border)] pb-5">
        <div>
          <p className="font-mono text-[11px] uppercase tracking-[0.14em] text-[var(--color-muted)]">
            Database Records
          </p>
          <div className="mt-1 flex items-baseline gap-2.5">
            <h3
              id="recent-orders-heading"
              className="font-display text-lg font-bold text-[var(--color-text)]"
            >
              Recent Orders
            </h3>
            <span className="font-mono text-xs text-[var(--color-muted)]">
              ({totalOrdersCount} total)
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={!databaseConnected || isRestocking}
            onClick={handleResetStock}
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)] px-3 py-1.5 text-xs font-medium text-[var(--color-text)] transition-colors duration-150 ease-out hover:border-[var(--color-text)] disabled:opacity-50"
          >
            {isRestocking ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <RotateCcw className="h-3.5 w-3.5" />
            )}
            <span>Restock ({stockRemaining}/25)</span>
          </button>

          <button
            type="button"
            disabled={!databaseConnected || isRefreshing}
            onClick={() => onRefresh()}
            aria-label="Refresh recent orders"
            className="inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] px-3 py-1.5 text-xs font-medium text-[var(--color-text)] transition-colors duration-150 ease-out hover:border-[var(--color-text)] disabled:opacity-50"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${isRefreshing ? "animate-spin" : ""}`}
            />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {orders.length === 0 ? (
        <div className="mt-5 flex flex-1 flex-col items-center justify-center rounded-xl border border-dashed border-[var(--color-border)] bg-[var(--color-bg)]/60 px-6 py-10 text-center">
          {/* Minimal ghost receipt preview */}
          <div
            aria-hidden="true"
            className="mb-5 w-full max-w-[230px] space-y-2 rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] p-3"
          >
            <div className="flex items-center justify-between gap-3">
              <span className="h-2 w-20 rounded-full bg-[var(--color-surface)]" />
              <span className="h-2 w-10 rounded-full bg-[var(--color-surface)]" />
            </div>
            <div className="h-px bg-[var(--color-border)]/70" />
            <div className="flex items-center justify-between gap-3">
              <span className="h-2 w-24 rounded-full bg-[var(--color-surface)]" />
              <span className="h-4 w-12 rounded bg-[var(--color-surface)]/80" />
            </div>
          </div>

          <h4 className="font-display text-sm font-bold text-[var(--color-text)]">
            No orders yet
          </h4>
          <p className="mt-1 max-w-[280px] text-xs leading-relaxed text-[var(--color-muted)]">
            Place an order above or run a parallel test on the left to see saved
            records here.
          </p>

          <button
            type="button"
            onClick={scrollToCheckout}
            className="mt-4 inline-flex min-h-9 items-center gap-1.5 rounded-lg border border-[var(--color-border)] bg-[var(--color-card)] px-3.5 py-1.5 text-xs font-medium text-[var(--color-text)] transition-colors duration-150 ease-out hover:border-[var(--color-text)]"
          >
            <ArrowUp className="h-3.5 w-3.5" />
            <span>Go to Checkout</span>
          </button>
        </div>
      ) : (
        <div
          tabIndex={0}
          role="region"
          aria-labelledby="orders-table-caption"
          className="orders-table-container mt-4 pr-1"
        >
          <table className="orders-table w-full table-fixed text-left text-sm">
            <caption id="orders-table-caption" className="sr-only">
              Recent shoe orders saved in PostgreSQL
            </caption>
            <thead>
              <tr className="border-b border-[var(--color-border)] bg-[var(--color-card)] text-[11px] font-semibold uppercase tracking-wider text-[var(--color-muted)]">
                <th scope="col" className="w-[33%] py-2.5 pr-2">
                  Order
                </th>
                <th scope="col" className="w-[26%] px-2 py-2.5">
                  Customer
                </th>
                <th scope="col" className="w-[16%] px-2 py-2.5">
                  Item
                </th>
                <th scope="col" className="w-[25%] py-2.5 pl-2 text-right">
                  Total
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--color-border)]">
              {orders.map((order) => (
                <tr
                  key={order.id}
                  className="transition-colors duration-150 ease-out hover:bg-[var(--color-bg)]/60"
                >
                  <th
                    scope="row"
                    className="min-w-0 py-3.5 pr-2 align-top font-normal"
                  >
                    <span className="block truncate font-mono text-xs font-semibold text-[var(--color-text)]">
                      {order.orderNumber}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[11px] text-[var(--color-muted)]">
                      {order.idempotencyKeyPreview}
                    </span>
                  </th>
                  <td className="min-w-0 px-2 py-3.5 align-top text-xs">
                    <span
                      className="block truncate font-medium text-[var(--color-text)]"
                      title={order.customerName}
                    >
                      {order.customerName}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[11px] text-[var(--color-muted)]">
                      {order.customerPhoneMasked}
                    </span>
                  </td>
                  <td className="px-2 py-3.5 align-top">
                    <span className="inline-flex whitespace-nowrap rounded-md bg-[var(--color-surface)] px-2 py-0.5 font-mono text-[11px] font-medium text-[var(--color-text)]">
                      EU {order.size} × {order.quantity}
                    </span>
                  </td>
                  <td className="min-w-0 py-3.5 pl-2 text-right align-top">
                    <span className="block whitespace-nowrap font-mono text-xs font-semibold text-[var(--color-text)]">
                      {bdtFormatter.format(order.totalPriceBdt)}
                    </span>
                    <span className="mt-0.5 block truncate font-mono text-[11px] text-[var(--color-muted)]">
                      {timeFormatter.format(new Date(order.createdAt))}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
