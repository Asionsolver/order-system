"use client";

import { AlertTriangle, ArrowDown } from "lucide-react";
import { useCallback, useRef, useState } from "react";
import {
  type CheckoutDraftState,
  CheckoutForm,
} from "@/components/checkout-form";
import { DuplicateTestPanel } from "@/components/duplicate-test-panel";
import { RecentOrders } from "@/components/recent-orders";
import type { OrdersPageData } from "@/lib/validators/order";

interface OrderPageProps {
  initialData: OrdersPageData;
  connectionError?: string | null;
}

const INITIAL_DRAFT: CheckoutDraftState = {
  size: "42",
  quantity: 1,
  customerName: "",
  customerPhone: "",
  shippingAddress: "",
};

export function OrderPage({ initialData, connectionError }: OrderPageProps) {
  const [data, setData] = useState<OrdersPageData>(initialData);
  const [simulatedLatencyMs, setSimulatedLatencyMs] = useState<number>(0);
  const [isRefreshing, setIsRefreshing] = useState<boolean>(false);
  const [draft, setDraft] = useState<CheckoutDraftState>(INITIAL_DRAFT);

  // Keep a ref synced so DuplicateTestPanel reads the latest draft on click without re-rendering on keystrokes
  const draftRef = useRef<CheckoutDraftState>(draft);
  draftRef.current = draft;

  const getDraft = useCallback(() => draftRef.current, []);

  const refreshData = useCallback(async () => {
    setIsRefreshing(true);
    try {
      const response = await fetch("/api/orders", {
        method: "GET",
        cache: "no-store",
      });
      if (!response.ok) return;
      const payload = (await response.json()) as {
        success: boolean;
        data?: OrdersPageData;
      };
      if (payload.success && payload.data) {
        setData(payload.data);
      }
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  function scrollToVerification() {
    document
      .getElementById("verification-workspace")
      ?.scrollIntoView({ behavior: "smooth" });
  }

  return (
    <div className="min-h-dvh bg-[var(--color-bg)] text-[var(--color-text)]">
      {/* Minimal Editorial Masthead */}
      <header className="sticky top-0 z-20 border-b border-[var(--color-border)] bg-[var(--color-bg)]/90 backdrop-blur-md">
        <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-5 sm:px-8">
          <div className="flex items-center gap-3">
            <span className="font-display text-sm font-bold uppercase tracking-[0.24em] text-[var(--color-text)]">
              STRIDE
            </span>
            <span
              aria-hidden="true"
              className="hidden h-3.5 w-px bg-[var(--color-border)] sm:inline-block"
            />
            <span className="hidden text-xs text-[var(--color-muted)] sm:inline">
              Dhaka Running Lab
            </span>
          </div>

          <div className="flex items-center gap-4 text-xs">
            {simulatedLatencyMs > 0 && (
              <span className="rounded-full bg-[#fff3ed] px-2.5 py-1 font-mono text-[11px] font-medium text-[var(--color-accent)]">
                Slow 3G ({(simulatedLatencyMs / 1000).toFixed(1)}s)
              </span>
            )}

            <button
              type="button"
              onClick={scrollToVerification}
              className="inline-flex items-center gap-1 font-medium text-[var(--color-muted)] transition-colors duration-150 ease-out hover:text-[var(--color-text)]"
            >
              <span>Test &amp; Orders</span>
              <ArrowDown className="h-3.5 w-3.5" />
            </button>

            <span
              className="inline-flex items-center gap-1.5 font-mono text-[11px] text-[var(--color-muted)]"
              title={
                data.databaseConnected
                  ? "PostgreSQL Connected"
                  : "Database Not Configured"
              }
            >
              <span
                aria-hidden="true"
                className={`h-2 w-2 rounded-full ${
                  data.databaseConnected
                    ? "bg-[#15803d]"
                    : "bg-[var(--color-accent)]"
                }`}
              />
              <span className="hidden sm:inline">
                {data.databaseConnected ? "Live DB" : "Offline"}
              </span>
            </span>
          </div>
        </div>
      </header>

      {/* Band 1: Generous Split Product Showcase & Express Checkout */}
      <main>
        <div className="mx-auto max-w-6xl px-5 py-10 sm:px-8 lg:py-16">
          {(!data.databaseConnected || connectionError) && (
            <div
              role="alert"
              className="mb-10 flex items-start gap-3 rounded-xl border border-[#f5c2b3] bg-[#fff5f2] p-4 text-sm text-[#8f280c]"
            >
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <div className="space-y-0.5">
                <p className="font-semibold">Database connection required</p>
                <p className="text-xs leading-relaxed">
                  {connectionError ??
                    "Set DATABASE_URL in .env.local, then run pnpm db:push and pnpm db:seed."}
                </p>
              </div>
            </div>
          )}

          <CheckoutForm
            product={data.product}
            databaseConnected={data.databaseConnected}
            simulatedLatencyMs={simulatedLatencyMs}
            draft={draft}
            onDraftChange={setDraft}
            onOrderResolved={refreshData}
          />
        </div>

        {/* Band 2: Clean Lower Workspace for Duplicate Testing & Persisted Orders */}
        <div
          id="verification-workspace"
          className="border-t border-[var(--color-border)] bg-[var(--color-card)] py-14 sm:py-20"
        >
          <div className="mx-auto max-w-6xl px-5 sm:px-8">
            <div className="max-w-2xl">
              <p className="font-mono text-[11px] uppercase tracking-[0.16em] text-[var(--color-muted)]">
                System Verification
              </p>
              <h2 className="font-display mt-1.5 text-2xl font-bold text-[var(--color-text)]">
                Duplicate Protection &amp; Order History
              </h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-muted)]">
                Simulate slow 3G connections or bypass the form lock with
                concurrent requests to verify single-order persistence in
                PostgreSQL.
              </p>
            </div>

            <div className="mt-8 grid items-stretch gap-8 lg:grid-cols-12">
              <div className="lg:col-span-5">
                <DuplicateTestPanel
                  productSlug={data.product.slug}
                  databaseConnected={data.databaseConnected}
                  simulatedLatencyMs={simulatedLatencyMs}
                  onLatencyChange={setSimulatedLatencyMs}
                  getDraft={getDraft}
                  onSimulationComplete={refreshData}
                />
              </div>

              <div className="lg:col-span-7">
                <RecentOrders
                  orders={data.recentOrders}
                  totalOrdersCount={data.totalOrdersCount}
                  stockRemaining={data.product.stock}
                  databaseConnected={data.databaseConnected}
                  isRefreshing={isRefreshing}
                  onRefresh={refreshData}
                  onRestockSuccess={refreshData}
                />
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
