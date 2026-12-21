"use client";

import { AlertCircle, Loader2, Minus, Plus } from "lucide-react";
import { type FormEvent, useCallback, useMemo, useRef, useState } from "react";
import type { ZodError } from "zod";
import { OrderConfirmationCard } from "@/components/order-confirmation-card";
import { ProductGallery } from "@/components/product-gallery";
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

const SAMPLE_CUSTOMER = {
  customerName: "Tanvir Ahmed",
  customerPhone: "01712345678",
  shippingAddress: "House 14, Road 7, Dhanmondi, Dhaka 1205",
} as const;

type ValidatedTextField = "customerName" | "customerPhone" | "shippingAddress";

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

function extractFieldErrors(error: ZodError): Record<string, string> {
  const nextErrors: Record<string, string> = {};
  for (const issue of error.issues) {
    const field = String(issue.path[0] ?? "form");
    if (!nextErrors[field]) {
      nextErrors[field] = issue.message;
    }
  }
  return nextErrors;
}

export function CheckoutForm({
  product,
  databaseConnected,
  simulatedLatencyMs,
  draft,
  onDraftChange,
  onOrderResolved,
}: CheckoutFormProps) {
  const [touched, setTouched] = useState<Partial<Record<ValidatedTextField, boolean>>>({});
  const [clientErrors, setClientErrors] = useState<Record<string, string>>({});

  const nameInputRef = useRef<HTMLInputElement>(null);
  const phoneInputRef = useRef<HTMLInputElement>(null);
  const addressInputRef = useRef<HTMLTextAreaElement>(null);

  const fullDraft = useMemo<Omit<CreateOrderInput, "confirmRepeatOrder">>(
    () => ({
      productSlug: product.slug,
      size: draft.size,
      quantity: draft.quantity,
      customerName: draft.customerName,
      customerPhone: draft.customerPhone,
      shippingAddress: draft.shippingAddress,
    }),
    [
      product.slug,
      draft.size,
      draft.quantity,
      draft.customerName,
      draft.customerPhone,
      draft.shippingAddress,
    ],
  );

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

  const showNameError = Boolean(touched.customerName && mergedErrors.customerName);
  const showPhoneError = Boolean(touched.customerPhone && mergedErrors.customerPhone);
  const showAddressError = Boolean(
    touched.shippingAddress && mergedErrors.shippingAddress,
  );

  const handleBlur = useCallback(
    (field: ValidatedTextField) => {
      setTouched((prev) => (prev[field] ? prev : { ...prev, [field]: true }));

      const parsed = createOrderPayloadSchema.safeParse(fullDraft);
      const fieldError = parsed.success
        ? undefined
        : parsed.error.issues.find((issue) => issue.path[0] === field)?.message;

      setClientErrors((prev) => {
        if (!fieldError && !(field in prev)) return prev;
        if (fieldError && prev[field] === fieldError) return prev;
        const next = { ...prev };
        if (fieldError) {
          next[field] = fieldError;
        } else {
          delete next[field];
        }
        return next;
      });
    },
    [fullDraft],
  );

  const updateField = useCallback(
    <K extends keyof CheckoutDraftState>(
      field: K,
      value: CheckoutDraftState[K],
    ) => {
      onDraftChange({ ...draft, [field]: value });
      setClientErrors((prev) => {
        if (!(field in prev)) return prev;
        const next = { ...prev };
        delete next[field];
        return next;
      });
    },
    [draft, onDraftChange],
  );

  const fillSampleCustomer = useCallback(() => {
    onDraftChange({ ...draft, ...SAMPLE_CUSTOMER });
    setClientErrors({});
  }, [draft, onDraftChange]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (isBusy) {
      registerBlockedClick();
      return;
    }

    const parsed = createOrderPayloadSchema.safeParse(fullDraft);
    if (!parsed.success) {
      const nextErrors = extractFieldErrors(parsed.error);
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

    await submitOrder({
      productSlug: parsed.data.productSlug,
      size: parsed.data.size,
      quantity: parsed.data.quantity,
      customerName: parsed.data.customerName,
      customerPhone: parsed.data.customerPhone,
      shippingAddress: parsed.data.shippingAddress,
    });
  }

  return (
    <section
      aria-labelledby="product-heading"
      className="grid items-start gap-10 lg:grid-cols-12 lg:gap-14 xl:gap-16"
    >
      <ProductGallery name={product.name} stock={product.stock} />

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
          <OrderConfirmationCard
            result={lastResult}
            onStartNewOrder={startFreshOrderIntent}
          />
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
                    aria-invalid={showNameError}
                    aria-describedby={
                      showNameError ? "customer-name-error" : undefined
                    }
                    placeholder="Tanvir Ahmed"
                    className="min-h-12 rounded-lg border border-[var(--color-input-border)]/70 bg-[var(--color-card)] px-3.5 py-2.5 text-base text-[var(--color-text)] transition-colors duration-150 ease-out placeholder:text-[var(--color-muted)]/60 focus:border-[var(--color-text)] disabled:opacity-60"
                  />
                  {showNameError && (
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
                    aria-invalid={showPhoneError}
                    aria-describedby="customer-phone-hint"
                    placeholder="01712345678"
                    className="min-h-12 rounded-lg border border-[var(--color-input-border)]/70 bg-[var(--color-card)] px-3.5 py-2.5 font-mono text-base text-[var(--color-text)] transition-colors duration-150 ease-out placeholder:font-sans placeholder:text-[var(--color-muted)]/60 focus:border-[var(--color-text)] disabled:opacity-60"
                  />
                  <p
                    id="customer-phone-hint"
                    className={
                      showPhoneError
                        ? "text-xs font-medium text-[var(--color-accent)]"
                        : "text-[11px] text-[var(--color-muted)]"
                    }
                  >
                    {showPhoneError
                      ? mergedErrors.customerPhone
                      : "11 digits (01XXXXXXXXX)"}
                  </p>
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
                  aria-invalid={showAddressError}
                  aria-describedby={
                    showAddressError ? "shipping-address-error" : undefined
                  }
                  placeholder="House 14, Road 7, Dhanmondi, Dhaka 1205"
                  className="min-h-20 rounded-lg border border-[var(--color-input-border)]/70 bg-[var(--color-card)] px-3.5 py-2.5 text-base text-[var(--color-text)] transition-colors duration-150 ease-out placeholder:text-[var(--color-muted)]/60 focus:border-[var(--color-text)] disabled:opacity-60"
                />
                {showAddressError && (
                  <p
                    id="shipping-address-error"
                    className="text-xs font-medium text-[var(--color-accent)]"
                  >
                    {mergedErrors.shippingAddress}
                  </p>
                )}
              </div>
            </div>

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
