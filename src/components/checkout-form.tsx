"use client";

import {
  AlertCircle,
  Check,
  Loader2,
  Minus,
  Plus,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import Image from "next/image";
import { type FormEvent, useRef, useState } from "react";
import { useIdempotentOrder } from "@/hooks/use-idempotent-order";
import {
  ALLOWED_SHOE_SIZES,
  type CreateOrderInput,
  createOrderPayloadSchema,
  MAX_ORDER_QUANTITY,
  type PlaceOrderResult,
  type Product,
  type ShoeSize,
} from "@/lib/validators/order";

const bdtFormatter = new Intl.NumberFormat("en-BD", {
  style: "currency",
  currency: "BDT",
  maximumFractionDigits: 0,
});

export interface CheckoutDraftState {
  size: ShoeSize;
  quantity: number;
  customerName: string;
  customerPhone: string;
  shippingAddress: string;
}

interface CheckoutFormProps {
  product: Product;
  databaseConnected: boolean;
  simulatedLatencyMs: number;
  draft: CheckoutDraftState;
  onDraftChange: (next: CheckoutDraftState) => void;
  onOrderResolved: (result: PlaceOrderResult) => Promise<void> | void;
}

export function CheckoutForm({
  product,
  databaseConnected,
  simulatedLatencyMs,
  draft,
  onDraftChange,
  onOrderResolved,
}: CheckoutFormProps) {
  const [touched, setTouched] = useState<Record<string, boolean>>({});
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});

  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const addressInputRef = useRef<HTMLTextAreaElement>(null);

  const fullDraft: Omit<CreateOrderInput, "confirmRepeatOrder"> = {
    productSlug: product.slug,
    size: draft.size,
    quantity: draft.quantity,
    customerName: draft.customerName,
    customerPhone: draft.customerPhone,
    shippingAddress: draft.shippingAddress,
  };

  const {
    phase,
    isBusy,
    errorMessage,
    fieldErrors: serverFieldErrors,
    lastResult,
    submitOrder,
    startFreshOrderIntent,
    registerBlockedClick,
  } = useIdempotentOrder({
    draft: fullDraft,
    simulatedLatencyMs,
    onOrderResolved,
  });

  const mergedErrors = { ...serverFieldErrors, ...clientErrors };
  const totalAmountBdt = product.priceBdt * draft.quantity;

  function validateSingleField(
    field: "customerName" | "customerPhone" | "shippingAddress",
    candidateDraft: CheckoutDraftState,
  ) {
    const parsed = createOrderPayloadSchema.safeParse({
      productSlug: product.slug,
      ...candidateDraft,
    });

    if (parsed.success) {
      setClientErrors((prev) => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
      return;
    }

    const matchingIssue = parsed.error.issues.find(
      (issue) => issue.path[0] === field,
    );

    setClientErrors((prev) => {
      const next = { ...prev };
      if (matchingIssue) {
        next[field] = matchingIssue.message;
      } else {
        delete next[field];
      }
      return next;
    });
  }

  function handleBlur(
    field: "customerName" | "customerPhone" | "shippingAddress",
  ) {
    setTouched((prev) => ({ ...prev, [field]: true }));
    validateSingleField(field, draft);
  }

  function updateField<K extends keyof CheckoutDraftState>(
    field: K,
    value: CheckoutDraftState[K],
  ) {
    const next = { ...draft, [field]: value };
    onDraftChange(next);

    if (clientErrors[field]) {
      setClientErrors((prev) => {
        const copy = { ...prev };
        delete copy[field];
        return copy;
      });
    }
  }

  function fillSampleCustomer() {
    onDraftChange({
      ...draft,
      customerName: "Tanvir Ahmed",
      customerPhone: "01712345678",
      shippingAddress: "House 14, Road 7, Dhanmondi, Dhaka 1205",
    });
    setClientErrors({});
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isBusy) {
      registerBlockedClick();
      return;
    }

    const parsed = createOrderPayloadSchema.safeParse(fullDraft);
    if (!parsed.success) {
      const nextErrors: Record<string, string> = {};
      for (const issue of parsed.error.issues) {
        const field = String(issue.path[0] ?? "form");
        if (!nextErrors[field]) {
          nextErrors[field] = issue.message;
        }
      }
      setClientErrors(nextErrors);
      setTouched({
        customerName: true,
        customerPhone: true,
        shippingAddress: true,
      });

      if (nextErrors.customerName) {
        nameInputRef.current?.focus();
      } else if (nextErrors.customerPhone) {
        phoneInputRef.current?.focus();
      } else if (nextErrors.shippingAddress) {
        addressInputRef.current?.focus();
      }
      return;
    }

    const { confirmRepeatOrder: _ignored, ...cleanPayload } = parsed.data;
    void _ignored;
    await submitOrder(cleanPayload);
  }

  return (
    <section
      aria-labelledby="product-heading"
      className="grid items-start gap-10 lg:grid-cols-12 lg:gap-14 xl:gap-16"
    >
      {/* Left Column: Sticky Editorial Product Gallery Pedestal */}
      <div className="lg:sticky lg:top-24 lg:col-span-6">
        <div className="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 sm:p-10">
          <div className="flex items-center justify-between gap-3 text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--color-muted)]">
            <span>Road Series 01 / Chalk &amp; Obsidian</span>
            <span className="inline-flex items-center gap-1.5 font-mono">
              <span
                aria-hidden="true"
                className={`h-1.5 w-1.5 rounded-full ${
                  product.stock > 0 ? "bg-[#15803d]" : "bg-[#b93815]"
                }`}
              />
              {product.stock > 0 ? `${product.stock} in stock` : "Sold out"}
            </span>
          </div>

          <div className="my-5 overflow-hidden rounded-xl sm:my-6">
            <Image
              src="/images/stride-runner.png"
              alt="Dhaka Stride Runner shoe in chalk mesh with sculpted cushioned midsole"
              width={1200}
              height={900}
              priority
              sizes="(min-width: 1024px) 48vw, 92vw"
              className="aspect-[4/3] h-auto w-full object-cover"
            />
          </div>

          <dl className="grid grid-cols-3 divide-x divide-[var(--color-border)] border-t border-[var(--color-border)] pt-5 text-xs">
            <div className="pr-3">
              <dt className="text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
                Weight
              </dt>
              <dd className="mt-1 font-mono font-medium text-[var(--color-text)]">
                238 g (EU 42)
              </dd>
            </div>
            <div className="px-3">
              <dt className="text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
                Midsole Drop
              </dt>
              <dd className="mt-1 font-mono font-medium text-[var(--color-text)]">
                8 mm Stack
              </dd>
            </div>
            <div className="pl-3">
              <dt className="text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
                Dispatch
              </dt>
              <dd className="mt-1 font-mono font-medium text-[var(--color-text)]">
                24h Express
              </dd>
            </div>
          </dl>
        </div>

        <p className="mt-4 text-xs leading-relaxed text-[var(--color-muted)]">
          Complimentary 7-day size exchange across Bangladesh. Every checkout
          session uses an atomic request key so slow connections or repeated
          taps never create duplicate orders.
        </p>
      </div>

      {/* Right Column: Spacious Express Checkout Canvas */}
      <div className="lg:col-span-6">
        <div className="border-b border-[var(--color-border)] pb-6">
          <p className="text-xs font-semibold uppercase tracking-[0.16em] text-[var(--color-muted)]">
            Express Checkout
          </p>
          <h1
            id="product-heading"
            className="font-display mt-2 text-3xl font-bold text-[var(--color-text)] sm:text-4xl"
          >
            {product.name}
          </h1>
          <div className="mt-3 flex flex-wrap items-baseline gap-3">
            <span className="font-mono text-2xl font-semibold text-[var(--color-text)]">
              {bdtFormatter.format(product.priceBdt)}
            </span>
            <span className="text-xs text-[var(--color-muted)]">
              Inclusive of VAT · Free courier delivery
            </span>
          </div>
          <p className="mt-3 max-w-xl text-sm leading-relaxed text-[var(--color-muted)]">
            {product.subtitle}
          </p>
        </div>

        {phase === "confirmed" && lastResult ? (
          <div
            role="status"
            aria-live="polite"
            className="mt-8 rounded-2xl border border-[var(--color-border)] bg-[var(--color-card)] p-6 sm:p-8"
          >
            <div className="flex items-start gap-3.5">
              <div
                className={`mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-full ${
                  lastResult.replayed
                    ? "bg-[#fff3ed] text-[var(--color-accent)]"
                    : "bg-[#ecfdf3] text-[#15803d]"
                }`}
              >
                {lastResult.replayed ? (
                  <ShieldCheck className="h-5 w-5" />
                ) : (
                  <Check className="h-5 w-5" />
                )}
              </div>

              <div className="flex-1">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-display text-xl font-bold text-[var(--color-text)]">
                    {lastResult.replayed
                      ? "Duplicate Request Skipped"
                      : "Order Confirmed"}
                  </h2>
                  <span className="rounded-md bg-[var(--color-surface)] px-2.5 py-1 font-mono text-xs font-medium text-[var(--color-text)]">
                    {lastResult.order.orderNumber}
                  </span>
                </div>

                <p className="mt-1.5 text-sm leading-relaxed text-[var(--color-muted)]">
                  {lastResult.message}
                </p>

                <dl className="mt-6 grid grid-cols-3 gap-3 border-y border-[var(--color-border)] py-4 text-xs">
                  <div>
                    <dt className="text-[var(--color-muted)]">Size</dt>
                    <dd className="mt-1 font-mono font-semibold text-[var(--color-text)]">
                      EU {lastResult.order.size}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--color-muted)]">Quantity</dt>
                    <dd className="mt-1 font-mono font-semibold text-[var(--color-text)]">
                      {lastResult.order.quantity} pair(s)
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--color-muted)]">Total</dt>
                    <dd className="mt-1 font-mono font-semibold text-[var(--color-text)]">
                      {bdtFormatter.format(lastResult.order.totalPriceBdt)}
                    </dd>
                  </div>
                </dl>

                <div className="mt-6">
                  <button
                    type="button"
                    onClick={startFreshOrderIntent}
                    className="inline-flex min-h-12 items-center gap-2 rounded-lg border border-[var(--color-text)] bg-[var(--color-card)] px-5 py-2.5 text-sm font-semibold text-[var(--color-text)] transition-colors duration-150 ease-out hover:bg-[var(--color-surface)]"
                  >
                    <RotateCcw className="h-4 w-4" />
                    Place Another Order
                  </button>
                </div>
              </div>
            </div>
          </div>
        ) : (
          <form
            action="/api/orders"
            method="POST"
            noValidate
            onSubmit={handleSubmit}
            className="mt-7 space-y-7"
          >
            {errorMessage && (
              <div
                role="alert"
                aria-live="assertive"
                className="flex items-start gap-3 rounded-xl border border-[#f5c2b3] bg-[#fff5f2] p-4 text-sm text-[#8f280c]"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                <div>
                  <p className="font-semibold">Unable to complete request</p>
                  <p className="mt-0.5 text-xs leading-relaxed">
                    {errorMessage}
                  </p>
                </div>
              </div>
            )}

            {/* 1. Tactile 5-Column EU Size Grid */}
            <fieldset>
              <div className="mb-3 flex items-center justify-between">
                <legend className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--color-text)]">
                  Select Size (EU) <span aria-hidden="true">*</span>
                </legend>
                <span className="text-xs text-[var(--color-muted)]">
                  Standard athletic fit
                </span>
              </div>
              <div className="grid grid-cols-5 gap-2.5">
                {ALLOWED_SHOE_SIZES.map((sizeOption) => {
                  const isSelected = draft.size === sizeOption;
                  const radioId = `shoe-size-${sizeOption}`;
                  return (
                    <div key={sizeOption} className="relative">
                      <input
                        type="radio"
                        id={radioId}
                        name="size"
                        value={sizeOption}
                        checked={isSelected}
                        disabled={isBusy}
                        onChange={() => updateField("size", sizeOption)}
                        className="peer sr-only"
                      />
                      <label
                        htmlFor={radioId}
                        className={`flex min-h-12 cursor-pointer items-center justify-center rounded-lg border font-mono text-sm font-medium transition-colors duration-150 ease-out peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-[var(--color-text)] ${
                          isSelected
                            ? "border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-on-primary)]"
                            : "border-[var(--color-border)] bg-[var(--color-card)] text-[var(--color-text)] hover:border-[var(--color-text)]"
                        } ${isBusy ? "cursor-not-allowed opacity-60" : ""}`}
                      >
                        {sizeOption}
                      </label>
                    </div>
                  );
                })}
              </div>
            </fieldset>

            {/* 2. Quantity & Live Order Total Bar */}
            <div className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-[var(--color-border)] bg-[var(--color-card)] px-4 py-3.5">
              <div>
                <label
                  htmlFor="quantity-input"
                  className="block text-xs font-semibold uppercase tracking-[0.12em] text-[var(--color-text)]"
                >
                  Quantity
                </label>
                <p className="mt-0.5 text-xs text-[var(--color-muted)]">
                  Limit {MAX_ORDER_QUANTITY} pairs per checkout
                </p>
              </div>

              <div className="flex items-center gap-5">
                <div className="inline-flex items-center rounded-lg border border-[var(--color-border)] bg-[var(--color-bg)]">
                  <button
                    type="button"
                    disabled={isBusy || draft.quantity <= 1}
                    aria-label="Decrease quantity"
                    onClick={() =>
                      updateField("quantity", Math.max(1, draft.quantity - 1))
                    }
                    className="flex h-10 w-10 items-center justify-center rounded-l-lg text-[var(--color-text)] transition-colors duration-150 ease-out hover:bg-[var(--color-surface)] disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Minus className="h-3.5 w-3.5" />
                  </button>
                  <input
                    id="quantity-input"
                    name="quantity"
                    type="text"
                    inputMode="numeric"
                    readOnly
                    value={draft.quantity}
                    aria-label="Selected quantity"
                    className="h-10 w-11 border-x border-[var(--color-border)] bg-white text-center font-mono text-sm font-semibold text-[var(--color-text)]"
                  />
                  <button
                    type="button"
                    disabled={
                      isBusy ||
                      draft.quantity >= MAX_ORDER_QUANTITY ||
                      draft.quantity >= Math.max(1, product.stock)
                    }
                    aria-label="Increase quantity"
                    onClick={() =>
                      updateField(
                        "quantity",
                        Math.min(MAX_ORDER_QUANTITY, draft.quantity + 1),
                      )
                    }
                    className="flex h-10 w-10 items-center justify-center rounded-r-lg text-[var(--color-text)] transition-colors duration-150 ease-out hover:bg-[var(--color-surface)] disabled:cursor-not-allowed disabled:opacity-35"
                  >
                    <Plus className="h-3.5 w-3.5" />
                  </button>
                </div>

                <div className="text-right">
                  <span className="block text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
                    Subtotal
                  </span>
                  <span className="font-mono text-base font-semibold text-[var(--color-text)]">
                    {bdtFormatter.format(totalAmountBdt)}
                  </span>
                </div>
              </div>
            </div>

            {/* 3. Shipping Details */}
            <div className="space-y-4 pt-1">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-[0.12em] text-[var(--color-text)]">
                  Delivery Details
                </span>
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={fillSampleCustomer}
                  className="text-xs font-medium text-[var(--color-muted)] underline underline-offset-4 transition-colors duration-150 ease-out hover:text-[var(--color-text)] disabled:opacity-50"
                >
                  Autofill demo address
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="customer-name"
                    className="text-xs font-medium text-[var(--color-text)]"
                  >
                    Full Name <span aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={nameInputRef}
                    id="customer-name"
                    name="customerName"
                    type="text"
                    required
                    maxLength={100}
                    autoComplete="name"
                    enterKeyHint="next"
                    disabled={isBusy}
                    value={draft.customerName}
                    onChange={(e) =>
                      updateField("customerName", e.target.value)
                    }
                    onBlur={() => handleBlur("customerName")}
                    aria-invalid={Boolean(
                      touched.customerName && mergedErrors.customerName,
                    )}
                    aria-describedby={
                      mergedErrors.customerName
                        ? "customer-name-error"
                        : undefined
                    }
                    placeholder="Tanvir Ahmed"
                    className="min-h-12 rounded-lg border border-[var(--color-input-border)]/70 bg-[var(--color-card)] px-3.5 py-2.5 text-base text-[var(--color-text)] transition-colors duration-150 ease-out placeholder:text-[var(--color-muted)]/60 focus:border-[var(--color-text)] disabled:opacity-60"
                  />
                  {touched.customerName && mergedErrors.customerName && (
                    <p
                      id="customer-name-error"
                      className="text-xs font-medium text-[var(--color-accent)]"
                    >
                      {mergedErrors.customerName}
                    </p>
                  )}
                </div>

                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="customer-phone"
                    className="text-xs font-medium text-[var(--color-text)]"
                  >
                    Mobile Number <span aria-hidden="true">*</span>
                  </label>
                  <input
                    ref={phoneInputRef}
                    id="customer-phone"
                    name="customerPhone"
                    type="tel"
                    inputMode="tel"
                    required
                    maxLength={16}
                    autoComplete="tel"
                    autoCorrect="off"
                    spellCheck={false}
                    enterKeyHint="next"
                    disabled={isBusy}
                    value={draft.customerPhone}
                    onChange={(e) =>
                      updateField("customerPhone", e.target.value)
                    }
                    onBlur={() => handleBlur("customerPhone")}
                    aria-invalid={Boolean(
                      touched.customerPhone && mergedErrors.customerPhone,
                    )}
                    aria-describedby="customer-phone-hint"
                    placeholder="01712345678"
                    className="min-h-12 rounded-lg border border-[var(--color-input-border)]/70 bg-[var(--color-card)] px-3.5 py-2.5 font-mono text-base text-[var(--color-text)] transition-colors duration-150 ease-out placeholder:font-sans placeholder:text-[var(--color-muted)]/60 focus:border-[var(--color-text)] disabled:opacity-60"
                  />
                  {touched.customerPhone && mergedErrors.customerPhone ? (
                    <p
                      id="customer-phone-hint"
                      className="text-xs font-medium text-[var(--color-accent)]"
                    >
                      {mergedErrors.customerPhone}
                    </p>
                  ) : (
                    <p
                      id="customer-phone-hint"
                      className="text-[11px] text-[var(--color-muted)]"
                    >
                      11 digits (01XXXXXXXXX)
                    </p>
                  )}
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <label
                  htmlFor="shipping-address"
                  className="text-xs font-medium text-[var(--color-text)]"
                >
                  Delivery Address <span aria-hidden="true">*</span>
                </label>
                <textarea
                  ref={addressInputRef}
                  id="shipping-address"
                  name="shippingAddress"
                  rows={2}
                  required
                  maxLength={300}
                  autoComplete="street-address"
                  disabled={isBusy}
                  value={draft.shippingAddress}
                  onChange={(e) =>
                    updateField("shippingAddress", e.target.value)
                  }
                  onBlur={() => handleBlur("shippingAddress")}
                  aria-invalid={Boolean(
                    touched.shippingAddress && mergedErrors.shippingAddress,
                  )}
                  aria-describedby={
                    mergedErrors.shippingAddress
                      ? "shipping-address-error"
                      : undefined
                  }
                  placeholder="House 14, Road 7, Dhanmondi, Dhaka 1205"
                  className="min-h-20 rounded-lg border border-[var(--color-input-border)]/70 bg-[var(--color-card)] px-3.5 py-2.5 text-base text-[var(--color-text)] transition-colors duration-150 ease-out placeholder:text-[var(--color-muted)]/60 focus:border-[var(--color-text)] disabled:opacity-60"
                />
                {touched.shippingAddress && mergedErrors.shippingAddress && (
                  <p
                    id="shipping-address-error"
                    className="text-xs font-medium text-[var(--color-accent)]"
                  >
                    {mergedErrors.shippingAddress}
                  </p>
                )}
              </div>
            </div>

            {/* 4. Express Submit CTA */}
            <div className="pt-1">
              <button
                type="submit"
                disabled={!databaseConnected || product.stock <= 0 || isBusy}
                className="flex min-h-14 w-full items-center justify-center gap-2.5 rounded-lg bg-[var(--color-primary)] px-6 py-4 text-sm font-semibold tracking-wide text-[var(--color-on-primary)] transition-colors duration-150 ease-out hover:bg-[#2a2c32] disabled:cursor-not-allowed disabled:opacity-55"
              >
                {isBusy ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span>
                      {phase === "awaiting_inflight"
                        ? "Resolving active request..."
                        : simulatedLatencyMs > 0
                          ? `Placing order (${(simulatedLatencyMs / 1000).toFixed(1)}s simulated lag)...`
                          : "Placing order..."}
                    </span>
                  </>
                ) : product.stock <= 0 ? (
                  <span>Sold Out · Replenish stock below</span>
                ) : (
                  <span>
                    Place Order · {bdtFormatter.format(totalAmountBdt)}
                  </span>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
