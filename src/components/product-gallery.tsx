"use client";

import Image from "next/image";
import { memo } from "react";

const PRODUCT_SPECS = [
  { label: "Weight", value: "238 g (EU 42)", className: "pr-3" },
  { label: "Midsole Drop", value: "8 mm Stack", className: "px-3" },
  { label: "Dispatch", value: "24h Express", className: "pl-3" },
] as const;

interface ProductGalleryProps {
  name: string;
  stock: number;
}

export const ProductGallery = memo(function ProductGallery({
  name,
  stock,
}: ProductGalleryProps) {
  const inStock = stock > 0;

  return (
    <div className="lg:sticky lg:top-24 lg:col-span-6">
      <div className="overflow-hidden rounded-2xl border border-[var(--color-border)] bg-[var(--color-surface)] p-6 sm:p-10">
        <div className="flex items-center justify-between gap-3 text-[11px] font-medium uppercase tracking-[0.16em] text-[var(--color-muted)]">
          <span>Road Series 01 / Chalk &amp; Obsidian</span>
          <span className="inline-flex items-center gap-1.5 font-mono">
            <span
              aria-hidden="true"
              className={`h-1.5 w-1.5 rounded-full ${
                inStock ? "bg-[#15803d]" : "bg-[#b93815]"
              }`}
            />
            {inStock ? `${stock} in stock` : "Sold out"}
          </span>
        </div>

        <div className="my-5 overflow-hidden rounded-xl sm:my-6">
          <Image
            src="/images/stride-runner.png"
            alt={`${name} shoe in chalk mesh with sculpted cushioned midsole`}
            width={1200}
            height={900}
            priority
            sizes="(min-width: 1024px) 48vw, 92vw"
            className="aspect-[4/3] h-auto w-full object-cover"
          />
        </div>

        <dl className="grid grid-cols-3 divide-x divide-[var(--color-border)] border-t border-[var(--color-border)] pt-5 text-xs">
          {PRODUCT_SPECS.map((spec) => (
            <div key={spec.label} className={spec.className}>
              <dt className="text-[11px] uppercase tracking-wider text-[var(--color-muted)]">
                {spec.label}
              </dt>
              <dd className="mt-1 font-mono font-medium text-[var(--color-text)]">
                {spec.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <p className="mt-4 text-xs leading-relaxed text-[var(--color-muted)]">
        Complimentary 7-day size exchange across Bangladesh. Every checkout
        session uses an atomic request key so slow connections or repeated taps
        never create duplicate orders.
      </p>
    </div>
  );
});
